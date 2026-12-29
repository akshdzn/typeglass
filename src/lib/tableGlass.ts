import type { GlassConfig } from '@ybouane/liquidglass';

// Exact 34 horizontal blind slats extracted from public/landing-bg.svg (viewBox 1200x720)
export const BLIND_SLATS: ReadonlyArray<readonly [number, number]> = [
  [0, 31.5], [21.6, 52.2], [42.3, 72], [63.9, 92.7], [84.6, 112.5],
  [106.2, 133.2], [126.9, 153], [148.5, 173.7], [169.2, 193.5], [190.8, 214.2],
  [211.5, 234], [233.1, 254.7], [253.8, 274.5], [275.4, 295.2], [296.1, 315],
  [317.7, 335.7], [338.4, 355.5], [360, 376.2], [381.6, 396.9], [402.3, 416.7],
  [423.9, 437.4], [444.6, 457.2], [466.2, 477.9], [486.9, 497.7], [508.5, 518.4],
  [529.2, 538.2], [550.8, 558.9], [571.5, 578.7], [593.1, 599.4], [613.8, 619.2],
  [635.4, 639.9], [656.1, 659.7], [677.7, 680.4], [698.4, 700.2],
];

const SLAT_TEX_H = 720; // 1 x 720 1D lookup strip (only 2.8 KB uploaded per frame!)

export interface TableGlassOptions {
  bgCanvas: HTMLCanvasElement;
  canvas: HTMLCanvasElement;
  config: GlassConfig;
  pillWidth: number;
  pillHeight: number;
  initialAngleDeg: number;
  initialOffsetX: number;
  initialOffsetY: number;
  /** Draw ONLY the transparent foreground elements (no bg color / no blinds) */
  drawForeground: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  animateBlinds?: boolean;
  onCursorChange?: (cursor: string) => void;
}

const SHADOW_PAD = 28;
const BLUR_ITERATIONS = 2;

const VS_QUAD = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

// Pure 2-lookup shader: ZERO loops, ZERO sin(), ZERO branches!
const FS_BLINDS = `
precision mediump float;
uniform sampler2D u_bgStaticTex;
uniform sampler2D u_slatTex;
varying vec2 v_uv;
void main() {
  vec3 baseBg = vec3(0.9098039); // #e8e8e8
  vec3 col = texture2D(u_bgStaticTex, v_uv).rgb;
  float m = texture2D(u_slatTex, vec2(0.5, v_uv.y)).a;
  gl_FragColor = vec4(mix(baseBg, col, m * 0.49), 1.0);
}`;

const FS_BLUR = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_dir;
varying vec2 v_uv;
void main() {
  vec4 s  = texture2D(u_tex, v_uv) * 0.227027;
  s += texture2D(u_tex, v_uv + u_dir * 1.0) * 0.194594;
  s += texture2D(u_tex, v_uv - u_dir * 1.0) * 0.194594;
  s += texture2D(u_tex, v_uv + u_dir * 2.0) * 0.121622;
  s += texture2D(u_tex, v_uv - u_dir * 2.0) * 0.121622;
  s += texture2D(u_tex, v_uv + u_dir * 3.0) * 0.054054;
  s += texture2D(u_tex, v_uv - u_dir * 3.0) * 0.054054;
  s += texture2D(u_tex, v_uv + u_dir * 4.0) * 0.016216;
  s += texture2D(u_tex, v_uv - u_dir * 4.0) * 0.016216;
  gl_FragColor = s;
}`;

const VS_GLASS = `
attribute vec2 a_pos;
uniform vec2 u_center;
uniform vec2 u_size;
uniform vec2 u_res;
uniform float u_pad;
uniform float u_angle;
varying vec2 v_localPx;
varying vec2 v_screenUV;

void main() {
  vec2 halfTotal = u_size * 0.5 + vec2(u_pad);
  vec2 local = a_pos * halfTotal;
  v_localPx = local;

  float c = cos(u_angle);
  float s = sin(u_angle);
  vec2 world = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 px = u_center + world;

  v_screenUV = vec2(px.x / u_res.x, 1.0 - px.y / u_res.y);
  vec2 ndc = (px / u_res) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;

const FS_GLASS = `
precision highp float;

uniform sampler2D u_bgStaticTex;
uniform sampler2D u_slatTex;
uniform sampler2D u_fgTex;
uniform sampler2D u_fgBlurTex;
uniform vec2 u_size;
uniform float u_radius;
uniform vec2 u_res;
uniform float u_angle;

uniform float u_refract;
uniform float u_chroma;
uniform float u_edgeHL;
uniform float u_spec;
uniform float u_fresnel;
uniform float u_distort;
uniform float u_alpha;
uniform float u_sat;
uniform float u_tint;
uniform float u_zRadius;
uniform float u_brightness;
uniform float u_shadowAlpha;
uniform float u_shadowSpread;
uniform float u_shadowOffY;
uniform float u_bevelMode;

varying vec2 v_localPx;
varying vec2 v_screenUV;

float rrSDF(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2(0.0))) - r;
}

float bevelHeight(float d, float zR) {
  if (d <= 0.0) return 0.0;
  if (d >= zR) return zR;
  return sqrt(d * (2.0 * zR - d));
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

vec3 evalBlinds(vec2 uv) {
  vec3 baseBg = vec3(0.9098039); // #e8e8e8
  vec3 col = texture2D(u_bgStaticTex, uv).rgb;
  float m = texture2D(u_slatTex, vec2(0.5, uv.y)).a;
  return mix(baseBg, col, m * 0.49);
}

void main() {
  vec2 half_ = u_size * 0.5;
  float r = min(u_radius, min(half_.x, half_.y));
  float sdf = rrSDF(v_localPx, half_, r);

  float c = cos(u_angle);
  float s = sin(u_angle);

  vec2 shadowOffLocal = vec2(s * u_shadowOffY, c * u_shadowOffY);

  if (sdf > 0.0) {
    float sdfShadow = rrSDF(v_localPx - shadowOffLocal, half_, r);
    float d = max(sdfShadow - 1.0, 0.0);
    float spread = max(u_shadowSpread, 1.0);
    float falloff = 1.0 / (spread * spread);
    float outerShadow = exp(-d * d * falloff) * 0.65;
    float contactShadow = exp(-d * 0.08 / max(spread * 0.04, 0.01)) * 0.35;
    float shadow = (outerShadow + contactShadow) * u_shadowAlpha;
    gl_FragColor = vec4(0.0, 0.0, 0.0, shadow);
    return;
  }

  float mask = 1.0 - smoothstep(-1.5, 0.5, sdf);
  float maxD = min(half_.x, half_.y);
  float inside = -sdf;
  float edge = smoothstep(maxD * 0.35, 0.0, inside);

  float zR = u_zRadius;
  float e = 2.0;
  float dC = inside;
  float dR = -rrSDF(v_localPx + vec2(e, 0.0), half_, r);
  float dL = -rrSDF(v_localPx - vec2(e, 0.0), half_, r);
  float dU = -rrSDF(v_localPx + vec2(0.0, e), half_, r);
  float dD = -rrSDF(v_localPx - vec2(0.0, e), half_, r);
  float hC = bevelHeight(dC, zR);
  float hR = bevelHeight(dR, zR);
  float hL = bevelHeight(dL, zR);
  float hU = bevelHeight(dU, zR);
  float hD = bevelHeight(dD, zR);
  vec2 hGrad = vec2(hR - hL, hU - hD) / (2.0 * e);
  vec3 N = normalize(vec3(-hGrad, 1.0));

  float depth = smoothstep(0.0, zR, inside);

  float ior = 1.5;
  float refrPow = 1.0 - 1.0 / ior;
  float thickness = hC * 2.0;
  float thickNorm = thickness / max(zR * 2.0, 1.0);
  vec2 refrLocal;
  if (u_bevelMode < 0.5) {
    vec2 exitRefr = hGrad * refrPow;
    vec2 entryRefr = hGrad * refrPow;
    vec2 throughRefr = entryRefr * thickNorm * 0.5;
    refrLocal = (exitRefr + entryRefr + throughRefr) * u_refract * 30.0;
    vec2 centerDir = -v_localPx / max(half_, vec2(1.0));
    refrLocal += centerDir * u_refract * 4.0 * depth;
  } else {
    refrLocal = -v_localPx * u_refract * depth * 0.35;
  }

  vec2 refrWorld = vec2(
    refrLocal.x * c - refrLocal.y * s,
    refrLocal.x * s + refrLocal.y * c
  );

  vec2 pxToUV = vec2(1.0, -1.0) / u_res;
  vec2 refr = refrWorld * pxToUV;

  vec2 ns = v_localPx * 0.08;
  vec2 absPxToUV = vec2(1.0) / u_res;
  vec2 micro = (vec2(hash(ns), hash(ns + vec2(37.0))) - 0.5) * u_distort * 4.0 * absPxToUV;

  float caS = u_chroma * 18.0 * (edge * 0.7 + 0.3) * 2.0;
  vec2 caLocal = N.xy * caS;
  vec2 caWorld = vec2(
    caLocal.x * c - caLocal.y * s,
    caLocal.x * s + caLocal.y * c
  );
  vec2 caD = caWorld * pxToUV;
  vec2 base = v_screenUV + refr + micro;

  vec3 bgR = evalBlinds(base + caD);
  vec3 bgG = evalBlinds(base);
  vec3 bgB = evalBlinds(base - caD);

  vec4 fgSr = texture2D(u_fgTex, base + caD);
  vec4 fgSg = texture2D(u_fgTex, base);
  vec4 fgSb = texture2D(u_fgTex, base - caD);

  vec4 fgBr = texture2D(u_fgBlurTex, base + caD);
  vec4 fgBg = texture2D(u_fgBlurTex, base);
  vec4 fgBb = texture2D(u_fgBlurTex, base - caD);

  vec3 sharp = vec3(
    mix(bgR.r, fgSr.r, fgSr.a),
    mix(bgG.g, fgSg.g, fgSg.a),
    mix(bgB.b, fgSb.b, fgSb.a)
  );
  vec3 blur = vec3(
    mix(bgR.r, fgBr.r, fgBr.a),
    mix(bgG.g, fgBg.g, fgBg.a),
    mix(bgB.b, fgBb.b, fgBb.a)
  );

  float edgeMix = (1.0 - edge * 0.15);
  vec3 col = mix(sharp, blur, edgeMix);

  col *= 1.0 + u_brightness;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 1.0 + u_sat);
  col = mix(col, col * vec3(0.92, 0.95, 1.05), u_tint);
  col *= 1.0 + 0.06 * depth;

  vec2 nWorldXY = vec2(N.x * c - N.y * s, N.x * s + N.y * c);
  vec3 Nworld = normalize(vec3(nWorldXY, N.z));

  float fres = pow(1.0 - abs(N.z), 4.0) * u_fresnel;

  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(0.4, 0.7, 1.0));
  vec3 H1 = normalize(L1 + V);
  float sp1 = pow(max(dot(Nworld, H1), 0.0), 90.0);
  vec3 L2 = normalize(vec3(-0.3, -0.5, 1.0));
  vec3 H2 = normalize(L2 + V);
  float sp2 = pow(max(dot(Nworld, H2), 0.0), 50.0) * 0.3;
  vec3 L3 = normalize(vec3(0.1, 0.3, 1.0));
  float spB = pow(max(dot(Nworld, L3), 0.0), 6.0) * 0.1;
  vec3 L4 = normalize(vec3(0.0, 0.9, 0.4));
  vec3 H4 = normalize(L4 + V);
  float sp4 = pow(max(dot(Nworld, H4), 0.0), 120.0) * 0.6;
  float totalSpec = (sp1 + sp2 + spB + sp4) * u_spec;

  float borderWidth = 1.5;
  float innerStroke = smoothstep(-borderWidth - 1.0, -borderWidth, sdf)
                    * (1.0 - smoothstep(-1.0, 0.0, sdf));
  vec2 localWorldDir = vec2(
    v_localPx.x * c - v_localPx.y * s,
    v_localPx.x * s + v_localPx.y * c
  );
  float topBias = 0.5 + 0.5 * (-localWorldDir.y / max(half_.y, 1.0));
  innerStroke *= (0.4 + 0.6 * clamp(topBias, 0.0, 1.0));

  float rim = edge * u_edgeHL * 0.22;
  float innerGlow = smoothstep(5.0, 0.0, -sdf) * u_edgeHL * 0.15;
  float envRefl = (Nworld.y * 0.5 + 0.5) * fres * 0.08;

  vec3 fin = col;
  fin += vec3(totalSpec);
  fin += vec3(rim + innerGlow);
  fin += vec3(innerStroke * u_edgeHL * 0.55);
  fin += vec3(envRefl);
  fin = mix(fin, vec3(1.0), fres * 0.2);

  gl_FragColor = vec4(fin, mask * u_alpha);
}`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(
  gl: WebGLRenderingContext,
  vsSource: string,
  fsSource: string
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Failed to create program');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${info}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

function roundedRectSDF(px: number, py: number, hx: number, hy: number, r: number): number {
  const qx = Math.abs(px) - hx + r;
  const qy = Math.abs(py) - hy + r;
  const mx = Math.max(qx, 0);
  const my = Math.max(qy, 0);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(mx, my) - r;
}

/** Draw the 3 static Figma linear-gradient shapes once into a 1200x720 canvas */
function buildStaticBgCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 720;
  const ctx = c.getContext('2d')!;

  const g0 = ctx.createLinearGradient(600, 0, 600, 720);
  g0.addColorStop(0.25, '#CFC5AA');
  g0.addColorStop(1, '#E8E0D9');
  ctx.fillStyle = g0;
  ctx.fillRect(0, 0, 1200, 720);

  const g1 = ctx.createLinearGradient(600, -360, 600, 360);
  g1.addColorStop(0.25, '#CFC5AA');
  g1.addColorStop(1, '#E8E0D9');
  ctx.fillStyle = g1;
  ctx.beginPath();
  ctx.ellipse(600, 0, 600, 360, 0, 0, Math.PI * 2);
  ctx.fill();

  const g2 = ctx.createLinearGradient(600, 360, 600, 1080);
  g2.addColorStop(0.25, '#CFC5AA');
  g2.addColorStop(1, '#E8E0D9');
  ctx.fillStyle = g2;
  ctx.beginPath();
  ctx.ellipse(600, 720, 600, 360, 0, 0, Math.PI * 2);
  ctx.fill();

  return c;
}

function createLinearTexture(gl: WebGLRenderingContext): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

export class TableGlassController {
  private bgCanvas: HTMLCanvasElement;
  private bgGl: WebGLRenderingContext;
  private bgProg: WebGLProgram;
  private bgQuadBuf: WebGLBuffer;
  private bgStaticTex: WebGLTexture;
  private bgSlatTex: WebGLTexture;
  private bgPosLoc = -1;

  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private config: GlassConfig;
  private pillW: number;
  private pillH: number;
  private drawForeground: TableGlassOptions['drawForeground'];
  private onCursorChange?: TableGlassOptions['onCursorChange'];
  private animateBlinds: boolean;

  private blurProg: WebGLProgram;
  private glassProg: WebGLProgram;
  private quadBuf: WebGLBuffer;
  private glassBuf: WebGLBuffer;

  private glassBgStaticTex: WebGLTexture;
  private glassSlatTex: WebGLTexture;
  private fgTex: WebGLTexture;
  private fgBlurTexA: WebGLTexture;
  private fgBlurTexB: WebGLTexture;
  private blurFbA: WebGLFramebuffer;
  private blurFbB: WebGLFramebuffer;

  private fgCanvas: HTMLCanvasElement;
  private fgCtx: CanvasRenderingContext2D;

  // Reusable 1x720 RGBA buffer (only 2.8 KB) updated on CPU each frame
  private slatData = new Uint8Array(SLAT_TEX_H * 4);

  private dpr = 1;
  private vw = 1;
  private vh = 1;
  private blurW = 1;
  private blurH = 1;

  // Rigid body state (CSS px, radians)
  private cx = 0;
  private cy = 0;
  private angle = 0;
  private vx = 0;
  private vy = 0;
  private omega = 0;

  // Drag state
  private dragging = false;
  private activePointerId: number | null = null;
  private grabLocalX = 0;
  private grabLocalY = 0;
  private lastMoveTime = 0;

  private startTime = performance.now();
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private destroyed = false;

  private glassUniforms: Record<string, WebGLUniformLocation | null> = {};
  private blurDirLoc: WebGLUniformLocation | null = null;
  private blurTexLoc: WebGLUniformLocation | null = null;
  private blurPosLoc = -1;
  private glassPosLoc = -1;

  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onResizeBound: () => void;

  constructor(opts: TableGlassOptions) {
    this.bgCanvas = opts.bgCanvas;
    this.canvas = opts.canvas;
    this.config = opts.config;
    this.pillW = opts.pillWidth;
    this.pillH = opts.pillHeight;
    this.angle = (opts.initialAngleDeg * Math.PI) / 180;
    this.drawForeground = opts.drawForeground;
    this.animateBlinds = opts.animateBlinds ?? true;
    this.onCursorChange = opts.onCursorChange;

    const staticBgCanvas = buildStaticBgCanvas();

    // 1. Background WebGL context (2 texture lookups per pixel — instant!)
    const bgGl = this.bgCanvas.getContext('webgl', { alpha: false, antialias: false });
    if (!bgGl) throw new Error('WebGL not available for background');
    this.bgGl = bgGl;
    this.bgProg = createProgram(bgGl, VS_QUAD, FS_BLINDS);
    this.bgPosLoc = bgGl.getAttribLocation(this.bgProg, 'a_pos');
    this.bgQuadBuf = bgGl.createBuffer()!;
    bgGl.bindBuffer(bgGl.ARRAY_BUFFER, this.bgQuadBuf);
    bgGl.bufferData(bgGl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), bgGl.STATIC_DRAW);

    this.bgStaticTex = createLinearTexture(bgGl);
    bgGl.bindTexture(bgGl.TEXTURE_2D, this.bgStaticTex);
    bgGl.pixelStorei(bgGl.UNPACK_FLIP_Y_WEBGL, true);
    bgGl.texImage2D(bgGl.TEXTURE_2D, 0, bgGl.RGBA, bgGl.RGBA, bgGl.UNSIGNED_BYTE, staticBgCanvas);

    this.bgSlatTex = createLinearTexture(bgGl);
    bgGl.bindTexture(bgGl.TEXTURE_2D, this.bgSlatTex);
    bgGl.pixelStorei(bgGl.UNPACK_FLIP_Y_WEBGL, true);
    bgGl.texImage2D(bgGl.TEXTURE_2D, 0, bgGl.RGBA, 1, SLAT_TEX_H, 0, bgGl.RGBA, bgGl.UNSIGNED_BYTE, this.slatData);

    bgGl.useProgram(this.bgProg);
    bgGl.uniform1i(bgGl.getUniformLocation(this.bgProg, 'u_bgStaticTex'), 0);
    bgGl.uniform1i(bgGl.getUniformLocation(this.bgProg, 'u_slatTex'), 1);

    // 2. Glass WebGL context
    const gl = this.canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
    });
    if (!gl) throw new Error('WebGL not available');
    this.gl = gl;

    this.fgCanvas = document.createElement('canvas');
    const fCtx = this.fgCanvas.getContext('2d');
    if (!fCtx) throw new Error('2D context not available');
    this.fgCtx = fCtx;

    this.blurProg = createProgram(gl, VS_QUAD, FS_BLUR);
    this.glassProg = createProgram(gl, VS_GLASS, FS_GLASS);

    this.blurPosLoc = gl.getAttribLocation(this.blurProg, 'a_pos');
    this.blurDirLoc = gl.getUniformLocation(this.blurProg, 'u_dir');
    this.blurTexLoc = gl.getUniformLocation(this.blurProg, 'u_tex');

    this.glassPosLoc = gl.getAttribLocation(this.glassProg, 'a_pos');
    const uNames = [
      'u_bgStaticTex', 'u_slatTex', 'u_fgTex', 'u_fgBlurTex',
      'u_center', 'u_size', 'u_res', 'u_pad', 'u_angle',
      'u_radius', 'u_refract', 'u_chroma', 'u_edgeHL', 'u_spec', 'u_fresnel',
      'u_distort', 'u_alpha', 'u_sat', 'u_tint', 'u_zRadius', 'u_brightness',
      'u_shadowAlpha', 'u_shadowSpread', 'u_shadowOffY', 'u_bevelMode',
    ];
    for (const name of uNames) {
      this.glassUniforms[name] = gl.getUniformLocation(this.glassProg, name);
    }

    this.quadBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    this.glassBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glassBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    this.glassBgStaticTex = createLinearTexture(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.glassBgStaticTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, staticBgCanvas);

    this.glassSlatTex = createLinearTexture(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.glassSlatTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, SLAT_TEX_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.slatData);

    this.fgTex = createLinearTexture(gl);
    this.fgBlurTexA = createLinearTexture(gl);
    this.fgBlurTexB = createLinearTexture(gl);
    this.blurFbA = this.createFramebuffer(this.fgBlurTexA);
    this.blurFbB = this.createFramebuffer(this.fgBlurTexB);

    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onResizeBound = this.resize.bind(this);

    this.updateSlatTexture(0);
    this.resize();
    this.cx = this.vw / 2 + opts.initialOffsetX;
    this.cy = this.vh / 2 + opts.initialOffsetY;
    this.renderFrame();

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('pointerdown', this.onPointerDownBound, { passive: false });
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);

    if (this.animateBlinds) {
      this.startLoop();
    }
  }

  private createFramebuffer(tex: WebGLTexture): WebGLFramebuffer {
    const gl = this.gl;
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return fb;
  }

  /** Compute the 1x720 pulsating blind mask on CPU (34 sin() calls total!) and upload 2.8 KB */
  private updateSlatTexture(tSec: number): void {
    const data = this.slatData;
    // Clear alpha channel
    for (let y = 0; y < SLAT_TEX_H; y++) {
      data[y * 4 + 3] = 0;
    }

    for (let i = 0; i < BLIND_SLATS.length; i++) {
      const [y0, y1] = BLIND_SLATS[i];
      const baseH = y1 - y0;
      const cy = 0.5 * (y0 + y1);
      const wave = 0.5 + 0.5 * Math.sin(tSec * 1.4 - i * 0.28);
      const halfH = 0.5 * baseH * (0.55 + 0.65 * wave);
      const start = Math.max(0, Math.floor(cy - halfH - 1));
      const end = Math.min(SLAT_TEX_H - 1, Math.ceil(cy + halfH + 1));

      for (let y = start; y <= end; y++) {
        const dist = Math.abs(y + 0.5 - cy) - halfH;
        const a = dist <= -0.5 ? 255 : dist >= 0.5 ? 0 : Math.round((0.5 - dist) * 255);
        const idx = y * 4 + 3;
        if (a > data[idx]) data[idx] = a;
      }
    }

    // Upload the tiny 2.8 KB 1D strip to both contexts via texSubImage2D
    this.bgGl.bindTexture(this.bgGl.TEXTURE_2D, this.bgSlatTex);
    this.bgGl.pixelStorei(this.bgGl.UNPACK_FLIP_Y_WEBGL, true);
    this.bgGl.texSubImage2D(this.bgGl.TEXTURE_2D, 0, 0, 0, 1, SLAT_TEX_H, this.bgGl.RGBA, this.bgGl.UNSIGNED_BYTE, data);

    this.gl.bindTexture(this.gl.TEXTURE_2D, this.glassSlatTex);
    this.gl.pixelStorei(this.gl.UNPACK_FLIP_Y_WEBGL, true);
    this.gl.texSubImage2D(this.gl.TEXTURE_2D, 0, 0, 0, 1, SLAT_TEX_H, this.gl.RGBA, this.gl.UNSIGNED_BYTE, data);
  }

  public refreshForeground(): void {
    if (this.destroyed) return;
    this.captureForegroundAndBlur();
    this.renderGlass();
  }

  public resize(): void {
    if (this.destroyed) return;
    const prevVw = this.vw;
    const prevVh = this.vh;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.vw = Math.max(1, window.innerWidth);
    this.vh = Math.max(1, window.innerHeight);

    const pw = Math.round(this.vw * this.dpr);
    const ph = Math.round(this.vh * this.dpr);

    this.bgCanvas.width = this.vw;
    this.bgCanvas.height = this.vh;
    this.bgCanvas.style.width = `${this.vw}px`;
    this.bgCanvas.style.height = `${this.vh}px`;

    this.canvas.width = pw;
    this.canvas.height = ph;
    this.canvas.style.width = `${this.vw}px`;
    this.canvas.style.height = `${this.vh}px`;

    this.fgCanvas.width = pw;
    this.fgCanvas.height = ph;

    const gl = this.gl;
    this.blurW = Math.max(1, Math.ceil(pw / 2));
    this.blurH = Math.max(1, Math.ceil(ph / 2));
    gl.bindTexture(gl.TEXTURE_2D, this.fgBlurTexA);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.blurW, this.blurH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, this.fgBlurTexB);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.blurW, this.blurH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    if (prevVw > 1 && prevVh > 1) {
      this.cx += (this.vw - prevVw) / 2;
      this.cy += (this.vh - prevVh) / 2;
      this.clampCenter();
    }

    this.captureForegroundAndBlur();
    this.renderFrame();
  }

  private captureForegroundAndBlur(): void {
    const ctx = this.fgCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.fgCanvas.width, this.fgCanvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawForeground(ctx, this.vw, this.vh);

    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.fgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.fgCanvas);

    const bw = this.blurW;
    const bh = this.blurH;
    gl.viewport(0, 0, bw, bh);
    gl.disable(gl.BLEND);
    gl.useProgram(this.blurProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(this.blurPosLoc);
    gl.vertexAttribPointer(this.blurPosLoc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(this.blurTexLoc, 0);
    gl.activeTexture(gl.TEXTURE0);

    const spread = this.config.blurAmount > 0 ? this.config.blurAmount * 3.0 : 0;
    if (spread <= 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbA);
      gl.bindTexture(gl.TEXTURE_2D, this.fgTex);
      gl.uniform2f(this.blurDirLoc, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      let readTex = this.fgTex;
      for (let i = 0; i < BLUR_ITERATIONS; i++) {
        const step = spread * (i * 0.65 + 0.6);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbB);
        gl.bindTexture(gl.TEXTURE_2D, readTex);
        gl.uniform2f(this.blurDirLoc, step / bw, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbA);
        gl.bindTexture(gl.TEXTURE_2D, this.fgBlurTexB);
        gl.uniform2f(this.blurDirLoc, 0, step / bh);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        readTex = this.fgBlurTexA;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private worldToLocal(wx: number, wy: number): [number, number] {
    const dx = wx - this.cx;
    const dy = wy - this.cy;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return [dx * c + dy * s, -dx * s + dy * c];
  }

  private hitTest(wx: number, wy: number): boolean {
    const [lx, ly] = this.worldToLocal(wx, wy);
    const hx = this.pillW * 0.5;
    const hy = this.pillH * 0.5;
    const r = Math.min(this.config.cornerRadius, hx, hy);
    return roundedRectSDF(lx, ly, hx, hy, r) <= 2;
  }

  private clampCenter(): void {
    const padX = Math.min(this.pillW, this.pillH) * 0.45;
    const padY = padX;
    this.cx = Math.max(padX, Math.min(this.vw - padX, this.cx));
    this.cy = Math.max(padY, Math.min(this.vh - padY, this.cy));
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!this.hitTest(e.clientX, e.clientY)) return;

    const [lx, ly] = this.worldToLocal(e.clientX, e.clientY);
    this.dragging = true;
    this.activePointerId = e.pointerId;
    this.grabLocalX = lx;
    this.grabLocalY = ly;
    this.vx = 0;
    this.vy = 0;
    this.omega = 0;
    this.lastMoveTime = performance.now();
    this.onCursorChange?.('grabbing');
    e.preventDefault();
    this.startLoop();
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.dragging) {
      this.onCursorChange?.(this.hitTest(e.clientX, e.clientY) ? 'grab' : '');
      return;
    }
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;

    const now = performance.now();
    const dt = Math.max((now - this.lastMoveTime) / 1000, 1 / 240);
    this.lastMoveTime = now;

    const prevCx = this.cx;
    const prevCy = this.cy;
    const prevAngle = this.angle;

    const mx = e.clientX;
    const my = e.clientY;
    const leverLen = Math.hypot(this.grabLocalX, this.grabLocalY);

    if (leverLen > 2) {
      const localToCenterAngle = Math.atan2(-this.grabLocalY, -this.grabLocalX);
      const dx = this.cx - mx;
      const dy = this.cy - my;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.001) {
        const dirX = dx / dist;
        const dirY = dy / dist;
        this.cx = mx + dirX * leverLen;
        this.cy = my + dirY * leverLen;
        this.angle = Math.atan2(dirY, dirX) - localToCenterAngle;
      }
    } else {
      this.cx = mx;
      this.cy = my;
    }

    this.clampCenter();

    let dAngle = this.angle - prevAngle;
    while (dAngle > Math.PI) dAngle -= Math.PI * 2;
    while (dAngle < -Math.PI) dAngle += Math.PI * 2;

    const instVx = (this.cx - prevCx) / dt;
    const instVy = (this.cy - prevCy) / dt;
    const instOmega = dAngle / dt;

    this.vx = this.vx * 0.6 + instVx * 0.4;
    this.vy = this.vy * 0.6 + instVy * 0.4;
    this.omega = this.omega * 0.6 + instOmega * 0.4;

    if (!this.animateBlinds) {
      this.renderGlass();
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.dragging) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;

    this.dragging = false;
    this.activePointerId = null;
    this.onCursorChange?.(this.hitTest(e.clientX, e.clientY) ? 'grab' : '');

    if (performance.now() - this.lastMoveTime > 80) {
      this.vx = 0;
      this.vy = 0;
      this.omega = 0;
    }

    const maxSpeed = 1400;
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > maxSpeed) {
      const k = maxSpeed / speed;
      this.vx *= k;
      this.vy *= k;
    }
    this.omega = Math.max(-8, Math.min(8, this.omega));

    if (Math.hypot(this.vx, this.vy) > 5 || Math.abs(this.omega) > 0.05) {
      this.startLoop();
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      if (this.destroyed) {
        this.rafId = null;
        return;
      }
      const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
      this.lastFrameTime = now;

      let moving = this.dragging;
      if (!this.dragging && (Math.hypot(this.vx, this.vy) > 4 || Math.abs(this.omega) > 0.02)) {
        moving = true;
        this.cx += this.vx * dt;
        this.cy += this.vy * dt;
        this.angle += this.omega * dt;

        const margin = Math.min(this.pillW, this.pillH) * 0.45;
        if (this.cx < margin) {
          this.cx = margin;
          this.vx = Math.abs(this.vx) * 0.35;
        } else if (this.cx > this.vw - margin) {
          this.cx = this.vw - margin;
          this.vx = -Math.abs(this.vx) * 0.35;
        }
        if (this.cy < margin) {
          this.cy = margin;
          this.vy = Math.abs(this.vy) * 0.35;
        } else if (this.cy > this.vh - margin) {
          this.cy = this.vh - margin;
          this.vy = -Math.abs(this.vy) * 0.35;
        }

        const linDecay = Math.exp(-5.5 * dt);
        const angDecay = Math.exp(-6.5 * dt);
        this.vx *= linDecay;
        this.vy *= linDecay;
        this.omega *= angDecay;
      } else if (!this.dragging) {
        this.vx = 0;
        this.vy = 0;
        this.omega = 0;
      }

      if (this.animateBlinds) {
        this.updateSlatTexture((now - this.startTime) / 1000);
        this.renderFrame();
        this.rafId = requestAnimationFrame(tick);
      } else if (moving) {
        this.renderGlass();
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderBlinds(): void {
    const gl = this.bgGl;
    gl.viewport(0, 0, this.bgCanvas.width, this.bgCanvas.height);
    gl.useProgram(this.bgProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgQuadBuf);
    gl.enableVertexAttribArray(this.bgPosLoc);
    gl.vertexAttribPointer(this.bgPosLoc, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bgStaticTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bgSlatTex);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private renderGlass(): void {
    const gl = this.gl;
    const pw = this.canvas.width;
    const ph = this.canvas.height;
    const dpr = this.dpr;
    const cfg = this.config;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pw, ph);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.glassProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glassBuf);
    gl.enableVertexAttribArray(this.glassPosLoc);
    gl.vertexAttribPointer(this.glassPosLoc, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.glassBgStaticTex);
    gl.uniform1i(this.glassUniforms.u_bgStaticTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.glassSlatTex);
    gl.uniform1i(this.glassUniforms.u_slatTex, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.fgTex);
    gl.uniform1i(this.glassUniforms.u_fgTex, 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.fgBlurTexA);
    gl.uniform1i(this.glassUniforms.u_fgBlurTex, 3);

    gl.uniform2f(this.glassUniforms.u_center, this.cx * dpr, this.cy * dpr);
    gl.uniform2f(this.glassUniforms.u_size, this.pillW * dpr, this.pillH * dpr);
    gl.uniform2f(this.glassUniforms.u_res, pw, ph);
    gl.uniform1f(this.glassUniforms.u_pad, SHADOW_PAD * dpr);
    gl.uniform1f(this.glassUniforms.u_angle, this.angle);

    gl.uniform1f(this.glassUniforms.u_radius, cfg.cornerRadius * dpr);
    gl.uniform1f(this.glassUniforms.u_refract, cfg.refraction);
    gl.uniform1f(this.glassUniforms.u_chroma, cfg.chromAberration);
    gl.uniform1f(this.glassUniforms.u_edgeHL, cfg.edgeHighlight);
    gl.uniform1f(this.glassUniforms.u_spec, cfg.specular);
    gl.uniform1f(this.glassUniforms.u_fresnel, cfg.fresnel);
    gl.uniform1f(this.glassUniforms.u_distort, cfg.distortion);
    gl.uniform1f(this.glassUniforms.u_alpha, cfg.opacity);
    gl.uniform1f(this.glassUniforms.u_sat, cfg.saturation);
    gl.uniform1f(this.glassUniforms.u_tint, cfg.tintStrength);
    gl.uniform1f(this.glassUniforms.u_zRadius, cfg.zRadius * dpr);
    gl.uniform1f(this.glassUniforms.u_brightness, cfg.brightness);
    gl.uniform1f(this.glassUniforms.u_shadowAlpha, cfg.shadowOpacity);
    gl.uniform1f(this.glassUniforms.u_shadowSpread, cfg.shadowSpread * dpr);
    gl.uniform1f(this.glassUniforms.u_shadowOffY, cfg.shadowOffsetY * dpr);
    gl.uniform1f(this.glassUniforms.u_bevelMode, cfg.bevelMode);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private renderFrame(): void {
    if (this.destroyed) return;
    this.renderBlinds();
    this.renderGlass();
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);

    this.bgGl.deleteTexture(this.bgStaticTex);
    this.bgGl.deleteTexture(this.bgSlatTex);
    this.bgGl.deleteBuffer(this.bgQuadBuf);
    this.bgGl.deleteProgram(this.bgProg);

    const gl = this.gl;
    gl.deleteTexture(this.glassBgStaticTex);
    gl.deleteTexture(this.glassSlatTex);
    gl.deleteTexture(this.fgTex);
    gl.deleteTexture(this.fgBlurTexA);
    gl.deleteTexture(this.fgBlurTexB);
    gl.deleteFramebuffer(this.blurFbA);
    gl.deleteFramebuffer(this.blurFbB);
    gl.deleteBuffer(this.quadBuf);
    gl.deleteBuffer(this.glassBuf);
    gl.deleteProgram(this.blurProg);
    gl.deleteProgram(this.glassProg);
  }
}
