// Tous les modèles 3D, construits en code à partir de primitives low-poly.
import { Geo } from '../engine/geo.js';
import { hexToRgb as C, mixColor, cross, sub, norm } from '../engine/math.js';
import { makeRng } from '../core/rng.js';
import { N, CELL, HALF, PLAY } from '../core/terrain.js';

const W = [1, 1, 1];
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ---------------------------------------------------------------- modèles communs
export function buildCommon(R) {
  const M = {};
  // Effets
  M.shadow = R.model(new Geo().disc(1, 14, [0, 0, 0]), { transparent: true, alpha: 0.32, order: 1, fog: 0 });
  M.beam = R.model(new Geo().at(0, 0, 0.5).box(1, 1, 1, W), { additive: true, order: 5 });
  M.glowBall = R.model(new Geo().sphere(1, 1, W), { additive: true, order: 6 });
  M.ring = R.model(new Geo().wall(1, 1, 64, [1, 1, 1], [0, 0, 0]), { additive: true, order: 4, alpha: 1 });
  M.discAdd = R.model(new Geo().disc(1, 32, [0.5, 0.5, 0.5], 0, [1, 1, 1]), { additive: true, order: 3 });
  M.flatRing = R.model(new Geo().ring(0.9, 1, 48, W), { additive: true, order: 3 });
  M.cube = R.model(new Geo().box(1, 1, 1, W, -0.5), {});
  M.cubeGlow = R.model(new Geo().box(1, 1, 1, W, -0.5), { additive: true, order: 6 });
  M.orb = R.model(new Geo().sphere(1, 1, W), { unlit: true });
  M.gem = R.model(new Geo().sphere(1, 0, W, 0, Math.random, 1.4), { unlit: true });
  M.rocket = R.model(
    new Geo().at(0, 0, 0, 0, 1, 1, 1, Math.PI / 2).cyl(0.18, 0.18, 0.7, 6, C('#d0d0d0'), -0.35)
      .at(0, 0, 0.35, 0, 1, 1, 1, Math.PI / 2).cone(0.18, 0.35, 6, C('#e04030')),
    {});
  M.grenade = R.model(new Geo().sphere(0.28, 1, C('#3a4a30')).at(0, 0.25, 0).box(0.1, 0.12, 0.1, C('#888888')), {});
  M.drone = R.model(
    new Geo().box(0.5, 0.18, 0.5, C('#c8d0d8'), -0.09).at(0, 0, 0.26).box(0.14, 0.1, 0.1, C('#40e0ff'), -0.05)
      .at(0.38, 0.05, 0).cyl(0.16, 0.16, 0.04, 8, C('#556070')).at(-0.38, 0.05, 0).cyl(0.16, 0.16, 0.04, 8, C('#556070')),
    {});
  M.blade = R.model(new Geo().at(0, 0, 0, 0, 1, 0.15, 1).sphere(0.7, 0, C('#d8f0ff')), { unlit: false });

  buildSurvivors(R, M);
  buildEnemies(R, M);
  buildInteractables(R, M);
  return M;
}

// ---------------------------------------------------------------- survivants
// Squelette commun : bassin/torse (coordonnées pieds au sol, pivot à la hanche), cuisses,
// tibias (genoux), bras (pivot à l'épaule, tendus vers +Z) et une cape optionnelle.
function rig(R, parts, spec) {
  const out = { ...spec };
  for (const [k, g] of Object.entries(parts)) out[k] = g ? R.model(g) : null;
  return out;
}

function buildSurvivors(R, M) {
  // Vigie : silhouette fine, veste orange, visière cyan, deux pistolets
  {
    const jacket = C('#e8902c'), dark = C('#2a2c36'), skin = C('#3a3f4c'), visor = C('#5af0ff'), scarf = C('#d0383a');
    const torso = new Geo()
      .at(0, 0.8, 0).box(0.44, 0.2, 0.28, dark)
      .at(0, 1.0, 0).cyl(0.26, 0.31, 0.5, 6, jacket)
      .at(0, 1.48, 0).cyl(0.18, 0.12, 0.08, 6, scarf)
      .at(0, 1.66, 0.02).sphere(0.2, 1, skin)
      .at(0, 1.69, 0.16).box(0.3, 0.09, 0.14, visor)
      .at(0, 1.12, -0.25).box(0.36, 0.4, 0.18, C('#5a4a3a'))
      .at(0, 0.98, 0).cyl(0.3, 0.3, 0.05, 6, C('#5a4a3a'));
    const thigh = new Geo().box(0.18, 0.44, 0.22, dark, -0.44);
    const shin = new Geo().box(0.15, 0.34, 0.18, dark, -0.34).at(0, -0.43, 0.05).box(0.19, 0.12, 0.32, C('#1a1a20'));
    const arm = new Geo()
      .at(0, 0, 0.18).box(0.12, 0.12, 0.42, jacket, -0.06)
      .at(0, 0, 0.45).box(0.1, 0.12, 0.12, skin, -0.06)
      .at(0, 0.02, 0.58).box(0.09, 0.16, 0.32, C('#30343c'), -0.08)
      .at(0, 0.07, 0.75).box(0.05, 0.05, 0.04, visor, -0.025);
    const cape = new Geo().at(0, 0, 0, 0, 1, 1, 1, 0.12).box(0.14, 0.55, 0.05, scarf, -0.55);
    M.vigie = rig(R, { torso, thigh, shin, armL: arm, armR: arm, cape }, {
      hip: 0.86, hipX: 0.13, thighLen: 0.44, shoulder: [0.3, 1.38, 0.02], capeAt: [0.08, 1.48, -0.16], scale: 1, dual: true,
    });
  }
  // Bastion : massif, armure bleu acier, gros fusil
  {
    const plate = C('#4a88c0'), dark = C('#23262e'), steel = C('#8a96a6'), visor = C('#ffb040');
    const torso = new Geo()
      .at(0, 0.82, 0).box(0.66, 0.26, 0.45, dark)
      .at(0, 1.05, 0).box(0.9, 0.7, 0.6, plate)
      .at(0, 1.38, 0.18).box(0.6, 0.3, 0.3, steel)
      .at(0.55, 1.5, 0).sphere(0.3, 0, plate, 0, Math.random, 0.8)
      .at(-0.55, 1.5, 0).sphere(0.3, 0, plate, 0, Math.random, 0.8)
      .at(0, 1.92, 0.04).box(0.4, 0.36, 0.4, steel, -0.18)
      .at(0, 1.95, 0.24).box(0.3, 0.07, 0.04, visor, -0.035)
      .at(0, 1.22, -0.4).box(0.6, 0.6, 0.28, C('#3a4250'))
      .at(0.18, 1.58, -0.45).cyl(0.07, 0.07, 0.4, 6, C('#606a78'))
      .at(-0.18, 1.58, -0.45).cyl(0.07, 0.07, 0.4, 6, C('#606a78'));
    const thigh = new Geo().box(0.28, 0.44, 0.32, dark, -0.44);
    const shin = new Geo().box(0.26, 0.3, 0.3, dark, -0.3).at(0, -0.46, 0.06).box(0.34, 0.32, 0.44, plate, -0.16);
    const armR = new Geo()
      .at(0, 0, 0.15).box(0.22, 0.22, 0.42, plate, -0.11)
      .at(0, -0.02, 0.55).box(0.2, 0.26, 0.7, C('#3a3e48'), -0.13)
      .at(0, 0.1, 0.62).box(0.12, 0.1, 0.8, steel, -0.05)
      .at(0, 0.1, 1.02).box(0.08, 0.08, 0.04, visor, -0.04);
    const armL = new Geo().at(0, 0, 0.15).box(0.22, 0.22, 0.42, plate, -0.11).at(0, -0.02, 0.42).box(0.22, 0.22, 0.22, dark, -0.11);
    M.bastion = rig(R, { torso, thigh, shin, armL, armR, cape: null }, {
      hip: 0.86, hipX: 0.19, thighLen: 0.44, shoulder: [0.5, 1.5, 0.05], scale: 1.08, heavy: true,
    });
  }
  // Traqueuse : capuche violette, cape, arc lumineux, carquois
  {
    const cloth = C('#7a3aa8'), dark = C('#26202e'), skin = C('#c89a80'), glow = C('#ff9af0'), wood = C('#5a3a2a');
    const torso = new Geo()
      .at(0, 0.82, 0).box(0.38, 0.18, 0.24, dark)
      .at(0, 0.98, 0).cyl(0.22, 0.27, 0.5, 6, cloth)
      .at(0, 1.45, 0).cyl(0.2, 0.16, 0.12, 6, dark)
      .at(0, 1.64, 0.02).sphere(0.17, 1, skin)
      .at(0, 1.71, -0.08).sphere(0.21, 1, cloth, 0, Math.random, 1.15)
      .at(0, 1.66, 0.17).box(0.2, 0.05, 0.06, glow)
      .at(0.15, 1.2, -0.22, 0, 1, 1, 1, 0.35).cyl(0.08, 0.08, 0.6, 6, wood, -0.3);
    for (let i = 0; i < 3; i++) torso.at(0.15 + (i - 1) * 0.04, 1.2, -0.22, 0, 1, 1, 1, 0.35).box(0.02, 0.18, 0.02, glow, 0.3);
    const thigh = new Geo().box(0.15, 0.44, 0.18, dark, -0.44);
    const shin = new Geo().box(0.13, 0.34, 0.15, dark, -0.34).at(0, -0.43, 0.04).box(0.16, 0.12, 0.28, wood);
    const armR = new Geo().at(0, 0, 0.17).box(0.1, 0.1, 0.4, cloth, -0.05).at(0, 0, 0.42).box(0.09, 0.1, 0.1, skin, -0.05);
    const bow = new Geo().at(0, 0, 0.17).box(0.1, 0.1, 0.4, cloth, -0.05).at(0, 0, 0.42).box(0.09, 0.1, 0.1, skin, -0.05);
    for (let i = 0; i < 9; i++) {
      const a0 = -0.95 + (i / 9) * 1.9, a1 = -0.95 + ((i + 1) / 9) * 1.9;
      const y0 = Math.sin(a0) * 0.62, z0 = 0.5 - (1 - Math.cos(a0)) * 0.35;
      const y1 = Math.sin(a1) * 0.62, z1 = 0.5 - (1 - Math.cos(a1)) * 0.35;
      bow.at(0, (y0 + y1) / 2, (z0 + z1) / 2, 0, 1, 1, 1, -Math.atan2(y1 - y0, z1 - z0)).box(0.05, 0.05, Math.hypot(y1 - y0, z1 - z0) + 0.02, i === 4 ? skin : wood, -0.025);
    }
    bow.at(0, 0, 0.5 - (1 - Math.cos(0.95)) * 0.35).box(0.015, 2 * Math.sin(0.95) * 0.62, 0.015, glow, -Math.sin(0.95) * 0.62);
    const cape = new Geo().quad([-0.26, 0, 0], [0.26, 0, 0], [0.32, -1.0, -0.06], [-0.32, -1.0, -0.06], cloth);
    M.traqueuse = rig(R, { torso, thigh, shin, armL: bow, armR, cape }, {
      hip: 0.84, hipX: 0.11, thighLen: 0.44, shoulder: [0.27, 1.36, 0.02], capeAt: [0, 1.48, -0.2], scale: 1, archer: true,
    });
  }
  // Lame : armure sombre à liserés turquoise, sabre lumineux, écharpe
  {
    const armor = C('#2c3440'), trim = C('#5af0c0'), cloth = C('#1a5a54'), steel = C('#a8b8c8');
    const torso = new Geo()
      .at(0, 0.8, 0).box(0.44, 0.22, 0.3, armor)
      .at(0, 0.98, 0).cyl(0.27, 0.32, 0.52, 6, armor)
      .at(0, 1.2, 0.27).box(0.36, 0.04, 0.04, trim)
      .at(0, 0.9, 0.18).box(0.5, 0.24, 0.12, cloth, -0.12)
      .at(0.34, 1.45, 0, 0, 1, 1, 1, 0, -0.35).box(0.24, 0.1, 0.32, armor)
      .at(-0.34, 1.45, 0, 0, 1, 1, 1, 0, 0.35).box(0.24, 0.1, 0.32, armor)
      .at(0, 1.68, 0.02).box(0.3, 0.32, 0.32, armor, -0.16)
      .at(0, 1.7, 0.18).box(0.26, 0.05, 0.03, trim, -0.025)
      .at(0, 1.86, -0.05, 0, 1, 1, 1, -0.5).cone(0.06, 0.4, 4, trim);
    const thigh = new Geo().box(0.18, 0.44, 0.22, armor, -0.44).at(0, -0.15, 0.12).box(0.12, 0.2, 0.02, trim, -0.1);
    const shin = new Geo().box(0.16, 0.34, 0.2, armor, -0.34).at(0, -0.43, 0.05).box(0.2, 0.12, 0.32, C('#151a22'));
    const armR = new Geo()
      .at(0, 0, 0.17).box(0.12, 0.12, 0.42, armor, -0.06)
      .at(0, 0, 0.43).box(0.1, 0.12, 0.12, cloth, -0.06)
      .at(0, 0, 0.5).box(0.22, 0.05, 0.05, steel, -0.025)
      .at(0, 0, 0.55).box(0.04, 0.06, 0.3, C('#3a2a20'), -0.03)
      .at(0, 0.0, 0.7).box(0.03, 0.12, 1.25, steel, -0.06)
      .at(0, 0.065, 0.7).box(0.035, 0.02, 1.25, trim, -0.01);
    const armL = new Geo().at(0, 0, 0.17).box(0.12, 0.12, 0.42, armor, -0.06).at(0, 0, 0.43).box(0.1, 0.12, 0.12, cloth, -0.06);
    const cape = new Geo().at(0, 0, 0).box(0.18, 0.9, 0.04, cloth, -0.9).at(0, -0.88, 0).box(0.18, 0.04, 0.05, trim);
    M.lame = rig(R, { torso, thigh, shin, armL, armR, cape }, {
      hip: 0.86, hipX: 0.13, thighLen: 0.44, shoulder: [0.3, 1.38, 0.02], capeAt: [-0.1, 1.5, -0.17], scale: 1, sword: true,
    });
  }
  // Projectiles et effets propres aux survivants
  M.arrow = R.model(new Geo().at(0, 0, 0).box(0.05, 0.05, 1.0, C('#5a3a2a'), -0.025).at(0, 0, 0.5).cone(0.07, 0.25, 4, C('#ff9af0')), {});
  M.glaive = R.model(new Geo().ring(0.25, 0.65, 10, C('#e0c0ff')).at(0, 0, 0).disc(0.25, 8, C('#7a3aa8')), { unlit: true });
  M.javelot = R.model(new Geo().box(0.07, 0.07, 2.2, C('#6a4a30'), -0.035).at(0, 0, 1.1).cone(0.1, 0.45, 4, C('#e0e0f0')), {});
  const arc = new Geo();
  for (let i = 0; i < 16; i++) {
    const a0 = -1.25 + (i / 16) * 2.5, a1 = -1.25 + ((i + 1) / 16) * 2.5;
    const f = (a) => 1 - Math.abs(a) / 1.25;
    const p = (r, a) => [Math.sin(a) * r, 0, Math.cos(a) * r];
    arc.quad(p(0.7, a0), p(0.7, a1), p(1, a1), p(1, a0), (q) => { const a = Math.atan2(q[0], q[2]); const k = f(a); return [k, k, k]; });
  }
  M.arc = R.model(arc, { additive: true, order: 7 });
}

// ---------------------------------------------------------------- ennemis
function buildEnemies(R, M) {
  const rnd = makeRng(4242);
  // Rôdeur : quadrupède à crête de cristal
  {
    const hide = C('#5a4a6a'), belly = C('#8a7a90'), crystal = C('#7af0ff'), eye = C('#ffe060');
    const body = new Geo()
      .at(0, 0.95, -0.05).box(0.85, 0.55, 1.3, hide, -0.27)
      .at(0, 0.82, -0.05).box(0.7, 0.2, 1.1, belly, -0.1);
    for (let i = 0; i < 5; i++) body.at(0, 1.2, -0.5 + i * 0.25, 0, 1, 1, 1, -0.4).cone(0.12, 0.45 - Math.abs(i - 2) * 0.06, 4, crystal);
    body.at(0, 0.95, -0.75, 0, 1, 1, 1, -1.9).cone(0.14, 0.8, 4, hide);
    const head = new Geo()
      .box(0.55, 0.4, 0.6, hide, -0.2)
      .at(0, -0.16, 0.2).box(0.45, 0.14, 0.45, belly, -0.07)
      .at(0.17, 0.06, 0.3).box(0.08, 0.08, 0.04, eye, -0.04)
      .at(-0.17, 0.06, 0.3).box(0.08, 0.08, 0.04, eye, -0.04)
      .at(0.18, 0.2, -0.15, 0, 1, 1, 1, -0.7).cone(0.07, 0.35, 4, crystal)
      .at(-0.18, 0.2, -0.15, 0, 1, 1, 1, -0.7).cone(0.07, 0.35, 4, crystal);
    const leg = new Geo().box(0.16, 0.75, 0.2, shade(hide, 0.8), -0.75).at(0, -0.72, 0.06).box(0.2, 0.08, 0.28, shade(hide, 0.6), -0.04);
    M.rodeur = { body: R.model(body), head: R.model(head), leg: R.model(leg) };
  }
  // Cracheur : bipède trapu, poche lumineuse sur le dos
  {
    const skin = C('#4a6a3a'), belly = C('#9ab070'), sac = C('#a0ff60');
    const body = new Geo()
      .at(0, 1.55, 0).sphere(0.85, 1, skin, 0.08, rnd, 1.1)
      .at(0, 1.4, 0.3).sphere(0.6, 1, belly, 0.05, rnd)
      .at(0, 2.35, 0.45, 0, 1, 1, 1, -1.3).cone(0.38, 0.7, 6, shade(skin, 0.8));
    const sacG = new Geo().at(0, 2.0, -0.55).sphere(0.55, 1, sac, 0.1, rnd);
    const leg = new Geo().box(0.3, 0.85, 0.34, shade(skin, 0.75), -0.85).at(0, -0.82, 0.1).box(0.36, 0.1, 0.5, shade(skin, 0.5), -0.05);
    M.cracheur = { body: R.model(body), sac: R.model(sacG, { unlit: true }), leg: R.model(leg) };
  }
  // Méduse : cloche flottante et tentacules
  {
    const bell = C('#c070e0'), core = C('#ffb0ff');
    const top = new Geo().sphere(0.95, 1, bell, 0.06, rnd, 0.7).at(0, -0.15, 0).ring(0.5, 1.05, 12, shade(bell, 0.7));
    const coreG = new Geo().at(0, -0.1, 0).sphere(0.45, 1, core);
    const tent = new Geo().at(0, 0, 0, 0, 1, 1, 1, Math.PI).cone(0.1, 1.6, 4, shade(bell, 0.85));
    M.meduse = { bell: R.model(top), core: R.model(coreG, { unlit: true }), tent: R.model(tent) };
  }
  // Brute : golem de pierre
  {
    const stone = C('#6a625a'), dark = C('#3e3832'), glow = C('#ff8a30');
    const body = new Geo()
      .at(0, 2.9, 0).sphere(1.25, 1, stone, 0.12, rnd, 0.95)
      .at(0, 2.2, 0.2).box(1.6, 0.9, 1.1, dark, -0.45)
      .at(0, 3.0, 0.95).box(0.6, 0.5, 0.2, glow, -0.25)
      .at(0, 4.05, 0.35).sphere(0.45, 0, stone, 0.1, rnd)
      .at(0.2, 4.1, 0.75).box(0.12, 0.1, 0.05, glow, -0.05)
      .at(-0.2, 4.1, 0.75).box(0.12, 0.1, 0.05, glow, -0.05);
    const arm = new Geo().at(0, -0.1, 0).sphere(0.5, 0, stone, 0.1, rnd).box(0.5, 1.6, 0.55, dark, -1.6).at(0, -1.85, 0.1).sphere(0.55, 0, stone, 0.15, rnd);
    const leg = new Geo().box(0.6, 1.5, 0.7, dark, -1.5).at(0, -1.5, 0.15).box(0.75, 0.3, 0.95, stone, -0.05);
    M.brute = { body: R.model(body), arm: R.model(arm), leg: R.model(leg) };
  }
  // Colosse de Basalte (boss)
  {
    const basalt = C('#55525e'), dark = C('#36343e'), lava = C('#ff6a20');
    const body = new Geo();
    for (let i = 0; i < 6; i++) body.at((rnd() - 0.5) * 2, 4.8 + rnd() * 2.5, (rnd() - 0.5) * 1.6).sphere(1.4 + rnd() * 0.6, 0, basalt, 0.15, rnd);
    body.at(0, 4.6, 0).box(3.6, 2.6, 2.4, dark, -1.3);
    body.at(0, 5.2, 1.22).box(1.6, 1.4, 0.2, lava, -0.7);
    body.at(0, 8.6, 0.6).sphere(1.1, 0, basalt, 0.12, rnd, 0.9);
    const eye = new Geo().at(0, 8.7, 1.55).box(1.2, 0.25, 0.25, lava, -0.12);
    const arm = new Geo().sphere(1.2, 0, basalt, 0.15, rnd).box(1.2, 3.8, 1.3, dark, -3.8).at(0, -4.2, 0.2).sphere(1.4, 0, basalt, 0.2, rnd);
    const leg = new Geo().box(1.4, 3.5, 1.5, dark, -3.5).at(0, -3.4, 0.3).box(1.7, 0.5, 2.1, basalt, -0.1);
    M.colosse = { body: R.model(body), eye: R.model(eye, { unlit: true }), arm: R.model(arm), leg: R.model(leg) };
  }
  // Mère-Essaim (boss)
  {
    const shell = C('#4a2a7a'), cry = C('#ff7af0'), light = C('#ffd0ff');
    const body = new Geo().sphere(2.0, 1, shell, 0.15, rnd, 1.2).at(0, -2.0, 0).cone(1.4, -2.5, 6, shade(shell, 0.8));
    const core = new Geo().at(0, 0.2, 1.45).sphere(0.8, 1, light, 0.05, rnd);
    const shard = new Geo().at(0, 0, 0, 0, 1, 1, 1, 0, 0).sphere(0.45, 0, cry, 0.1, rnd, 2.4);
    const wing = new Geo().quad([0, 0, 0], [3.8, 1.2, -0.4], [4.4, -0.6, -0.8], [0, -1, 0], shade(cry, 0.6));
    M.mere = { body: R.model(body), core: R.model(core, { unlit: true }), shard: R.model(shard, { unlit: true }), wing: R.model(wing) };
  }
}

// ---------------------------------------------------------------- objets interactifs
function buildInteractables(R, M) {
  const metal = C('#5a6070'), dark = C('#2e3240'), gold = C('#e0b040'), glow = C('#ffd070');
  M.petit = {
    base: R.model(new Geo().box(1.3, 0.62, 0.85, metal).at(0, 0.3, 0.43).box(1.32, 0.08, 0.02, glow).at(0, 0, 0).box(1.4, 0.1, 0.95, dark)),
    lid: R.model(new Geo().at(0, 0, -0.42).box(1.32, 0.22, 0.87, shade(metal, 1.15)).at(0, 0.05, 0.02).box(0.25, 0.2, 0.06, glow)),
  };
  M.grand = {
    base: R.model(new Geo().box(2.1, 0.9, 1.3, C('#6a5030')).at(0, 0.45, 0.66).box(2.12, 0.1, 0.02, glow)
      .at(-0.9, 0, 0).box(0.2, 0.95, 1.34, gold).at(0.9, 0, 0).box(0.2, 0.95, 1.34, gold)),
    lid: R.model(new Geo().at(0, 0, -0.65).box(2.12, 0.35, 1.32, C('#7a5c38')).at(0, 0.08, 0.02).box(0.4, 0.3, 0.08, gold)),
  };
  const stone = C('#8a8478');
  M.autel = {
    base: R.model(new Geo().cyl(1.2, 1.0, 0.3, 8, shade(stone, 0.8)).cyl(0.7, 0.5, 1.2, 6, stone, 0.3).cyl(0.9, 0.9, 0.12, 8, shade(stone, 0.9), 1.5)
      .at(0.75, 0, 0.75).cyl(0.12, 0.1, 2.4, 5, shade(stone, 0.7)).at(-0.75, 0, -0.75).cyl(0.12, 0.1, 2.4, 5, shade(stone, 0.7))),
    gem: R.model(new Geo().sphere(0.35, 0, C('#80c0ff'), 0, Math.random, 1.6), { unlit: true }),
  };
  M.baril = R.model(new Geo().cyl(0.45, 0.45, 1.1, 8, C('#8a5a3a')).cyl(0.47, 0.47, 0.08, 8, dark, 0.2).cyl(0.47, 0.47, 0.08, 8, dark, 0.85));
  // Balise : socle, trois pylônes, obélisque central
  {
    const base = new Geo().cyl(5, 5.4, 0.6, 12, C('#4a4e5a')).cyl(4.2, 4.2, 0.1, 12, C('#30343e'), 0.6);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      base.at(Math.cos(a) * 3.6, 0, Math.sin(a) * 3.6, -a, 1, 1, 1, 0, 0.25).box(0.5, 4.5, 0.7, C('#5a5e6a'));
    }
    base.at(0, 0, 0).cyl(0.9, 0.6, 1.6, 6, C('#3a3e4a'), 0.6);
    M.balise = {
      base: R.model(base),
      core: R.model(new Geo().sphere(0.8, 1, W, 0, Math.random, 1.5), { unlit: true }),
      shard: R.model(new Geo().sphere(0.3, 0, W, 0, Math.random, 2.5), { unlit: true }),
    };
  }
}

// ---------------------------------------------------------------- étape (terrain, eau, décor)
export function buildStage(R, terrain, biome) {
  const S = { models: [] };
  const add = (geo, opts) => {
    const m = R.model(geo, opts);
    S.models.push(m);
    return m;
  };
  const T = terrain;
  const rnd = makeRng(terrain.seed + 9);
  const g0 = C(biome.ground[0]), g1 = C(biome.ground[1]), g2 = C(biome.ground[2]);
  const cliff = C(biome.cliff), grass = C(biome.grass);
  // bornes de hauteur dans la zone jouable
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j <= N; j += 2) for (let i = 0; i <= N; i += 2) {
    const x = -HALF + i * CELL, z = -HALF + j * CELL;
    if (Math.abs(x) > PLAY || Math.abs(z) > PLAY) continue;
    const h = T.at(i, j);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  const geo = new Geo();
  const tri = (a, b, c) => {
    const n = norm(cross(sub(b, a), sub(c, a)));
    const ny = Math.abs(n[1]);
    const h = (a[1] + b[1] + c[1]) / 3;
    const k = Math.max(0, Math.min(1, (h - lo) / (hi - lo || 1)));
    let col = k < 0.5 ? mixColor(g0, g1, k * 2) : mixColor(g1, g2, (k - 0.5) * 2);
    if (ny > 0.9 && rnd() < 0.35) col = mixColor(col, grass, 0.35);
    const steep = Math.max(0, Math.min(1, (0.82 - ny) / 0.2));
    col = mixColor(col, cliff, steep);
    if (T.waterLevel !== null && h < T.waterLevel + 0.4) col = mixColor(col, shade(g0, 0.6), 0.6);
    const v = 0.93 + rnd() * 0.14;
    col = shade(col, v);
    geo.tri(a, b, c, col);
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x0 = -HALF + i * CELL, z0 = -HALF + j * CELL, x1 = x0 + CELL, z1 = z0 + CELL;
      const p00 = [x0, T.at(i, j), z0], p10 = [x1, T.at(i + 1, j), z0];
      const p01 = [x0, T.at(i, j + 1), z1], p11 = [x1, T.at(i + 1, j + 1), z1];
      tri(p00, p11, p10);
      tri(p00, p01, p11);
    }
  }
  S.terrain = add(geo, {});
  // Sol lointain pour combler l'horizon
  S.far = add(new Geo().at(0, -30, 0).disc(900, 24, shade(cliff, 0.7)), { fog: 1 });
  if (T.waterLevel !== null) {
    S.water = add(new Geo().at(0, T.waterLevel, 0).disc(HALF * 1.2, 32, C('#1a6a70')), { transparent: true, alpha: 0.72, order: 2 });
  }

  // Obstacles : chaque type a 3 variantes
  S.props = {};
  const accent = C(biome.grass);
  const kinds = new Set(T.props.map((p) => p.kind));
  for (const kind of kinds) {
    S.props[kind] = [0, 1, 2].map((v) => add(propGeo(kind, v, biome, makeRng(terrain.seed * 3 + v * 101 + kind.length)), propOpts(kind)));
  }
  // Végétation décorative
  const tuft = new Geo();
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    tuft.at(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15, a, 1, 1, 1, 0.3 * Math.cos(a), 0.3 * Math.sin(a)).cone(0.07, 0.6, 3, shade(accent, 0.9 + k * 0.05));
  }
  S.tuft = add(tuft, {});
  const pebble = new Geo().sphere(0.25, 0, shade(cliff, 1.2), 0.3, rnd, 0.6);
  S.pebble = add(pebble, {});
  return S;
}

function propOpts(kind) {
  return {};
}

function propGeo(kind, variant, biome, rnd) {
  const g = new Geo();
  const cliff = C(biome.cliff), ground = C(biome.ground[1]), accent = C(biome.grass);
  const rock = mixColor(cliff, ground, 0.35);
  switch (kind) {
    case 'rock': {
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const s = 1.6 - i * 0.45;
        g.at((rnd() - 0.5) * 1.6 * i, -0.2, (rnd() - 0.5) * 1.6 * i, rnd() * 6).sphere(s, 1, shade(rock, 0.85 + rnd() * 0.3), 0.3, rnd, 0.75);
      }
      break;
    }
    case 'spire': {
      let y = -0.5, r = 2.2;
      for (let i = 0; i < 5; i++) {
        const h = 2.2 + rnd() * 1.8;
        g.at((rnd() - 0.5) * 0.5, y, (rnd() - 0.5) * 0.5, rnd() * 6).cyl(r, r * 0.78, h, 6, shade(rock, 0.8 + i * 0.07));
        y += h;
        r *= 0.78;
      }
      g.at(0, y, 0).cone(r, 2, 6, shade(rock, 1.1));
      break;
    }
    case 'deadtree': {
      const bark = C('#4a3a30');
      g.cyl(0.35, 0.22, 4.5, 6, bark, -0.3);
      for (let i = 0; i < 4; i++) {
        const a = rnd() * 6.28;
        g.at(0, 2.2 + i * 0.7, 0, a, 1, 1, 1, 0.9 + rnd() * 0.4).cyl(0.12, 0.04, 1.8 + rnd(), 4, bark);
      }
      break;
    }
    case 'arch': {
      const span = 7;
      const col = shade(rock, 0.9);
      for (const s of [-1, 1]) g.at(span * s, -1, 0, rnd()).cyl(1.8, 1.4, 13, 7, col);
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const x = -span + t * span * 2;
        const y = 11 + Math.sin(t * Math.PI) * 3.2;
        g.at(x, y, 0, rnd() * 6).sphere(1.9, 0, shade(rock, 0.85 + rnd() * 0.25), 0.25, rnd);
      }
      break;
    }
    case 'mushroom': {
      const stem = C('#d8d0c0'), cap = biome.id === 'zenith' ? C('#e070d0') : C('#40c0b0');
      const h = 4 + rnd() * 3;
      g.at(0, -0.3, 0, 0, 1, 1, 1, (rnd() - 0.5) * 0.2).cyl(0.55, 0.38, h, 7, stem);
      g.at(0, h - 0.6, 0).sphere(2.4, 1, cap, 0.08, rnd, 0.45);
      for (let i = 0; i < 6; i++) {
        const a = rnd() * 6.28, r = rnd() * 1.6;
        g.at(Math.cos(a) * r, h + 0.1, Math.sin(a) * r).sphere(0.22, 0, C('#fff0a0'));
      }
      break;
    }
    case 'crystal': {
      const col = biome.id === 'toundra' ? C('#6aa8d8') : biome.id === 'zenith' ? C('#ffa0f0') : C('#70ffd0');
      const n = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.28;
        g.at(Math.cos(a) * 0.5 * i * 0.4, 0, Math.sin(a) * 0.5 * i * 0.4, a, 1, 1, 1, (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8)
          .cyl(0.45, 0.02, 2 + rnd() * 3.5, 5, shade(col, 0.75 + rnd() * 0.4));
      }
      break;
    }
    case 'reed': {
      for (let i = 0; i < 7; i++) {
        g.at((rnd() - 0.5) * 1.2, -0.2, (rnd() - 0.5) * 1.2, 0, 1, 1, 1, (rnd() - 0.5) * 0.3).cone(0.08, 2 + rnd() * 2, 3, shade(accent, 0.7 + rnd() * 0.4));
      }
      break;
    }
    case 'wreck': {
      const rust = C('#7a4a30'), steel = C('#5a5a60');
      g.at(0, -0.5, 0, 0.2, 1, 1, 1, 0.15, 0.1).box(7, 3, 3.4, rust);
      g.at(2.5, 1.5, 0, 0.4, 1, 1, 1, 0.4).box(2.5, 2.5, 2.8, steel);
      g.at(-2.8, 0.5, 1.2, 1, 1, 1, 1, 0, 0.8).cyl(0.4, 0.4, 5, 6, steel);
      g.at(-1, 2.2, -1, 0, 1, 1, 1, 1.2).box(0.4, 4, 0.4, rust);
      break;
    }
    case 'pine': {
      const trunk = C('#4a3a34'), leaves = biome.id === 'toundra' ? C('#3a6a6a') : C('#3a6a3a'), snow = C('#eef4ff');
      g.cyl(0.35, 0.25, 2.5, 6, trunk, -0.3);
      let y = 1.5, r = 2.4;
      for (let i = 0; i < 4; i++) {
        g.at(0, y, 0, rnd()).cone(r, 2.6, 7, i % 2 ? leaves : mixColor(leaves, snow, 0.55));
        y += 1.6;
        r *= 0.74;
      }
      break;
    }
    case 'floater': {
      const col = shade(rock, 1.05);
      g.at(0, 8 + rnd() * 4, 0, rnd()).sphere(3, 1, col, 0.25, rnd, 0.6);
      g.at(0, 6.5 + rnd() * 3, 0).cone(2.2, -4, 6, shade(col, 0.8));
      for (let i = 0; i < 4; i++) {
        const a = rnd() * 6.28;
        g.at(Math.cos(a) * 4.5, 4 + rnd() * 9, Math.sin(a) * 4.5).sphere(0.6 + rnd() * 0.6, 0, col, 0.2, rnd);
      }
      g.at(0, 0, 0).sphere(1.2, 0, shade(col, 0.8), 0.3, rnd, 0.5);
      break;
    }
  }
  return g;
}
