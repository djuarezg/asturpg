import type { SliceAtlas, StackedModel } from './atlas';

/**
 * Sprite stacking renderer.
 *
 * Every slice of every object is one instanced quad lying flat at height z.
 * The vertex shader applies the object yaw, the camera rotation and an oblique
 * projection (screen y = v*k - z*h) and writes a depth along the projection
 * direction, so the depth buffer orders all slices exactly with no CPU sorting.
 * We render into a low-resolution framebuffer and blit it up by an integer factor.
 */

const VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec4 a_posYaw;
layout(location = 2) in vec2 a_half;
layout(location = 3) in vec4 a_uv;
uniform vec2 u_cam;        // camera target, world voxel units
uniform vec2 u_rot;        // cos, sin of camera angle
uniform vec2 u_res;        // internal resolution
uniform vec2 u_proj;       // k = ground y scale, h = pixels per voxel of height
uniform vec2 u_snap;       // sub-pixel camera offset to remove (keeps the world pixel-locked)
out vec2 v_uv;
void main() {
  // Grow each quad by a hair so neighbours overlap (no cracks); UVs grow to match
  // and sample the atlas padding, which repeats the slice's edge texels.
  vec2 e = a_corner * 2.0 - 1.0;
  vec2 local = e * (a_half + 0.03);
  float c = cos(a_posYaw.w), s = sin(a_posYaw.w);
  vec2 w = a_posYaw.xy - u_cam + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  float u = w.x * u_rot.x - w.y * u_rot.y;
  float v = w.x * u_rot.y + w.y * u_rot.x;
  float z = a_posYaw.z;
  vec2 p = vec2(u, v * u_proj.x - z * u_proj.y) + floor(u_res * 0.5) + u_snap;
  float depth = v * u_proj.y + z * u_proj.x;
  gl_Position = vec4(p.x / u_res.x * 2.0 - 1.0, 1.0 - p.y / u_res.y * 2.0, -depth / 4096.0, 1.0);
  v_uv = mix(a_uv.xy, a_uv.zw, a_corner) + e * 0.03 * (a_uv.zw - a_uv.xy) / (2.0 * a_half);
}`;

const FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_atlas;
uniform vec3 u_tint;
out vec4 o;
void main() {
  vec4 c = texture(u_atlas, v_uv);
  if (c.a < 0.5) discard;
  // emissive texels (alpha 250) ignore the day/night tint
  o = vec4(c.a > 0.99 ? c.rgb * u_tint : c.rgb, 1.0);
}`;

export const FLOATS_PER_INSTANCE = 10; // x y z yaw | hw hd | u0 v0 u1 v1

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader error');
  return sh;
}

/** A growable list of slice instances with its own GPU buffer. */
export class InstanceBatch {
  data = new Float32Array(FLOATS_PER_INSTANCE * 1024);
  count = 0;
  private uploaded = -1;
  readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    cornerBuf: WebGLBuffer,
    private readonly usage: number,
  ) {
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
    attr(2, 2, 4);
    attr(3, 4, 6);
    gl.bindVertexArray(null);
  }

  clear(): void {
    this.count = 0;
  }

  /** Adds every slice of a model, base at height z, rotated by yaw. */
  add(m: StackedModel, x: number, y: number, z = 0, yaw = 0): void {
    const n = m.sliceZ.length;
    const need = (this.count + n) * FLOATS_PER_INSTANCE;
    if (need > this.data.length) {
      const grown = new Float32Array(Math.max(need, this.data.length * 2));
      grown.set(this.data);
      this.data = grown;
    }
    const hw = m.w / 2;
    const hd = m.d / 2;
    let o = this.count * FLOATS_PER_INSTANCE;
    for (let i = 0; i < n; i++) {
      const d = this.data;
      d[o] = x;
      d[o + 1] = y;
      d[o + 2] = z + m.sliceZ[i];
      d[o + 3] = yaw;
      d[o + 4] = hw;
      d[o + 5] = hd;
      d[o + 6] = m.sliceUV[i * 4];
      d[o + 7] = m.sliceUV[i * 4 + 1];
      d[o + 8] = m.sliceUV[i * 4 + 2];
      d[o + 9] = m.sliceUV[i * 4 + 3];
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
  }
}

export interface View {
  x: number;
  y: number;
  angle: number;
  tint: [number, number, number];
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly corner: WebGLBuffer;
  private readonly atlasTex: WebGLTexture;
  private fbo: WebGLFramebuffer | null = null;
  private fboTex: WebGLTexture | null = null;
  private fboDepth: WebGLRenderbuffer | null = null;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};

  /** Internal (low) resolution and the integer upscale factor. */
  width = 0;
  height = 0;
  scale = 1;
  /** Extra zoom steps chosen by the player (added to the automatic scale). */
  zoom = 0;
  /** Oblique projection: ground y scale and pixels per voxel of height. */
  k = 1;
  h = 1;
  clearColor: [number, number, number] = [0.07, 0.16, 0.22];

  constructor(
    readonly canvas: HTMLCanvasElement,
    atlas: SliceAtlas,
    private readonly targetHeight = 360,
  ) {
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, alpha: false });
    if (!gl) throw new Error('WebGL2 no disponible');
    this.gl = gl;

    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link error');
    this.prog = p;
    for (const n of ['u_cam', 'u_rot', 'u_res', 'u_proj', 'u_snap', 'u_atlas', 'u_tint'])
      this.u[n] = gl.getUniformLocation(p, n);

    this.corner = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corner);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);

    this.atlasTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, atlas.size, atlas.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.pixels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  static maxTextureSize(): number {
    const gl = document.createElement('canvas').getContext('webgl2');
    return gl ? (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) : 0;
  }

  createBatch(dynamic: boolean): InstanceBatch {
    const gl = this.gl;
    return new InstanceBatch(gl, this.corner, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
  }

  resize(): void {
    const gl = this.gl;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const ch = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    const scale = Math.max(1, Math.round(ch / this.targetHeight) + this.zoom);
    const w = Math.ceil(cw / scale);
    const h = Math.ceil(ch / scale);
    if (cw === this.canvas.width && ch === this.canvas.height && scale === this.scale && this.fbo) return;
    this.canvas.width = cw;
    this.canvas.height = ch;
    this.scale = scale;
    this.width = w;
    this.height = h;

    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.fboTex) gl.deleteTexture(this.fboTex);
    if (this.fboDepth) gl.deleteRenderbuffer(this.fboDepth);
    this.fboTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    this.fboDepth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.fboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    this.fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.fboDepth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** World (voxel) position to internal-resolution screen pixels, for UI anchoring. */
  project(view: View, x: number, y: number, z: number): [number, number] {
    const c = Math.cos(view.angle);
    const s = Math.sin(view.angle);
    const wx = x - view.x;
    const wy = y - view.y;
    const u = wx * c - wy * s;
    const v = wx * s + wy * c;
    return [u + Math.floor(this.width / 2), v * this.k - z * this.h + Math.floor(this.height / 2)];
  }

  render(view: View, batches: InstanceBatch[]): void {
    const gl = this.gl;
    this.resize();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(...this.clearColor, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);

    gl.useProgram(this.prog);
    const c = Math.cos(view.angle);
    const s = Math.sin(view.angle);
    // Lock the world to the pixel grid: remove the fractional part of the camera's screen position.
    const camU = view.x * c - view.y * s;
    const camV = (view.x * s + view.y * c) * this.k;
    gl.uniform2f(this.u.u_cam, view.x, view.y);
    gl.uniform2f(this.u.u_snap, camU - Math.floor(camU), camV - Math.floor(camV));
    gl.uniform2f(this.u.u_rot, c, s);
    gl.uniform2f(this.u.u_res, this.width, this.height);
    gl.uniform2f(this.u.u_proj, this.k, this.h);
    gl.uniform3f(this.u.u_tint, ...view.tint);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(this.u.u_atlas, 0);

    for (const b of batches) {
      if (!b.count) continue;
      b.upload();
      gl.bindVertexArray(b.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count);
    }
    gl.bindVertexArray(null);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    const ch = this.canvas.height;
    gl.blitFramebuffer(
      0, 0, this.width, this.height,
      0, ch - this.height * this.scale, this.width * this.scale, ch,
      gl.COLOR_BUFFER_BIT, gl.NEAREST,
    );
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
}
