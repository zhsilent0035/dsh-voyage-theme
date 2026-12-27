/* ══════════ 原生 WebGL GLSL 3D 体积虫洞跃迁 + 曲面头盔菲涅尔折射引擎（零外部依赖）══════════
   采用原生 WebGL1/WebGL2 全屏片元着色器在 GPU 端实时计算：
   - 3D 解析光线步进（Raymarching）扭曲虫洞喉道 + 3D FBM 体积星云流丝
   - 物理曲面头盔球面法线 + Schlick 菲涅尔边缘反射 + 广角桶形折射与 RGB 棱镜色散
   - 严格中央 52% 阅读圣域纯黑透明遮罩（零糊屏、零文字干扰）
   - ACES 电影色调映射（Filmic Tonemapping）+ 预乘透明输出，与深空黑洞/脉冲星无缝叠合
   - 静息零重绘（仅视差移动或跃迁期间唤醒 60fps），无 WebGL 环境自动静默回退至 2D 管线 */

const GL_WARP_VERT = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const GL_WARP_FRAG = `
precision highp float;

uniform vec2  uRes;
uniform float uTime;
uniform float uWarp;      // 0..1 跃迁包络强度
uniform float uProgress;  // 0..1 跃迁归一化进度
uniform float uDir;       // +1 升档前行 / -1 降档回航
uniform vec2  uParallax;  // -1..1 3D 视差偏移
uniform vec3  uCol1;      // 主轨道色温
uniform vec3  uCol2;      // 次级辉光色温
uniform float uIntensity; // 用户强度滑块
uniform float uQuality;   // 0 / 1 / 2 自适应画质
uniform float uHole;      // 0..1 卡冈图雅黑洞激活包络（非黑洞档 0.0 零开销跳过）
uniform vec2  uHoleCenter;// 黑洞中心归一化 UV（GL 坐标系 Y 向上）
uniform float uHoleRadius;// 黑洞阴影归一化角半径（按视口高度归一）
uniform float uThrust;    // 1.0 巡航 / 1.85 生成中推力倍率

// 紧凑高质量 3D 值噪声 + 3 层 FBM（无纹理依赖，纯数学连续无限分辨率）
float hash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 3; i++) {
    v += a * noise3(p);
    p = p * 2.04 + vec3(17.1, 31.7, 11.3);
    a *= 0.5;
  }
  return v;
}

// ACES 电影色调映射（压住过曝塑料感，打造 65mm IMAX 电影动态范围）
vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

// 采样 3D 扭曲虫洞体积密度与丝状等离子体（支持独立 RGB 色散采样）
vec2 sampleWormhole(vec2 uv, float radialBias, float er) {
  vec2 center = vec2(0.52, 0.47) + uParallax * vec2(0.028, 0.020);
  vec2 d = (uv - center);
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 p = vec2(d.x * aspect, d.y);

  // 曲面石英玻璃广角桶形引力畸变（随半径非线性弯曲）
  float bend = 1.0 + (0.28 + 0.36 * uWarp) * radialBias * pow(clamp(er, 0.0, 1.5), 1.8);
  vec2 bp = p * bend;

  // 3D 光线方向（从头盔中心向前投射入虫洞深处）
  vec3 rd = normalize(vec3(bp * 1.45, 1.15));
  float travel = uProgress * 9.5 * uDir + uTime * 0.25 * uDir;

  float energy = 0.0;
  float filament = 0.0;
  float steps = (uQuality > 1.5) ? 16.0 : ((uQuality > 0.5) ? 11.0 : 7.0);

  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    if (fi >= steps) break;
    float t = 0.85 + fi * (11.5 / steps);
    vec3 q = rd * t;
    q.z += travel;

    // 虫洞沿 Z 轴的引力螺旋扭曲
    float twist = q.z * 0.14 * uDir + sin(q.z * 0.22) * 0.24;
    q.xy = rot2(twist) * q.xy;

    float r = length(q.xy);
    float wallR = 2.05 + 0.36 * sin(q.z * 0.42 - uProgress * 4.0);
    float shell = exp(-pow((r - wallR) * 1.35, 2.0));

    if (shell > 0.015) {
      float n = fbm(vec3(q.xy * 0.65, q.z * 0.28));
      float ang = atan(q.y, q.x);
      // 沿隧道壁拉长的相对论等离子丝束 + 高频 IMAX 锐利星光纤维（体积云与锐光丝并存）
      float streaks = pow(0.5 + 0.5 * sin(ang * 9.0 + n * 5.2 - q.z * 0.45 * uDir), 5.0);
      float micro   = pow(0.5 + 0.5 * cos(ang * 23.0 - n * 6.8 + q.z * 0.92 * uDir), 11.0);
      float depthFade = exp(-t * 0.16);
      energy   += shell * n * n * depthFade * 0.22;
      filament += shell * (streaks * 0.62 + micro * 0.95) * (0.42 + 0.58 * n) * depthFade * 0.36;
    }
  }
  return vec2(energy, filament);
}

// 纯数学解析 65mm IMAX 电影光学增强层（零噪声颗粒、无限分辨率、与 Retina 2D 微雕黑洞无痕协同）：
// - 沿 -22° 倾斜吸积平面实时流动的丝滑相对论多普勒微光与蓝白/香槟色散
// - 极克制的 65mm Panavision 水平变形镜头细光丝（轻扫 8 点钟迎面亮斑）
// - 柔和丝绒深空星冕 + AI 生成推力（uThrust）呼吸辉光，绝不遮盖 2D 黑核与细丝细节
vec4 sampleGargantua(vec2 uv) {
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 d = uv - uHoleCenter;
  d.x *= aspect;

  float rRad = max(uHoleRadius, 0.045);
  float distNorm = length(d) / rRad;
  if (distNorm > 5.2) return vec4(0.0);

  // 对齐 2D 黑洞精确倾角（HOLE_TILT = -22° → 屏幕逆旋 +0.384 rad）
  vec2 p = rot2(0.384) * (d / rRad);
  float r = length(p);
  float ang = atan(p.y, p.x);
  float minR = r;

  float thrustLift = max(0.0, uThrust - 1.0);
  float flow = uTime * (0.48 + 0.42 * thrustLift);

  // 1. 丝滑相对论多普勒平面微光丝（与 2D 0.23 扁率完全重合，纯解析三角流无任何粗糙颗粒）
  vec2 ep = vec2(p.x, p.y / 0.23);
  float er = length(ep);
  float eAng = atan(ep.y, ep.x);
  float inFront = smoothstep(-0.14, 0.20, -p.y); // 前景半盘（2D Y向下对应 GL -p.y）穿过黑核前方
  float diskEnv = smoothstep(0.96, 1.24, er) * pow(smoothstep(2.65, 1.15, er), 1.85) * (0.20 + 0.80 * inFront);
  float silkWave = 0.72 + 0.28 * sin(eAng * 3.0 - flow * 1.45 + er * 2.4) * cos(eAng * 5.0 + flow * 0.85 - er * 1.6);
  float doppler = clamp(0.60 - p.x * 0.36, 0.16, 1.24);
  vec3 diskCol = mix(vec3(0.95, 0.34, 0.16), vec3(1.00, 0.74, 0.40), clamp(doppler * 0.78, 0.0, 1.0));
  diskCol = mix(diskCol, vec3(0.88, 0.96, 1.00), smoothstep(0.94, 1.22, doppler) * 0.55);
  vec3 diskSilk = diskCol * diskEnv * silkWave * doppler * (0.22 + 0.12 * thrustLift);

  // 2. 极精致蓝白→香槟 ISCO 内缘发丝微光（精确贴合 2D 0.962r 临界光子环）
  float iscoThin = exp(-pow((minR - 0.962) * 34.0, 2.0));
  float iscoLeft = clamp(0.52 - p.x * 0.56, 0.08, 1.12);
  float iscoPulse = 0.86 + 0.14 * sin(ang * 2.0 - flow * 1.6);
  vec3 iscoCol = mix(vec3(1.00, 0.66, 0.30), vec3(0.86, 0.95, 1.00), smoothstep(0.48, 1.06, iscoLeft));
  vec3 iscoGlow = iscoCol * iscoThin * iscoLeft * iscoPulse * (0.20 + 0.10 * thrustLift);

  // 3. 8 点钟迎面相对论聚束星光珠 + 极克制 65mm Panavision 水平变形细光丝
  vec2 pearlPos = p - vec2(-0.97, 0.0);
  float pearlCore = exp(-dot(pearlPos, pearlPos) * 18.0);
  float anamStreak = exp(-pow(pearlPos.y * 28.0, 2.0)) * exp(-abs(pearlPos.x) * 1.65) * smoothstep(2.9, 0.25, abs(pearlPos.x));
  float anamSoft   = exp(-pow(pearlPos.y * 8.0, 2.0)) * exp(-abs(pearlPos.x) * 1.15) * smoothstep(3.2, 0.45, abs(pearlPos.x));
  vec3 lensFlare = vec3(0.92, 0.97, 1.00) * pearlCore * (0.18 + 0.08 * thrustLift)
                 + vec3(1.00, 0.90, 0.76) * anamStreak * (0.22 + 0.10 * thrustLift)
                 + vec3(1.00, 0.58, 0.26) * anamSoft * 0.06;

  // 4. 极克制的丝绒暖琥珀深空星冕 + 上引力拱柔光（黑核内严格归零，守护纯黑奇点）
  float outsideCore = smoothstep(0.93, 1.12, r);
  float corona = exp(-max(0.0, r - 0.98) * 1.45) * outsideCore * smoothstep(4.4, 1.3, r);
  float upperArch = exp(-pow((r - 1.03) * 14.0, 2.0)) * smoothstep(0.0, 0.45, p.y) * (0.42 + 0.58 * iscoLeft);
  vec3 atm = vec3(0.96, 0.44, 0.16) * corona * (0.09 + 0.04 * thrustLift)
           + vec3(1.00, 0.84, 0.60) * upperArch * 0.16;

  vec3 accum = (diskSilk + iscoGlow + lensFlare + atm) * smoothstep(4.8, 2.2, distNorm);
  return vec4(accum, 0.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / max(uRes, vec2(1.0));
  vec2 centered = (uv - vec2(0.51, 0.48)) * vec2(1.94, 1.98);
  float er = length(centered);

  // 1. 物理曲面头盔玻璃球面法线与 Schlick 菲涅尔（即使静息也有极克制的真实光学玻璃深度）
  vec2 dome = (uv - 0.5 - uParallax * 0.025) * 1.38;
  float dz = sqrt(max(0.08, 1.0 - dot(dome, dome) * 0.50));
  vec3 N = normalize(vec3(dome, dz));
  float fresnel = pow(1.0 - max(0.0, N.z), 3.6);

  // 方向性天体漫反射高光（右上穹顶与左下二次内反射）
  vec3 lightDir = normalize(vec3(0.58 - uParallax.x * 0.25, 0.62 + uParallax.y * 0.20, 0.52));
  float specTop = pow(max(0.0, dot(N, lightDir)), 14.0);
  vec3 lightDir2 = normalize(vec3(-0.62 + uParallax.x * 0.18, -0.58 - uParallax.y * 0.15, 0.48));
  float specBot = pow(max(0.0, dot(N, lightDir2)), 18.0);

  vec3 glassCol = mix(uCol1, uCol2, 0.55);
  vec3 idleCol = (glassCol * 0.35 + vec3(0.76, 0.86, 1.0) * 0.65)
                 * (fresnel * 0.10 + specTop * 0.11 + specBot * 0.045)
                 * smoothstep(0.46, 1.08, er);

  vec3 col = idleCol;
  float shadowA = 0.0;

  // 1b. 卡冈图雅黑洞实时相对论 GPU 渲染（仅 EVENT HORIZON 激活，非黑洞档零开销跳过）
  if (uHole > 0.002) {
    vec4 bh = sampleGargantua(uv);
    float bhA = bh.a * uHole;
    col = mix(col, vec3(0.0), bhA) + bh.rgb * uHole;
    shadowA = max(shadowA, bhA);
  }

  // 2. 换档跃迁期间：3D 体积虫洞 + 爱因斯坦引力透镜弯弧 + RGB 曲面玻璃色散
  if (uWarp > 0.002) {
    // 严格保护中央阅读区（er < 0.48 完全透明，四周 360° 强烈立体穿透）
    float edgeMask = smoothstep(0.48, 1.00, er);
    float disp = (0.048 + 0.058 * uWarp) * smoothstep(0.50, 1.25, er);

    // RGB 三通道独立色散采样（模拟厚石英曲面舷窗的真实棱镜色差）
    vec2 gSamp = sampleWormhole(uv, 1.0, er);
    vec2 rSamp = (uQuality > 0.5) ? sampleWormhole(uv, 1.0 + disp, er) : gSamp;
    vec2 bSamp = (uQuality > 0.5) ? sampleWormhole(uv, 1.0 - disp, er) : gSamp;

    vec3 warmTone = vec3(1.00, 0.68, 0.28);
    vec3 coolTone = mix(uCol1, uCol2, 0.5);
    vec3 baseHue  = (uDir >= 0.0) ? coolTone : mix(coolTone, warmTone, 0.62);
    vec3 hotCore  = (uDir >= 0.0) ? vec3(0.92, 0.97, 1.0) : vec3(1.0, 0.94, 0.80);

    vec3 volCol = vec3(
      rSamp.x * baseHue.r + rSamp.y * hotCore.r * 1.45,
      gSamp.x * baseHue.g + gSamp.y * hotCore.g * 1.45,
      bSamp.x * baseHue.b + bSamp.y * hotCore.b * 1.45
    );
    // 给外缘加入微妙红蓝棱镜边沿色散
    volCol.r += max(0.0, rSamp.y - gSamp.y) * 1.15;
    volCol.b += max(0.0, bSamp.y - gSamp.y) * 1.25;

    // 爱因斯坦引力透镜冲击波（起跳蓄能 & 出舱回落时的弯曲折射光环）
    float ringR = (uProgress < 0.22)
      ? mix(1.08, 0.72, uProgress / 0.22)
      : mix(0.64, 1.34, clamp((uProgress - 0.68) / 0.32, 0.0, 1.0));
    float ringEnv = (uProgress < 0.22)
      ? sin((uProgress / 0.22) * 3.14159) * 0.65
      : ((uProgress > 0.68) ? pow(1.0 - clamp((uProgress - 0.68) / 0.32, 0.0, 1.0), 1.6) * 0.85 : 0.0);
    float ringNoise = 0.04 * sin(atan(centered.y, centered.x) * 7.0 + uProgress * 12.0);
    float einsteinRing = exp(-pow((er - (ringR + ringNoise)) * 14.0, 2.0)) * ringEnv;

    // 曲面头盔内缘跃迁掠射反光（把跃迁能量真实映在弧形玻璃上）
    float visorCatch = fresnel * smoothstep(0.62, 1.18, er) * uWarp * 0.42;

    vec3 warpRadiance = (volCol * 1.45 + mix(baseHue, hotCore, 0.65) * (einsteinRing * 1.1 + visorCatch))
                        * edgeMask * uWarp;

    col += warpRadiance;
  }

  col *= clamp(uIntensity, 0.0, 1.5);
  col = acesFilm(col);
  // 极轻胶片防断层抖动
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  col = clamp(col + dither, 0.0, 1.0);

  // 精确预乘合成：黑洞事件视界保持 100% 不透明纯黑遮挡，外部辉光按峰值亮度透明发光（绝不发灰变暗）
  float lumMax = max(col.r, max(col.g, col.b));
  float alpha = clamp(max(shadowA, lumMax * 1.12), 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
`;

let glCanvas = null;
let glCtx = null;
let glProg = null;
let glBuf = null;
let glLoc = null;
let glFailed = false;
let glContextLost = false;
let glIdleKey = '';

function compileGlShader(gl, type, src) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    try { gl.deleteShader(sh); } catch (e) { /* noop */ }
    return null;
  }
  return sh;
}

function initWebGLWarp(targetCanvas) {
  if (!targetCanvas || glFailed || glContextLost) return false;
  if (glCtx && glProg && glCanvas === targetCanvas) {
    if (typeof glCtx.isContextLost === 'function' && glCtx.isContextLost()) return false;
    return true;
  }
  glCanvas = targetCanvas;
  try {
    const opts = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
    const gl = (targetCanvas.getContext && (targetCanvas.getContext('webgl2', opts) || targetCanvas.getContext('webgl', opts) || targetCanvas.getContext('experimental-webgl', opts))) || null;
    if (!gl || typeof gl.createProgram !== 'function') {
      glFailed = true;
      return false;
    }
    if (typeof gl.isContextLost === 'function' && gl.isContextLost()) {
      return false;
    }
    const vs = compileGlShader(gl, gl.VERTEX_SHADER, GL_WARP_VERT);
    const fs = compileGlShader(gl, gl.FRAGMENT_SHADER, GL_WARP_FRAG);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      glFailed = true;
      return false;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      glFailed = true;
      return false;
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    glCtx = gl;
    glProg = prog;
    glBuf = buf;
    glLoc = {
      uRes: gl.getUniformLocation(prog, 'uRes'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uWarp: gl.getUniformLocation(prog, 'uWarp'),
      uProgress: gl.getUniformLocation(prog, 'uProgress'),
      uDir: gl.getUniformLocation(prog, 'uDir'),
      uParallax: gl.getUniformLocation(prog, 'uParallax'),
      uCol1: gl.getUniformLocation(prog, 'uCol1'),
      uCol2: gl.getUniformLocation(prog, 'uCol2'),
      uIntensity: gl.getUniformLocation(prog, 'uIntensity'),
      uQuality: gl.getUniformLocation(prog, 'uQuality'),
      uHole: gl.getUniformLocation(prog, 'uHole'),
      uHoleCenter: gl.getUniformLocation(prog, 'uHoleCenter'),
      uHoleRadius: gl.getUniformLocation(prog, 'uHoleRadius'),
      uThrust: gl.getUniformLocation(prog, 'uThrust'),
    };
    glIdleKey = '';
    return true;
  } catch (err) {
    glFailed = true;
    return false;
  }
}

function glWarpReady() {
  if (!glCtx || !glProg || glFailed || glContextLost) return false;
  if (typeof glCtx.isContextLost === 'function' && glCtx.isContextLost()) return false;
  return true;
}

function resizeWebGLWarp(W, H) {
  if (!glCanvas || W < 16 || H < 16) return;
  // 1.5× Retina 上限：与离屏微雕黑洞保持同等刀锋锐度，彻底消除高分屏糊边
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const pw = Math.max(1, Math.round(W * dpr));
  const ph = Math.max(1, Math.round(H * dpr));
  if (glCanvas.width !== pw || glCanvas.height !== ph) {
    glCanvas.width = pw;
    glCanvas.height = ph;
  }
  glIdleKey = '';
}

function renderWebGLWarp(W, H, now, warpEnv, warpProg, warpDir, c1Hex, c2Hex, intensity, parX, parY, holeOpts) {
  if (!glCanvas) return false;
  if (!glWarpReady() && !initWebGLWarp(glCanvas)) return false;
  const gl = glCtx;
  if (!state.dark || intensity <= 0.001) {
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    glIdleKey = 'clear';
    return true;
  }

  const h = holeOpts && typeof holeOpts === 'object' ? holeOpts : null;
  const holeActive = h ? clamp01(Number(h.active) || 0) : 0;
  const holeUx = h && W > 0 ? clamp01((Number(h.cx) || (W * HOLE_X)) / W) : HOLE_X;
  const holeUy = h && H > 0 ? clamp01(1 - (Number(h.cy) || (H * HOLE_Y)) / H) : (1 - HOLE_Y);
  const holeRad = h && H > 0 ? Math.max(0.045, Math.min(0.32, (Number(h.ringR) || (Math.min(W, H) * 0.115)) / H)) : 0.115;
  const holeThrust = h && Number.isFinite(Number(h.thrust)) ? Math.max(0.5, Number(h.thrust)) : 1.0;

  // 静息节能：非跃迁且非黑洞激活（且视差未变化）时跳过重复 GPU 绘制（0.0ms 空闲开销）；
  // 事件视界激活期间逐帧驱动吸积盘开普勒旋转（窗口切后台或静态帧率时仍由帧循环停帧）。
  const idleNow = warpEnv <= 0.001 && holeActive <= 0.001;
  const key = idleNow
    ? (glCanvas.width + 'x' + glCanvas.height + '|' + c1Hex + '|' + c2Hex + '|' + intensity.toFixed(2) + '|' + (parX || 0).toFixed(3) + '|' + (parY || 0).toFixed(3))
    : '';
  if (idleNow && key === glIdleKey) return true;
  glIdleKey = key;

  const rgb1 = hexToRgb(c1Hex || '#38BDF8');
  const rgb2 = hexToRgb(c2Hex || '#00F0FF');

  gl.viewport(0, 0, glCanvas.width, glCanvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(glProg);
  gl.uniform2f(glLoc.uRes, glCanvas.width, glCanvas.height);
  gl.uniform1f(glLoc.uTime, (now || 0) * 0.001);
  gl.uniform1f(glLoc.uWarp, clamp01(warpEnv));
  gl.uniform1f(glLoc.uProgress, clamp01(warpProg));
  gl.uniform1f(glLoc.uDir, warpDir >= 0 ? 1.0 : -1.0);
  gl.uniform2f(glLoc.uParallax, parX || 0, parY || 0);
  gl.uniform3f(glLoc.uCol1, rgb1[0] / 255, rgb1[1] / 255, rgb1[2] / 255);
  gl.uniform3f(glLoc.uCol2, rgb2[0] / 255, rgb2[1] / 255, rgb2[2] / 255);
  gl.uniform1f(glLoc.uIntensity, intensity);
  gl.uniform1f(glLoc.uQuality, state.quality);
  gl.uniform1f(glLoc.uHole, holeActive);
  gl.uniform2f(glLoc.uHoleCenter, holeUx, holeUy);
  gl.uniform1f(glLoc.uHoleRadius, holeRad);
  gl.uniform1f(glLoc.uThrust, holeThrust);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  return true;
}

function disposeWebGLWarp() {
  if (glCtx) {
    try {
      if (glBuf) glCtx.deleteBuffer(glBuf);
      if (glProg) glCtx.deleteProgram(glProg);
      if (typeof glCtx.getExtension === 'function') {
        const loseExt = glCtx.getExtension('WEBGL_lose_context');
        if (loseExt && typeof loseExt.loseContext === 'function') loseExt.loseContext();
      }
    } catch (e) { /* noop */ }
  }
  glCtx = null;
  glProg = null;
  glBuf = null;
  glLoc = null;
  glIdleKey = '';
  glFailed = false;
  glContextLost = false;
  if (glCanvas) {
    disposeCanvas(glCanvas);
    if (glCanvas.remove) glCanvas.remove();
    glCanvas = null;
  }
}
