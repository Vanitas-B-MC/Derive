// Moteur de rendu WebGL2 minimal : géométrie instanciée, ciel, brouillard, particules.

const MAIN_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec3 aCol;
layout(location=3) in vec4 iM0;
layout(location=4) in vec4 iM1;
layout(location=5) in vec4 iM2;
layout(location=6) in vec4 iM3;
layout(location=7) in vec4 iTint;
uniform mat4 uVP;
out vec3 vNor;
out vec3 vCol;
out vec3 vWorld;
out float vEmi;
void main() {
  mat4 M = mat4(iM0, iM1, iM2, iM3);
  vec4 w = M * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNor = mat3(M) * aNor;
  vCol = aCol * iTint.rgb;
  vEmi = iTint.a;
  gl_Position = uVP * w;
}`;

const MAIN_FS = `#version 300 es
precision highp float;
in vec3 vNor;
in vec3 vCol;
in vec3 vWorld;
in float vEmi;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform float uFogHeight;
uniform float uAlpha;
uniform float uUnlit;
uniform float uFogAmount;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNor);
  if (!gl_FrontFacing) n = -n;
  vec3 col;
  if (uUnlit > 0.5) {
    col = vCol;
  } else {
    float d = max(dot(n, uSunDir), 0.0);
    vec3 hemi = mix(uGround, uSky, n.y * 0.5 + 0.5);
    // léger liseré pour détacher les silhouettes
    vec3 v = normalize(uCam - vWorld);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.18;
    col = vCol * (hemi + uSunCol * d) + uSky * rim;
    col = mix(col, vCol * 1.4, clamp(vEmi, 0.0, 1.0)) + vCol * max(vEmi - 1.0, 0.0);
  }
  float dist = length(vWorld - uCam);
  float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  float h = clamp(1.0 - (vWorld.y - uFogHeight) / 30.0, 0.0, 1.0);
  f = clamp(f + h * h * 0.25 * clamp(dist / 60.0, 0.0, 1.0), 0.0, 1.0) * uFogAmount;
  col = mix(col, uFogCol, f);
  outColor = vec4(col, uAlpha);
}`;

const SKY_VS = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos; gl_Position = vec4(aPos, 0.9999, 1.0); }`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform mat4 uInvVP;
uniform vec3 uCam;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uFogCol;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uTime;
uniform vec3 uStarCol;
out vec4 outColor;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  vec4 p = uInvVP * vec4(vUv, 1.0, 1.0);
  vec3 dir = normalize(p.xyz / p.w - uCam);
  float y = dir.y;
  vec3 col = mix(uHorizon, uTop, pow(clamp(y, 0.0, 1.0), 0.55));
  col = mix(col, uFogCol, clamp(1.0 - y * 4.0, 0.0, 1.0) * 0.85);
  float s = max(dot(dir, uSunDir), 0.0);
  col += uSunCol * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.25);
  // étoiles / poussière lointaine
  vec3 q = floor(dir * 180.0);
  float st = step(0.9965, hash(q)) * clamp(y * 3.0, 0.0, 1.0);
  col += uStarCol * st * (0.6 + 0.4 * sin(uTime * 2.0 + hash(q + 3.0) * 20.0));
  outColor = vec4(col, 1.0);
}`;

const PART_VS = `#version 300 es
layout(location=0) in vec4 aPosSize;
layout(location=1) in vec4 aCol;
uniform mat4 uVP;
uniform float uScreenH;
out vec4 vCol;
void main() {
  gl_Position = uVP * vec4(aPosSize.xyz, 1.0);
  gl_PointSize = clamp(aPosSize.w * uScreenH / max(gl_Position.w, 0.1), 1.0, 256.0);
  vCol = aCol;
}`;

const PART_FS = `#version 300 es
precision mediump float;
in vec4 vCol;
uniform float uSoft;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = dot(c, c);
  if (d > 1.0) discard;
  float a = mix(1.0, (1.0 - d) * (1.0 - d), uSoft);
  outColor = vec4(vCol.rgb * (uSoft > 0.5 ? a : 1.0), vCol.a * a);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

const FLOATS_PER_INSTANCE = 20;

export class Model {
  constructor(renderer, geo, opts = {}) {
    const gl = renderer.gl;
    this.gl = gl;
    this.count = geo.count;
    this.transparent = !!(opts.transparent || opts.additive);
    this.additive = !!opts.additive;
    this.unlit = !!(opts.unlit || opts.additive);
    this.alpha = opts.alpha ?? 1;
    this.fog = opts.fog ?? 1;
    this.order = opts.order ?? 0;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const buf = (data, loc) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    };
    buf(new Float32Array(geo.pos), 0);
    buf(geo.normals(), 1);
    buf(new Float32Array(geo.col), 2);
    this.ibuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
    for (let i = 0; i < 5; i++) {
      gl.enableVertexAttribArray(3 + i);
      gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, FLOATS_PER_INSTANCE * 4, i * 16);
      gl.vertexAttribDivisor(3 + i, 1);
    }
    gl.bindVertexArray(null);
    this.data = new Float32Array(FLOATS_PER_INSTANCE * 16);
    this.n = 0;
    this.cap = 16;
    this.gpuCap = 0;
  }

  push(m, r = 1, g = 1, b = 1, e = 0) {
    if (this.n >= this.cap) {
      const nd = new Float32Array(this.data.length * 2);
      nd.set(this.data);
      this.data = nd;
      this.cap *= 2;
    }
    const o = this.n * FLOATS_PER_INSTANCE;
    this.data.set(m, o);
    this.data[o + 16] = r;
    this.data[o + 17] = g;
    this.data[o + 18] = b;
    this.data[o + 19] = e;
    this.n++;
  }

  upload() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
    if (this.cap !== this.gpuCap) {
      gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
      this.gpuCap = this.cap;
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * FLOATS_PER_INSTANCE);
  }
}

class ParticleBuffer {
  constructor(gl, cap = 4096) {
    this.gl = gl;
    this.cap = cap;
    this.data = new Float32Array(cap * 8);
    this.n = 0;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);
  }

  add(x, y, z, size, r, g, b, a) {
    if (this.n >= this.cap) return;
    const o = this.n * 8;
    const d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size;
    d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a;
    this.n++;
  }
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 indisponible');
    this.gl = gl;
    this.canvas = canvas;
    this.models = [];
    this.main = program(gl, MAIN_VS, MAIN_FS);
    this.sky = program(gl, SKY_VS, SKY_FS);
    this.part = program(gl, PART_VS, PART_FS);
    this.skyVao = gl.createVertexArray();
    gl.bindVertexArray(this.skyVao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.glow = new ParticleBuffer(gl, 6000);
    this.smoke = new ParticleBuffer(gl, 2500);
    this.renderScale = 1;
    this.stats = { draws: 0, instances: 0, tris: 0 };
  }

  model(geo, opts) {
    const m = new Model(this, geo, opts);
    this.models.push(m);
    this.models.sort((a, b) => a.order - b.order);
    return m;
  }

  dispose(model) {
    const i = this.models.indexOf(model);
    if (i >= 0) this.models.splice(i, 1);
  }

  begin() {
    for (const m of this.models) m.n = 0;
    this.glow.n = 0;
    this.smoke.n = 0;
  }

  resize() {
    const c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.renderScale;
    const w = Math.max(1, Math.floor(c.clientWidth * dpr));
    const h = Math.max(1, Math.floor(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    return [w, h];
  }

  render(cam, env, time) {
    const gl = this.gl;
    const [w, h] = this.resize();
    gl.viewport(0, 0, w, h);
    gl.clearColor(env.fogCol[0], env.fogCol[1], env.fogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.stats.draws = 0;
    this.stats.instances = 0;
    this.stats.tris = 0;

    // Ciel
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.sky.p);
    const su = this.sky.u;
    gl.uniformMatrix4fv(su.uInvVP, false, cam.invVP);
    gl.uniform3fv(su.uCam, cam.pos);
    gl.uniform3fv(su.uTop, env.skyTop);
    gl.uniform3fv(su.uHorizon, env.skyHorizon);
    gl.uniform3fv(su.uFogCol, env.fogCol);
    gl.uniform3fv(su.uSunDir, env.sunDir);
    gl.uniform3fv(su.uSunCol, env.sunCol);
    gl.uniform3fv(su.uStarCol, env.stars || [0, 0, 0]);
    gl.uniform1f(su.uTime, time);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Géométrie
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.main.p);
    const u = this.main.u;
    gl.uniformMatrix4fv(u.uVP, false, cam.vp);
    gl.uniform3fv(u.uCam, cam.pos);
    gl.uniform3fv(u.uSunDir, env.sunDir);
    gl.uniform3fv(u.uSunCol, env.sunCol);
    gl.uniform3fv(u.uSky, env.ambientSky);
    gl.uniform3fv(u.uGround, env.ambientGround);
    gl.uniform3fv(u.uFogCol, env.fogCol);
    gl.uniform1f(u.uFogDensity, env.fogDensity);
    gl.uniform1f(u.uFogHeight, env.fogHeight ?? -100);

    const drawSet = (list) => {
      for (const m of list) {
        if (!m.n) continue;
        m.upload();
        gl.uniform1f(u.uAlpha, m.alpha);
        gl.uniform1f(u.uUnlit, m.unlit ? 1 : 0);
        gl.uniform1f(u.uFogAmount, m.fog);
        if (m.transparent) {
          gl.blendFunc(m.additive ? gl.SRC_ALPHA : gl.SRC_ALPHA, m.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        }
        gl.bindVertexArray(m.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, m.n);
        this.stats.draws++;
        this.stats.instances += m.n;
        this.stats.tris += (m.count / 3) * m.n;
      }
    };

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    drawSet(this.models.filter((m) => !m.transparent));

    // Fumée (mélange alpha), puis transparents, puis lueurs additives
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    this.drawParticles(this.smoke, cam, h, false);
    gl.useProgram(this.main.p);
    drawSet(this.models.filter((m) => m.transparent));
    this.drawParticles(this.glow, cam, h, true);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  drawParticles(pb, cam, h, additive) {
    if (!pb.n) return;
    const gl = this.gl;
    gl.useProgram(this.part.p);
    gl.uniformMatrix4fv(this.part.u.uVP, false, cam.vp);
    gl.uniform1f(this.part.u.uScreenH, h * cam.projScale);
    gl.uniform1f(this.part.u.uSoft, 1);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(pb.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, pb.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pb.data, 0, pb.n * 8);
    gl.drawArrays(gl.POINTS, 0, pb.n);
    this.stats.draws++;
  }
}
