import { SLICE_STRIDE, type SliceAtlas, type StackedModel } from './atlas';
import { PALETTE_SIZE, paletteTexture, paletteVersion } from './palette';

/**
 * Sprite stacking renderer.
 *
 * Every slice of every object is one instanced quad lying flat at height z. The vertex
 * shader applies object yaw, camera rotation and an oblique projection
 * (screen y = v·k − z·h) and writes depth along the projection direction, so the depth
 * buffer orders all slices exactly without CPU sorting. Passes, all at low resolution:
 *   1. opaque slices (palette lookup, day/night, glowing windows, water shimmer, hit flash)
 *   2. soft shadows (blended, no depth write)
 *   3. player silhouette where hidden behind buildings
 *   4. post: upscale by an integer factor, stylised outlines from depth edges, vignette.
 */

const VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec4 a_posYaw;
layout(location = 2) in vec4 a_offHalf;
layout(location = 3) in vec4 a_uv;
layout(location = 4) in vec3 a_extra;   // layer, palette row, flash
uniform vec2 u_cam;
uniform vec2 u_rot;
uniform vec2 u_res;
uniform vec2 u_proj;
uniform vec2 u_snap;
out vec3 v_uvl;
flat out float v_row;
out float v_flash;
out vec2 v_world;
void main() {
  vec2 e = a_corner * 2.0 - 1.0;
  vec2 local = a_offHalf.xy + e * (a_offHalf.zw + 0.03);
  float c = cos(a_posYaw.w), s = sin(a_posYaw.w);
  vec2 wp = a_posYaw.xy + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 w = wp - u_cam;
  float u = w.x * u_rot.x - w.y * u_rot.y;
  float v = w.x * u_rot.y + w.y * u_rot.x;
  float z = a_posYaw.z;
  vec2 p = vec2(u, v * u_proj.x - z * u_proj.y) + floor(u_res * 0.5) + u_snap;
  float depth = v * u_proj.y + z * u_proj.x;
  gl_Position = vec4(p.x / u_res.x * 2.0 - 1.0, 1.0 - p.y / u_res.y * 2.0, -depth / 4096.0, 1.0);
  vec2 texel = (a_uv.zw - a_uv.xy) / (2.0 * a_offHalf.zw);
  v_uvl = vec3(mix(a_uv.xy, a_uv.zw, a_corner) + e * 0.03 * texel, a_extra.x);
  v_row = a_extra.y;
  v_flash = a_extra.z;
  v_world = wp;
}`;

const FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 v_uvl;
flat in float v_row;
in float v_flash;
in vec2 v_world;
uniform sampler2DArray u_atlas;
uniform sampler2D u_pal;
uniform vec3 u_tint;
uniform float u_night;
uniform float u_time;
uniform int u_mode;     // 0 opaque, 1 shadow, 2 silhouette
out vec4 o;
void main() {
  vec2 t = texture(u_atlas, v_uvl).rg;
  float idx = floor(t.r * 255.0 + 0.5);
  if (idx < 0.5) discard;
  if (u_mode == 1) { o = vec4(0.04, 0.06, 0.12, 0.34); return; }
  if (u_mode == 2) {
    if (mod(gl_FragCoord.x + gl_FragCoord.y, 2.0) < 1.0) discard;
    o = vec4(0.98, 0.86, 0.5, 1.0); return;
  }
  vec4 p = texelFetch(u_pal, ivec2(int(idx), int(v_row)), 0);
  float flag = floor(p.a * 255.0 + 0.5);
  // Cel shading: the baked light is snapped to a few bands, and the bands are hue
  // shifted (cool violet shadows, warm highlights) the way pixel artists ramp colours.
  float s = t.g * 1.5;
  float band = s < 0.70 ? 0.66 : s < 0.88 ? 0.82 : s < 1.06 ? 1.0 : 1.12;
  vec3 hue = band < 0.7 ? vec3(0.80, 0.82, 1.02) : band < 0.9 ? vec3(0.92, 0.93, 1.0) : band > 1.05 ? vec3(1.03, 1.0, 0.90) : vec3(1.0);
  vec3 c = p.rgb * band * hue;
  float shade = band;
  if (flag == 1.0) {
    // emissive: unaffected by night
  } else if (flag == 2.0) {
    c = mix(c * u_tint, vec3(1.0, 0.76, 0.38) * (0.75 + 0.25 * shade), u_night);
  } else if (flag == 3.0) {
    float w = sin(v_world.x * 0.06 + u_time * 1.4) * sin(v_world.y * 0.08 - u_time * 1.1);
    c *= (1.0 + 0.14 * w) * u_tint;
  } else {
    c *= u_tint;
  }
  if (v_flash > 0.0) c = mix(c, vec3(1.0), v_flash);
  else if (v_flash < 0.0) c = mix(c, vec3(1.0, 0.25, 0.18), -v_flash);
  o = vec4(c, 1.0);
}`;

const POST_VS = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const POST_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_color;
uniform highp sampler2D u_depth;
uniform vec2 u_res;
uniform float u_scale;
uniform float u_canvasH;
uniform vec2 u_canvas;
uniform vec3 u_outline;
uniform float u_shake;
out vec4 o;
float dep(ivec2 t) {
  t = clamp(t, ivec2(0), ivec2(u_res) - 1);
  return texelFetch(u_depth, t, 0).r;
}
void main() {
  float yTop = u_canvasH - gl_FragCoord.y;
  ivec2 p = ivec2(floor(gl_FragCoord.x / u_scale), floor(yTop / u_scale));
  ivec2 t = ivec2(p.x, int(u_res.y) - 1 - p.y);
  if (t.x >= int(u_res.x) || t.y < 0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec3 c = texelFetch(u_color, t, 0).rgb;
  float d = dep(t);
  // Selective outline: a background pixel next to something nearer takes a dark,
  // slightly violet version of that nearer object's colour.
  ivec2 nb[4] = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));
  float best = d;
  ivec2 bt = t;
  for (int i = 0; i < 4; i++) {
    ivec2 q = clamp(t + nb[i], ivec2(0), ivec2(u_res) - 1);
    float dq = dep(q);
    if (dq < best) { best = dq; bt = q; }
  }
  if (d - best > 0.0009) {
    vec3 oc = texelFetch(u_color, bt, 0).rgb;
    c = mix(oc * vec3(0.30, 0.28, 0.40), u_outline, 0.25);
  }
  vec2 uv = gl_FragCoord.xy / u_canvas - 0.5;
  c *= 1.0 - dot(uv, uv) * 0.38;
  c += u_shake * vec3(0.25, 0.0, 0.0) * (0.6 + dot(uv, uv) * 2.0);
  o = vec4(c, 1.0);
}`;

export const FLOATS_PER_INSTANCE = 15;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader error');
  return sh;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link error');
  return p;
}

/** A growable list of slice instances with its own GPU buffer. */
export class InstanceBatch {
  data: Float32Array;
  count = 0;
  private uploaded = -1;
  readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    cornerBuf: WebGLBuffer,
    private readonly usage: number,
    capacity = 1024,
  ) {
    this.data = new Float32Array(FLOATS_PER_INSTANCE * capacity);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const stride = FLOATS_PER_INSTANCE * 4;
    const attr = (loc: number, size: number, off: number) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off * 4);
      gl.vertexAttribDivisor(loc, 1);
    };
    attr(1, 4, 0);
    attr(2, 4, 4);
    attr(3, 4, 8);
    attr(4, 3, 12);
    gl.bindVertexArray(null);
  }

  clear(): void {
    this.count = 0;
    this.uploaded = -1;
  }

  /** Adds every slice of a model, base at height z, rotated by yaw, recoloured by palette row. */
  add(m: StackedModel, x: number, y: number, z = 0, yaw = 0, row = 0, flash = 0): void {
    const n = m.count;
    const need = (this.count + n) * FLOATS_PER_INSTANCE;
    if (need > this.data.length) {
      const grown = new Float32Array(Math.max(need, this.data.length * 2));
      grown.set(this.data);
      this.data = grown;
    }
    const d = this.data;
    let o = this.count * FLOATS_PER_INSTANCE;
    for (let i = 0; i < n; i++) {
      const s = i * SLICE_STRIDE;
      d[o] = x;
      d[o + 1] = y;
      d[o + 2] = z + m.slice[s];
      d[o + 3] = yaw;
      d[o + 4] = m.slice[s + 2];
      d[o + 5] = m.slice[s + 3];
      d[o + 6] = m.slice[s + 4];
      d[o + 7] = m.slice[s + 5];
      d[o + 8] = m.uv[i * 4];
      d[o + 9] = m.uv[i * 4 + 1];
      d[o + 10] = m.uv[i * 4 + 2];
      d[o + 11] = m.uv[i * 4 + 3];
      d[o + 12] = m.slice[s + 1];
      d[o + 13] = row;
      d[o + 14] = flash;
      o += FLOATS_PER_INSTANCE;
    }
    this.count += n;
    this.uploaded = -1;
  }

  upload(): void {
    if (this.uploaded === this.count) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count * FLOATS_PER_INSTANCE), this.usage);
    this.uploaded = this.count;
    if (this.usage === gl.STATIC_DRAW) this.data = new Float32Array(0); // GPU owns it now
  }

  dispose(): void {
    this.gl.deleteBuffer(this.vbo);
    this.gl.deleteVertexArray(this.vao);
  }
}

export interface View {
  x: number;
  y: number;
  angle: number;
  tint: [number, number, number];
  night: number;
  time: number;
  shake: number;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly post: WebGLProgram;
  private readonly corner: WebGLBuffer;
  private readonly atlasTex: WebGLTexture;
  private readonly palTex: WebGLTexture;
  private palVersion = -1;
  private fbo: WebGLFramebuffer | null = null;
  private colorTex: WebGLTexture | null = null;
  private depthTex: WebGLTexture | null = null;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private readonly pu: Record<string, WebGLUniformLocation | null> = {};
  private readonly emptyVao: WebGLVertexArrayObject;

  width = 0;
  height = 0;
  scale = 1;
  zoom = 0;
  k = 1;
  h = 1;
  clearColor: [number, number, number] = [0.08, 0.2, 0.28];
  drawnInstances = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    atlas: SliceAtlas,
    private readonly targetHeight = 360,
  ) {
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, alpha: false });
    if (!gl) throw new Error('WebGL2 no disponible');
    this.gl = gl;
    this.prog = program(gl, VS, FS);
    for (const n of ['u_cam', 'u_rot', 'u_res', 'u_proj', 'u_snap', 'u_atlas', 'u_pal', 'u_tint', 'u_night', 'u_time', 'u_mode'])
      this.u[n] = gl.getUniformLocation(this.prog, n);
    this.post = program(gl, POST_VS, POST_FS);
    for (const n of ['u_color', 'u_depth', 'u_res', 'u_scale', 'u_canvasH', 'u_canvas', 'u_outline', 'u_shake'])
      this.pu[n] = gl.getUniformLocation(this.post, n);
    this.emptyVao = gl.createVertexArray()!;

    this.corner = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corner);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);

    this.atlasTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlasTex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RG8, atlas.size, atlas.size, atlas.layers.length);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    atlas.layers.forEach((px, i) =>
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, atlas.size, atlas.size, 1, gl.RG, gl.UNSIGNED_BYTE, px),
    );
    for (const [p, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, v);

    this.palTex = gl.createTexture()!;
    this.uploadPalette();
  }

  private uploadPalette(): void {
    if (this.palVersion === paletteVersion()) return;
    const gl = this.gl;
    const { data, rows, version } = paletteTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, PALETTE_SIZE, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.palVersion = version;
  }

  static maxTextureSize(): number {
    const gl = document.createElement('canvas').getContext('webgl2');
    return gl ? (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) : 0;
  }

  createBatch(dynamic: boolean, capacity = 1024): InstanceBatch {
    const gl = this.gl;
    return new InstanceBatch(gl, this.corner, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW, capacity);
  }

  resize(): void {
    const gl = this.gl;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const ch = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    const scale = Math.max(1, Math.round(ch / this.targetHeight) + this.zoom);
    if (cw === this.canvas.width && ch === this.canvas.height && scale === this.scale && this.fbo) return;
    const w = Math.ceil(cw / scale);
    const h = Math.ceil(ch / scale);
    this.canvas.width = cw;
    this.canvas.height = ch;
    this.scale = scale;
    this.width = w;
    this.height = h;
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.colorTex) gl.deleteTexture(this.colorTex);
    if (this.depthTex) gl.deleteTexture(this.depthTex);
    const tex = (fmt: number) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return t;
    };
    this.colorTex = tex(gl.RGBA8);
    this.depthTex = tex(gl.DEPTH_COMPONENT24);
    this.fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** World (voxel) position to internal-resolution screen pixels. */
  project(view: View, x: number, y: number, z: number): [number, number] {
    const c = Math.cos(view.angle);
    const s = Math.sin(view.angle);
    const wx = x - view.x;
    const wy = y - view.y;
    const u = wx * c - wy * s;
    const v = wx * s + wy * c;
    return [u + Math.floor(this.width / 2), v * this.k - z * this.h + Math.floor(this.height / 2)];
  }

  /** World position to CSS pixels, for HTML overlays. */
  projectCss(view: View, x: number, y: number, z: number): [number, number] {
    const [px, py] = this.project(view, x, y, z);
    const k = this.scale / (window.devicePixelRatio || 1);
    return [px * k, py * k];
  }

  render(
    view: View,
    opaque: InstanceBatch[],
    shadows: InstanceBatch[],
    silhouette: InstanceBatch | null,
    dynamic: InstanceBatch[] = [],
  ): void {
    const gl = this.gl;
    this.resize();
    this.uploadPalette();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(...this.clearColor, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    gl.useProgram(this.prog);
    const c = Math.cos(view.angle);
    const s = Math.sin(view.angle);
    const camU = view.x * c - view.y * s;
    const camV = (view.x * s + view.y * c) * this.k;
    gl.uniform2f(this.u.u_cam, view.x, view.y);
    gl.uniform2f(this.u.u_snap, camU - Math.floor(camU), camV - Math.floor(camV));
    gl.uniform2f(this.u.u_rot, c, s);
    gl.uniform2f(this.u.u_res, this.width, this.height);
    gl.uniform2f(this.u.u_proj, this.k, this.h);
    gl.uniform3f(this.u.u_tint, ...view.tint);
    gl.uniform1f(this.u.u_night, view.night);
    gl.uniform1f(this.u.u_time, view.time);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlasTex);
    gl.uniform1i(this.u.u_atlas, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    gl.uniform1i(this.u.u_pal, 1);

    let drawn = 0;
    const draw = (b: InstanceBatch) => {
      if (!b.count) return;
      b.upload();
      gl.bindVertexArray(b.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count);
      drawn += b.count;
    };

    gl.uniform1i(this.u.u_mode, 0);
    opaque.forEach(draw);

    // The silhouette is tested against the static scene only, before the actors
    // themselves are drawn (so their own slices never hide them).
    if (silhouette) {
      gl.depthMask(false);
      gl.depthFunc(gl.GREATER);
      gl.uniform1i(this.u.u_mode, 2);
      draw(silhouette);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
    }
    gl.uniform1i(this.u.u_mode, 0);
    dynamic.forEach(draw);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1i(this.u.u_mode, 1);
    shadows.forEach(draw);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    this.drawnInstances = drawn;

    // Post-process straight into the canvas.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.post);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.uniform1i(this.pu.u_color, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.uniform1i(this.pu.u_depth, 1);
    gl.uniform2f(this.pu.u_res, this.width, this.height);
    gl.uniform1f(this.pu.u_scale, this.scale);
    gl.uniform1f(this.pu.u_canvasH, this.canvas.height);
    gl.uniform2f(this.pu.u_canvas, this.canvas.width, this.canvas.height);
    gl.uniform3f(this.pu.u_outline, 0.05 * view.tint[0], 0.06 * view.tint[1], 0.12 * view.tint[2]);
    gl.uniform1f(this.pu.u_shake, view.shake);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
