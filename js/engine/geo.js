// Construction de géométrie low-poly (faces plates, couleurs par sommet).
import { compose, mat4, mul, cross, sub, norm } from './math.js';

export class Geo {
  constructor() {
    this.pos = [];
    this.col = [];
    this.m = mat4();
  }

  // Définit la transformation appliquée aux primitives suivantes.
  at(x = 0, y = 0, z = 0, yaw = 0, sx = 1, sy = sx, sz = sx, pitch = 0, roll = 0) {
    compose(this.m, x, y, z, yaw, sx, sy, sz, pitch, roll);
    return this;
  }

  reset() {
    this.m = mat4();
    return this;
  }

  tp(p) {
    const m = this.m;
    return [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ];
  }

  // Triangle en coordonnées locales ; couleur fixe ou fonction(point local).
  tri(a, b, c, color) {
    for (const p of [a, b, c]) {
      const w = this.tp(p);
      this.pos.push(w[0], w[1], w[2]);
      const k = typeof color === 'function' ? color(p) : color;
      this.col.push(k[0], k[1], k[2]);
    }
    return this;
  }

  quad(a, b, c, d, color) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
    return this;
  }

  box(w = 1, h = 1, d = 1, color = [1, 1, 1], y0 = 0) {
    const x = w / 2, z = d / 2, b = y0, t = y0 + h;
    const P = [
      [-x, b, -z], [x, b, -z], [x, b, z], [-x, b, z],
      [-x, t, -z], [x, t, -z], [x, t, z], [-x, t, z],
    ];
    this.quad(P[3], P[2], P[6], P[7], color); // +z
    this.quad(P[1], P[0], P[4], P[5], color); // -z
    this.quad(P[2], P[1], P[5], P[6], color); // +x
    this.quad(P[0], P[3], P[7], P[4], color); // -x
    this.quad(P[7], P[6], P[5], P[4], color); // haut
    this.quad(P[0], P[1], P[2], P[3], color); // bas
    return this;
  }

  // Cylindre / cône / prisme. rb = rayon bas, rt = rayon haut.
  cyl(rb = 0.5, rt = 0.5, h = 1, seg = 8, color = [1, 1, 1], y0 = 0, caps = true) {
    const ring = (r, y) => {
      const out = [];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
      }
      return out;
    };
    const B = ring(rb, y0), T = ring(rt, y0 + h);
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      if (rt > 0.0001) this.quad(B[j], B[i], T[i], T[j], color);
      else this.tri(B[j], B[i], T[i], color);
      if (caps) {
        if (rt > 0.0001) this.tri([0, y0 + h, 0], T[j], T[i], color);
        if (rb > 0.0001) this.tri([0, y0, 0], B[i], B[j], color);
      }
    }
    return this;
  }

  cone(r = 0.5, h = 1, seg = 6, color = [1, 1, 1], y0 = 0) {
    return this.cyl(r, 0, h, seg, color, y0);
  }

  // Icosphère éventuellement déformée (rochers, cristaux, têtes).
  sphere(r = 0.5, detail = 1, color = [1, 1, 1], jitter = 0, rnd = Math.random, yScale = 1) {
    const t = (1 + Math.sqrt(5)) / 2;
    let V = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ].map(norm);
    let F = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    for (let d = 0; d < detail; d++) {
      const cache = new Map();
      const mid = (a, b) => {
        const k = a < b ? a + '_' + b : b + '_' + a;
        if (cache.has(k)) return cache.get(k);
        const p = norm([(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2]);
        V.push(p);
        cache.set(k, V.length - 1);
        return V.length - 1;
      };
      const NF = [];
      for (const [a, b, c] of F) {
        const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
        NF.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
      }
      F = NF;
    }
    const S = V.map((p) => {
      const k = r * (1 + (jitter ? (rnd() * 2 - 1) * jitter : 0));
      return [p[0] * k, p[1] * k * yScale, p[2] * k];
    });
    for (const [a, b, c] of F) this.tri(S[a], S[b], S[c], color);
    return this;
  }

  // Anneau plat (couronne) dans le plan XZ.
  ring(r0 = 0.8, r1 = 1, seg = 32, color = [1, 1, 1], y = 0) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
      const p = (r, an) => [Math.cos(an) * r, y, Math.sin(an) * r];
      this.quad(p(r0, a), p(r0, b), p(r1, b), p(r1, a), color);
    }
    return this;
  }

  // Mur cylindrique ouvert (champs d'énergie), couleur dégradée du bas vers le haut.
  wall(r = 1, h = 1, seg = 48, cBottom = [1, 1, 1], cTop = [0, 0, 0]) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [Math.cos(a) * r, 0, Math.sin(a) * r];
      const p1 = [Math.cos(b) * r, 0, Math.sin(b) * r];
      const p2 = [Math.cos(b) * r, h, Math.sin(b) * r];
      const p3 = [Math.cos(a) * r, h, Math.sin(a) * r];
      const col = (p) => (p[1] > h / 2 ? cTop : cBottom);
      this.tri(p0, p1, p2, col).tri(p0, p2, p3, col);
      this.tri(p0, p2, p1, col).tri(p0, p3, p2, col);
    }
    return this;
  }

  // Disque plat.
  disc(r = 1, seg = 24, color = [1, 1, 1], y = 0, colEdge = null) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
      const pa = [Math.cos(a) * r, y, Math.sin(a) * r], pb = [Math.cos(b) * r, y, Math.sin(b) * r];
      const col = colEdge ? (p) => (p[0] === 0 && p[2] === 0 ? color : colEdge) : color;
      this.tri([0, y, 0], pb, pa, col);
    }
    return this;
  }

  // Ajoute une autre géométrie (déjà en coordonnées monde de celle-ci) via la transformation courante.
  merge(other) {
    for (let i = 0; i < other.pos.length; i += 9) {
      const a = other.pos.slice(i, i + 3), b = other.pos.slice(i + 3, i + 6), c = other.pos.slice(i + 6, i + 9);
      const ca = other.col.slice(i, i + 3), cb = other.col.slice(i + 3, i + 6), cc = other.col.slice(i + 6, i + 9);
      for (const [p, k] of [[a, ca], [b, cb], [c, cc]]) {
        const w = this.tp(p);
        this.pos.push(w[0], w[1], w[2]);
        this.col.push(k[0], k[1], k[2]);
      }
    }
    return this;
  }

  // Normales plates calculées depuis les triangles.
  normals() {
    const n = new Float32Array(this.pos.length);
    const P = this.pos;
    for (let i = 0; i < P.length; i += 9) {
      const a = [P[i], P[i + 1], P[i + 2]], b = [P[i + 3], P[i + 4], P[i + 5]], c = [P[i + 6], P[i + 7], P[i + 8]];
      const f = norm(cross(sub(b, a), sub(c, a)));
      for (let k = 0; k < 3; k++) {
        n[i + k * 3] = f[0]; n[i + k * 3 + 1] = f[1]; n[i + k * 3 + 2] = f[2];
      }
    }
    return n;
  }

  get count() {
    return this.pos.length / 3;
  }
}

export { mul };
