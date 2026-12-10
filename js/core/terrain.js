// Terrain procédural : carte de hauteur, obstacles, placement des objets interactifs.
import { makeNoise, makeRng } from './rng.js';

export const WORLD = 280; // côté de la carte en mètres
export const HALF = WORLD / 2;
export const CELL = 2;
export const N = WORLD / CELL; // nombre de cases par côté
export const PLAY = HALF * 0.86; // limite jouable

export class Terrain {
  constructor(biome, seed) {
    this.biome = biome;
    this.seed = seed;
    const noise = makeNoise(seed);
    const warp = makeNoise(seed + 77);
    const t = biome.terrain;
    this.h = new Float32Array((N + 1) * (N + 1));
    this.waterLevel = t.water ? -t.amp * 0.15 : null;
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const x = -HALF + i * CELL, z = -HALF + j * CELL;
        const wx = x + warp.fbm(x * 0.01, z * 0.01, 2) * 18;
        const wz = z + warp.fbm(x * 0.01 + 40, z * 0.01, 2) * 18;
        let h = noise.fbm(wx * t.freq, wz * t.freq, 4) * t.amp;
        h += (noise.ridge(wx * t.freq * 0.7 + 9, wz * t.freq * 0.7, 3) - 0.6) * t.amp * t.ridge;
        h += noise.fbm(x * 0.08, z * 0.08, 2) * t.rough;
        if (t.terrace) {
          const s = t.terrace;
          const k = h / s;
          const f = k - Math.floor(k);
          // marches adoucies : plateaux larges et rebords marqués
          const e = f < 0.7 ? 0 : (f - 0.7) / 0.3;
          h = (Math.floor(k) + e * e * (3 - 2 * e)) * s;
        }
        if (this.waterLevel !== null && h < this.waterLevel) h = this.waterLevel - (this.waterLevel - h) * 0.25;
        // falaises en bordure de carte
        const d = Math.max(Math.abs(x), Math.abs(z)) / HALF;
        if (d > 0.8) {
          const k = (d - 0.8) / 0.2;
          h += k * k * 55 + noise.fbm(x * 0.05, z * 0.05, 2) * 10 * k;
        }
        this.h[j * (N + 1) + i] = h;
      }
    }
    this.props = [];
    this.spots = [];
    this.rng = makeRng(seed * 13 + 5);
    this.placeProps();
  }

  at(i, j) {
    i = Math.max(0, Math.min(N, i));
    j = Math.max(0, Math.min(N, j));
    return this.h[j * (N + 1) + i];
  }

  // Hauteur exacte sur la surface triangulée (identique au rendu).
  height(x, z) {
    const gx = (x + HALF) / CELL, gz = (z + HALF) / CELL;
    let i = Math.floor(gx), j = Math.floor(gz);
    if (i < 0) i = 0; if (j < 0) j = 0;
    if (i > N - 1) i = N - 1; if (j > N - 1) j = N - 1;
    const fx = Math.min(1, Math.max(0, gx - i)), fz = Math.min(1, Math.max(0, gz - j));
    const h00 = this.at(i, j), h10 = this.at(i + 1, j), h01 = this.at(i, j + 1), h11 = this.at(i + 1, j + 1);
    if (fx > fz) return h00 + (h10 - h00) * fx + (h11 - h10) * fz;
    return h00 + (h11 - h01) * fx + (h01 - h00) * fz;
  }

  normal(x, z) {
    const e = 0.6;
    const hx = this.height(x + e, z) - this.height(x - e, z);
    const hz = this.height(x, z + e) - this.height(x, z - e);
    const n = [-hx, 2 * e, -hz];
    const l = Math.hypot(n[0], n[1], n[2]);
    return [n[0] / l, n[1] / l, n[2] / l];
  }

  slope(x, z) {
    return 1 - this.normal(x, z)[1];
  }

  // Lancer de rayon contre le terrain (marche puis affinage).
  raycast(o, d, max = 300) {
    let prev = 0;
    const step = 1.0;
    for (let t = 0; t <= max; t += step) {
      const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t;
      if (y < this.height(x, z)) {
        let a = prev, b = t;
        for (let k = 0; k < 10; k++) {
          const m = (a + b) / 2;
          const px = o[0] + d[0] * m, py = o[1] + d[1] * m, pz = o[2] + d[2] * m;
          if (py < this.height(px, pz)) b = m; else a = m;
        }
        return b;
      }
      prev = t;
    }
    return Infinity;
  }

  // Test d'emplacement libre (pas trop pentu, loin des obstacles).
  free(x, z, r, maxSlope = 0.12) {
    if (Math.abs(x) > PLAY - 6 || Math.abs(z) > PLAY - 6) return false;
    if (this.slope(x, z) > maxSlope) return false;
    if (this.slope(x + r, z) > maxSlope * 1.5 || this.slope(x - r, z) > maxSlope * 1.5) return false;
    if (this.waterLevel !== null && this.height(x, z) < this.waterLevel + 0.2) return false;
    for (const p of this.props) if (Math.hypot(p.x - x, p.z - z) < p.r + r) return false;
    for (const s of this.spots) if (Math.hypot(s.x - x, s.z - z) < s.r + r) return false;
    return true;
  }

  randomFree(r, maxSlope = 0.12, tries = 400, near = null) {
    const rnd = this.rng;
    for (let k = 0; k < tries; k++) {
      let x, z;
      if (near) {
        const a = rnd() * Math.PI * 2, d = near.min + rnd() * (near.max - near.min);
        x = near.x + Math.cos(a) * d;
        z = near.z + Math.sin(a) * d;
      } else {
        x = (rnd() * 2 - 1) * (PLAY - 8);
        z = (rnd() * 2 - 1) * (PLAY - 8);
      }
      if (this.free(x, z, r, maxSlope)) return { x, z, y: this.height(x, z) };
    }
    return null;
  }

  placeProps() {
    const rnd = this.rng;
    const kinds = this.biome.props;
    // Grands éléments (arches, flèches) puis petits.
    const big = kinds.filter((k) => k === 'arch' || k === 'spire' || k === 'wreck' || k === 'floater');
    for (let n = 0; n < 16 && big.length; n++) {
      const kind = rnd.pick(big);
      const p = this.randomFree(6, 0.25, 60);
      if (!p) continue;
      const size = rnd.range(0.8, 1.5);
      this.props.push(this.makeProp(kind, p, size, rnd));
    }
    const small = kinds.filter((k) => !big.includes(k));
    for (let n = 0; n < 150; n++) {
      const kind = rnd.pick(small);
      const p = this.randomFree(2.2, 0.3, 20);
      if (!p) continue;
      const size = rnd.range(0.7, 1.6);
      this.props.push(this.makeProp(kind, p, size, rnd));
    }
    // Petite végétation décorative sans collision
    this.decor = [];
    for (let n = 0; n < 500; n++) {
      const x = (rnd() * 2 - 1) * (PLAY - 4), z = (rnd() * 2 - 1) * (PLAY - 4);
      if (this.slope(x, z) > 0.2) continue;
      if (this.waterLevel !== null && this.height(x, z) < this.waterLevel + 0.1) continue;
      this.decor.push({ x, z, y: this.height(x, z), yaw: rnd() * 6.28, s: rnd.range(0.6, 1.4), v: rnd() });
    }
  }

  makeProp(kind, p, size, rnd) {
    const R = {
      rock: 1.6, spire: 2.2, deadtree: 0.6, arch: 1.6, mushroom: 1.1, crystal: 1.2,
      reed: 0.4, wreck: 4, pine: 0.9, floater: 3,
    };
    const H = {
      rock: 2.5, spire: 14, deadtree: 6, arch: 14, mushroom: 7, crystal: 5,
      reed: 3, wreck: 4.5, pine: 9, floater: 6,
    };
    const prop = {
      kind, x: p.x, z: p.z, y: p.y, s: size, yaw: rnd() * Math.PI * 2,
      r: R[kind] * size, h: H[kind] * size, seed: Math.floor(rnd() * 1e6),
    };
    if (kind === 'arch') {
      // deux piliers reliés : deux obstacles
      const span = 7 * size;
      prop.legs = [-1, 1].map((sgn) => ({
        x: p.x + Math.cos(prop.yaw) * span * sgn,
        z: p.z + Math.sin(prop.yaw) * span * sgn,
      }));
      prop.r = 0;
    }
    if (kind === 'floater') prop.r = 0; // rochers flottants : pas de collision au sol
    return prop;
  }

  // Liste des cercles de collision (x, z, r, hauteur du sommet).
  colliders() {
    const out = [];
    for (const p of this.props) {
      if (p.legs) for (const l of p.legs) out.push({ x: l.x, z: l.z, r: 1.6 * p.s, top: this.height(l.x, l.z) + p.h });
      else if (p.r > 0.5) out.push({ x: p.x, z: p.z, r: p.r * (p.kind === 'deadtree' || p.kind === 'pine' || p.kind === 'mushroom' ? 0.55 : 0.85), top: p.y + p.h });
    }
    return out;
  }
}
