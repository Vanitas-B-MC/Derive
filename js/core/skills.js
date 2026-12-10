// Catalogue des compétences. Chaque survivant choisit une compétence par emplacement (loadout).
// Les compétences de mouvement s'appuient sur le système de « motion » de game.js :
// la vitesse est conservée à la sortie (élan), elles marchent au sol comme en l'air.
import { norm, scale, add, sub, dist, dot } from '../engine/math.js';

// ------------------------------------------------------------------ outils communs
const fwdOf = (p) => [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
const rightOf = (p) => [-Math.cos(p.yaw), 0, Math.sin(p.yaw)];

function act(p, name, dur, extra = {}) {
  p.act = { name, t: 0, dur, ...extra };
}

function spread(dir, amount, rnd) {
  return norm([dir[0] + (rnd() * 2 - 1) * amount, dir[1] + (rnd() * 2 - 1) * amount, dir[2] + (rnd() * 2 - 1) * amount]);
}

// Direction de déplacement voulue (horizontale), ou l'avant si aucune touche.
export function moveDir(g, input) {
  const p = g.player;
  const f = fwdOf(p), r = rightOf(p);
  const mv = input.move || [0, 0];
  const d = add(scale(f, mv[1]), scale(r, mv[0]));
  const l = Math.hypot(d[0], d[2]);
  return l > 0.1 ? [d[0] / l, 0, d[2] / l] : f;
}

// Direction de la caméra, avec une inclinaison verticale bornée.
function aimFlat(g, minY = -0.6, maxY = 0.75) {
  const d = g.cam.dir;
  return norm([d[0], Math.max(minY, Math.min(maxY, d[1])), d[2]]);
}

// Ennemi le plus proche du viseur (pour les flèches à tête chercheuse).
function crosshairTarget(g, cosMin = 0.94, range = 75) {
  const c = g.cam;
  let best = null, bc = cosMin;
  for (const e of g.enemies) {
    if (!e.alive) continue;
    const ec = g.enemyCenter(e);
    const v = sub(ec, c.pos);
    const d = Math.hypot(v[0], v[1], v[2]);
    if (d > range + c.dist) continue;
    const cs = dot(v, c.dir) / d;
    if (cs < bc) continue;
    if (g.terrain.raycast(c.pos, [v[0] / d, v[1] / d, v[2] / d], d) < d - 1.5) continue;
    bc = cs;
    best = e;
  }
  return best;
}

// Coup de mêlée en arc devant le joueur. Renvoie le nombre d'ennemis touchés.
function melee(g, range, cosMin, coeff, o = {}) {
  const p = g.player;
  const from = [p.pos[0], p.pos[1] + 1.1, p.pos[2]];
  const aim = o.dir || norm([g.cam.dir[0], 0, g.cam.dir[2]]);
  let n = 0;
  for (const e of g.enemies) {
    if (!e.alive) continue;
    const c = g.enemyCenter(e);
    const d = sub(c, from);
    const dh = Math.hypot(d[0], d[2]);
    if (dh > range + e.def.hitR || Math.abs(d[1]) > (o.height ?? 3) + e.def.hitR) continue;
    const cs = (d[0] * aim[0] + d[2] * aim[2]) / (dh || 1);
    if (cs < cosMin && dh > e.def.hitR + 0.8) continue;
    g.damageEnemy(e, coeff, {
      proc: o.proc ?? 1, kind: o.kind || 'slash', stun: o.stun,
      kb: o.kb ? [aim[0] * o.kb, o.lift || 0, aim[2] * o.kb] : null,
    });
    n++;
  }
  g.emit('slash', { pos: from, dir: aim, range, kind: o.kind || 'slash', side: o.side || 0, hits: n });
  return n;
}

// ------------------------------------------------------------------ catalogue
export const SKILLS = {
  // ================================================================ VIGIE
  double: {
    slot: 'primary', name: 'Doublé', glyph: '⁑', interval: 0.24,
    desc: 'Tire en rafale avec deux pistolets : 100 % de dégâts par balle.',
    fire(g) {
      const p = g.player;
      p.hand = 1 - p.hand;
      const from = g.muzzle(p.hand ? 0.55 : -0.35);
      const dir = spread(g.aimDirFrom(from), 0.006, g.rnd);
      g.firePlayerProjectile(from, dir, { kind: 'bullet', speed: 210, range: 140, coeff: 1, proc: 1, radius: 0.2 });
      g.emit('shot', { from, dir, kind: 'pistol' });
      act(p, 'shoot', 0.15, { side: p.hand });
    },
  },
  carabine: {
    slot: 'primary', name: 'Carabine', glyph: '⌁', interval: 0.62,
    desc: 'Un tir précis et lourd, instantané : 320 % de dégâts.',
    fire(g) {
      const from = g.muzzle(0.55);
      const dir = g.aimDirFrom(from);
      g.hitscan(from, dir, 180, { coeff: 3.2, proc: 1, kind: 'carabine', fat: 0.25, kb: 3 });
      g.emit('shot', { from, dir, kind: 'carabine' });
      act(g.player, 'shoot', 0.3, { side: 1, heavy: true });
    },
  },
  perforant: {
    slot: 'secondary', name: 'Trait perforant', glyph: '➶', cd: 3,
    desc: 'Un tir qui transperce tous les ennemis alignés : 350 % de dégâts.',
    use(g) {
      const from = g.muzzle(0.55);
      const dir = g.aimDirFrom(from);
      g.hitscan(from, dir, 160, { coeff: 3.5, proc: 1, pierce: true, kind: 'pierce', fat: 0.35, kb: 4 });
      g.emit('shot', { from, dir, kind: 'pierce' });
      act(g.player, 'shoot', 0.35, { side: 1, heavy: true });
      return true;
    },
  },
  eclat: {
    slot: 'secondary', name: 'Décharge éclatée', glyph: '⁂', cd: 3,
    desc: 'Deux décharges à courte portée : 2 × 5 plombs de 70 %. Repousse les ennemis.',
    use(g) {
      const blast = () => {
        const from = g.muzzle(0.55);
        const base = g.aimDirFrom(from);
        for (let i = 0; i < 5; i++) g.firePlayerProjectile(from, spread(base, 0.07, g.rnd), { kind: 'pellet', speed: 150, range: 30, coeff: 0.7, proc: 0.5, radius: 0.25, kb: 5 });
        g.emit('shot', { from, dir: base, kind: 'shotgun' });
        act(g.player, 'shoot', 0.2, { side: 1, heavy: true });
      };
      blast();
      g.later(0.16, blast);
      return true;
    },
  },
  plongeon: {
    slot: 'utility', name: 'Plongeon tactique', glyph: '↻', cd: 4,
    desc: 'Roule dans la direction de ta course (ou plonge si tu es en l\'air). Intouchable pendant la roulade, l\'élan est conservé.',
    use(g, input) {
      const p = g.player;
      const dir = moveDir(g, input);
      if (p.grounded) {
        g.startMotion({ kind: 'roll', dir, dur: 0.38, speed: 22, speedEnd: 14, exit: 11, invuln: 0.36 });
      } else {
        p.vel[1] = Math.max(p.vel[1], 2.5);
        g.startMotion({ kind: 'dive', dir, dur: 0.32, speed: 21, speedEnd: 16, exit: 13, invuln: 0.3, gravity: 0.6 });
      }
      g.emit('dash', { pos: [...p.pos], dir });
      return true;
    },
  },
  glissade: {
    slot: 'utility', name: 'Glissade tactique', glyph: '⤳', cd: 4,
    desc: 'Glisse au sol en gardant ton arme prête : tu peux tirer pendant la glissade. En l\'air, donne un bond vers l\'avant.',
    use(g, input) {
      const p = g.player;
      const dir = moveDir(g, input);
      if (p.grounded) {
        g.startMotion({ kind: 'slide', dir, dur: 0.9, speed: 19, speedEnd: 10, exit: 10, follow: 2.5, allowFire: true, jumpCancel: true });
      } else {
        p.vel[1] = Math.max(p.vel[1], 9);
        p.vel[0] = dir[0] * Math.max(13, Math.hypot(p.vel[0], p.vel[2]));
        p.vel[2] = dir[2] * Math.max(13, Math.hypot(p.vel[0], p.vel[2]));
        act(p, 'hop', 0.4);
        p.sprintLock = 0.8;
      }
      g.emit('dash', { pos: [...p.pos], dir, slide: p.grounded });
      return true;
    },
  },
  grenade: {
    slot: 'special', name: 'Grenade à fragmentation', glyph: '✺', cd: 8,
    desc: 'Lance une grenade qui explose dans un rayon de 9 m : 700 % de dégâts.',
    use(g) {
      const from = g.muzzle(0.3);
      const dir = g.aimDirFrom(from);
      g.projs.push({ team: 'p', kind: 'grenade', pos: from, vel: add(scale(dir, 34), [0, 5, 0]), radius: 0.35, life: 3.5, grav: 26, coeff: 7, proc: 1, explode: 9, depth: 0 });
      g.emit('throw', { from });
      act(g.player, 'throw', 0.4);
      return true;
    },
  },
  suppression: {
    slot: 'special', name: 'Tir de suppression', glyph: '⁙', cd: 9,
    desc: 'Vide tes chargeurs : 6 tirs de 150 % qui étourdissent. Plus rapide avec la vitesse d\'attaque.',
    use(g) {
      const p = g.player;
      const step = 0.13 / g.attackSpeed;
      p.busyT = step * 6 + 0.05;
      for (let i = 0; i < 6; i++) {
        g.later(i * step, () => {
          p.hand = 1 - p.hand;
          const from = g.muzzle(p.hand ? 0.55 : -0.35);
          const dir = g.aimDirFrom(from);
          g.hitscan(from, dir, 150, { coeff: 1.5, proc: 1, kind: 'supp', fat: 0.2, stun: 0.6 });
          g.emit('shot', { from, dir, kind: 'pistol' });
          act(p, 'shoot', 0.12, { side: p.hand });
        });
      }
      return true;
    },
  },

  // ================================================================ BASTION
  chevrotine: {
    slot: 'primary', name: 'Chevrotine', glyph: '⁂', interval: 0.78,
    desc: 'Tire 6 plombs en éventail : 55 % de dégâts chacun.',
    fire(g) {
      const from = g.muzzle(0.45);
      const base = g.aimDirFrom(from);
      for (let i = 0; i < 6; i++) g.firePlayerProjectile(from, spread(base, 0.065, g.rnd), { kind: 'pellet', speed: 170, range: 55, coeff: 0.55, proc: 0.5, radius: 0.22, kb: 2 });
      g.emit('shot', { from, dir: base, kind: 'shotgun' });
      act(g.player, 'shoot', 0.35, { side: 1, heavy: true });
    },
  },
  clous: {
    slot: 'primary', name: 'Riveteuse', glyph: '⋮', interval: 0.085,
    desc: 'Mitraille des rivets à haute cadence : 45 % de dégâts chacun, dispersion croissante.',
    fire(g) {
      const p = g.player;
      p.heat = Math.min(1, (p.heat || 0) + 0.08);
      const from = g.muzzle(0.45);
      const dir = spread(g.aimDirFrom(from), 0.01 + p.heat * 0.035, g.rnd);
      g.firePlayerProjectile(from, dir, { kind: 'rivet', speed: 160, range: 80, coeff: 0.45, proc: 0.6, radius: 0.2 });
      g.emit('shot', { from, dir, kind: 'nail' });
      act(p, 'shoot', 0.1, { side: 1 });
    },
  },
  onde: {
    slot: 'secondary', name: 'Onde de choc', glyph: '◗', cd: 4,
    desc: 'Repousse tout ce qui se trouve devant toi : 450 % de dégâts et étourdissement.',
    use(g) {
      const p = g.player;
      const from = [p.pos[0], p.pos[1] + 1.2, p.pos[2]];
      const aim = g.aimDirFrom(from);
      const fwd = norm([aim[0], 0, aim[2]]);
      for (const e of g.enemies) {
        if (!e.alive) continue;
        const c = g.enemyCenter(e);
        const d = sub(c, from);
        const dh = Math.hypot(d[0], d[2]);
        if (dh > 12 + e.def.hitR || Math.abs(d[1]) > 7) continue;
        const cs = (d[0] * fwd[0] + d[2] * fwd[2]) / (dh || 1);
        if (cs < 0.72 && dh > e.def.hitR + 1) continue;
        g.damageEnemy(e, 4.5, { proc: 1, kb: [fwd[0] * 24, 6, fwd[2] * 24], stun: 0.8, kind: 'smash' });
      }
      g.emit('cone', { pos: from, dir: fwd });
      act(p, 'push', 0.4);
      return true;
    },
  },
  harpon: {
    slot: 'secondary', name: 'Harpon d\'acier', glyph: '⥼', cd: 5,
    desc: 'Harponne le premier ennemi visé et le tire vers toi : 300 % de dégâts, étourdit 1 s.',
    use(g) {
      const p = g.player;
      const from = g.muzzle(0.45);
      const dir = g.aimDirFrom(from);
      const hits = g.hitscan(from, dir, 45, { coeff: 3, proc: 1, kind: 'hook', fat: 0.5, stun: 1.2, noBeam: true });
      const end = hits.length ? g.enemyCenter(hits[0].e) : add(from, scale(dir, 45));
      g.emit('hook', { from, to: end, hit: hits.length > 0 });
      if (hits.length) {
        const e = hits[0].e;
        if (!e.def.boss && e.def.id !== 'brute') {
          const v = sub(p.pos, e.pos);
          const d = Math.hypot(v[0], v[2]);
          e.kb[0] += (v[0] / d) * Math.min(40, d * 3);
          e.kb[2] += (v[2] / d) * Math.min(40, d * 3);
          if (!e.def.flying) { e.vy = 7; e.air = true; }
        }
      }
      act(p, 'shoot', 0.35, { side: 1, heavy: true });
      return true;
    },
  },
  charge: {
    slot: 'utility', name: 'Charge blindée', glyph: '➤', cd: 6,
    desc: 'Fonce droit devant en suivant ta caméra pendant 1,4 s. Renverse les ennemis (250 %) et s\'arrête net sur les gros (500 %). +100 d\'armure.',
    use(g) {
      const p = g.player;
      g.startMotion({ kind: 'charge', dir: fwdOf(p), dur: 1.4, speed: 21, speedEnd: 21, exit: 10, steer: 2.6, armor: 100, hit: { r: 1.9, coeff: 2.5, kb: 18, lift: 7, stun: 0.8 }, stopOnBig: 5 });
      g.emit('dash', { pos: [...p.pos], dir: fwdOf(p), charge: true });
      return true;
    },
  },
  grappin: {
    slot: 'utility', name: 'Grappin', glyph: '⥅', cd: 5,
    desc: 'Lance un grappin jusqu\'à 60 m et te tire vers le point visé. Relâche (saut ou Maj) pour être projeté. Sur un petit ennemi, c\'est lui qui vient à toi.',
    use(g) {
      const p = g.player;
      const from = [p.pos[0], p.pos[1] + 1.6, p.pos[2]];
      const a = g.aim;
      const d = dist(from, a.point);
      if (d > 60 || a.dist > 150) {
        g.emit('hook', { from, to: add(from, scale(g.aimDirFrom(from), 60)), hit: false });
        return false;
      }
      if (a.enemy && !a.enemy.def.boss && a.enemy.def.id !== 'brute') {
        return SKILLS.harpon.use(g);
      }
      p.grapple = { anchor: [...a.point], enemy: a.enemy || null, t: 0 };
      p.motion = null;
      g.emit('hook', { from, to: a.point, hit: true, grapple: true });
      act(p, 'grapple', 0.3);
      return true;
    },
  },
  sismique: {
    slot: 'special', name: 'Frappe sismique', glyph: '⤓', cd: 10,
    desc: 'Bondit puis retombe lourdement : 900 % de dégâts dans un rayon de 11 m. En l\'air, plonge directement.',
    use(g) {
      const p = g.player;
      const fwd = fwdOf(p);
      if (p.grounded) {
        p.vel[1] = 15;
        p.vel[0] = fwd[0] * 9;
        p.vel[2] = fwd[2] * 9;
        p.grounded = false;
      } else {
        p.vel[1] = -28;
      }
      p.leap = { t: 0 };
      p.motion = null;
      p.grapple = null;
      g.emit('leap', { pos: [...p.pos] });
      act(p, 'leap', 2);
      return true;
    },
  },
  surcharge: {
    slot: 'special', name: 'Surcharge', glyph: '⚡', cd: 14,
    desc: 'Surcharge ton armure pendant 6 s : +60 % de vitesse d\'attaque, +50 d\'armure et une onde de 300 % autour de toi.',
    use(g) {
      const p = g.player;
      p.overT = 6;
      g.explode([p.pos[0], p.pos[1] + 1, p.pos[2]], 7, 3, { kb: 10, lift: 5, color: [0.4, 0.8, 1], kind: 'elec' });
      g.emit('overcharge', { pos: [...p.pos] });
      act(p, 'roar', 0.6);
      return true;
    },
  },

  // ================================================================ TRAQUEUSE
  fleche: {
    slot: 'primary', name: 'Flèche traqueuse', glyph: '➳', interval: 0.36, noSprintStop: true,
    desc: 'Tire une flèche qui suit l\'ennemi le plus proche du viseur : 160 % de dégâts. Utilisable en sprintant.',
    fire(g) {
      const p = g.player;
      const from = g.muzzle(-0.3);
      const tgt = crosshairTarget(g);
      const dir = tgt ? norm(sub(g.enemyCenter(tgt), from)) : g.aimDirFrom(from);
      g.firePlayerProjectile(from, dir, { kind: 'arrow', speed: 95, range: 110, coeff: 1.6, proc: 1, radius: 0.3, homing: tgt });
      g.emit('shot', { from, dir, kind: 'bow' });
      act(p, 'bow', 0.3);
    },
  },
  rafale: {
    slot: 'primary', name: 'Volée', glyph: '⇶', interval: 0.95, noSprintStop: true,
    desc: 'Décoche 3 flèches à tête chercheuse d\'un coup : 120 % chacune. Utilisable en sprintant.',
    fire(g) {
      const p = g.player;
      const shoot = (k) => {
        const from = g.muzzle(-0.3);
        const tgt = crosshairTarget(g, 0.9);
        const base = tgt ? norm(sub(g.enemyCenter(tgt), from)) : g.aimDirFrom(from);
        const dir = spread(base, 0.04 * k, g.rnd);
        g.firePlayerProjectile(from, dir, { kind: 'arrow', speed: 90, range: 110, coeff: 1.2, proc: 0.7, radius: 0.3, homing: tgt });
        g.emit('shot', { from, dir, kind: 'bow' });
      };
      shoot(0);
      g.later(0.08, () => shoot(1));
      g.later(0.16, () => shoot(1));
      act(p, 'bow', 0.45);
    },
  },
  glaive: {
    slot: 'secondary', name: 'Glaive rebondissant', glyph: '❂', cd: 6,
    desc: 'Lance un glaive qui rebondit jusqu\'à 6 fois : 250 % de dégâts, +10 % à chaque rebond.',
    use(g) {
      const p = g.player;
      const from = g.muzzle(0.4);
      const tgt = crosshairTarget(g, 0.85, 60);
      const dir = tgt ? norm(sub(g.enemyCenter(tgt), from)) : g.aimDirFrom(from);
      g.firePlayerProjectile(from, dir, { kind: 'glaive', speed: 48, range: 70, coeff: 2.5, proc: 0.8, radius: 0.6, bounce: 6, homing: tgt });
      g.emit('throw', { from });
      act(p, 'throw', 0.4);
      return true;
    },
  },
  javelot: {
    slot: 'secondary', name: 'Javelot', glyph: '⟿', cd: 5,
    desc: 'Lance un javelot lourd qui traverse les ennemis : 600 % de dégâts, trajectoire en cloche.',
    use(g) {
      const p = g.player;
      const from = g.muzzle(0.4);
      const dir = g.aimDirFrom(from);
      g.firePlayerProjectile(from, norm(add(dir, [0, 0.04, 0])), { kind: 'javelot', speed: 70, range: 120, coeff: 6, proc: 1, radius: 0.45, pierce: true, grav: 9, kb: 8 });
      g.emit('throw', { from });
      act(p, 'throw', 0.45, { heavy: true });
      return true;
    },
  },
  clignement: {
    slot: 'utility', name: 'Clignement', glyph: '✧', cd: 7,
    desc: 'Disparaît et réapparaît 16 m plus loin dans ta direction de course. Intouchable pendant le saut, l\'élan est conservé.',
    use(g, input) {
      const p = g.player;
      const dir = moveDir(g, input);
      const up = Math.max(0, Math.min(0.5, g.cam.dir[1])) * 0.8;
      const d = norm([dir[0], up, dir[2]]);
      g.emit('blink', { pos: [p.pos[0], p.pos[1] + 1, p.pos[2]] });
      g.startMotion({ kind: 'blink', dir: d, dur: 0.2, speed: 80, speedEnd: 80, exit: 13, fly: true, invuln: 0.3, hidden: true, onEnd: () => g.emit('blink', { pos: [p.pos[0], p.pos[1] + 1, p.pos[2]], arrive: true }) });
      return true;
    },
  },
  phase: {
    slot: 'utility', name: 'Phase', glyph: '⋰', cd: 3.5, charges: 3,
    desc: 'Un clignement court (8 m) avec 3 charges. Parfait pour esquiver plusieurs fois de suite.',
    use(g, input) {
      const p = g.player;
      const dir = moveDir(g, input);
      g.emit('blink', { pos: [p.pos[0], p.pos[1] + 1, p.pos[2]], small: true });
      g.startMotion({ kind: 'blink', dir, dur: 0.09, speed: 90, speedEnd: 90, exit: 12, invuln: 0.15, hidden: true, onEnd: () => g.emit('blink', { pos: [p.pos[0], p.pos[1] + 1, p.pos[2]], arrive: true, small: true }) });
      return true;
    },
  },
  pluie: {
    slot: 'special', name: 'Pluie de flèches', glyph: '⇊', cd: 12,
    desc: 'Fait pleuvoir des flèches sur la zone visée (rayon 8 m) pendant 4 s : 300 % par seconde, ralentit les ennemis.',
    use(g) {
      const p = g.player;
      const a = g.aim;
      const d = Math.min(60, dist(p.pos, a.point));
      const dir = norm(sub(a.point, p.pos));
      const x = p.pos[0] + dir[0] * d, z = p.pos[2] + dir[2] * d;
      const y = g.terrain.height(x, z);
      g.zones.push({ kind: 'pluie', pos: [x, y, z], r: 8, t: 0, dur: 4, tick: 0.25, next: 0.4, coeff: 0.75, slow: 1 });
      p.vel[1] = Math.max(p.vel[1], 6);
      g.emit('rain', { pos: [x, y, z], r: 8 });
      act(p, 'skyshot', 0.6);
      return true;
    },
  },
  baliste: {
    slot: 'special', name: 'Baliste', glyph: '⇛', cd: 12,
    desc: 'Arme un arc lourd et décoche 3 traits perforants : 600 % de dégâts chacun.',
    use(g) {
      const p = g.player;
      p.busyT = 1.3;
      for (let i = 0; i < 3; i++) {
        g.later(0.25 + i * 0.4, () => {
          const from = g.muzzle(-0.3);
          const dir = g.aimDirFrom(from);
          g.hitscan(from, dir, 200, { coeff: 6, proc: 1, pierce: true, kind: 'baliste', fat: 0.45, kb: 6 });
          g.emit('shot', { from, dir, kind: 'ballista' });
          act(p, 'bow', 0.35, { heavy: true });
        });
      }
      act(p, 'bow', 0.3, { heavy: true });
      return true;
    },
  },

  // ================================================================ LAME
  taille: {
    slot: 'primary', name: 'Taille', glyph: '⟋', interval: 0.36,
    desc: 'Enchaînement de 3 coups de sabre : 130 %, 130 % puis 250 % sur une zone plus large.',
    fire(g, input) {
      const p = g.player;
      if (g.time - (p.comboT || 0) > 0.8) p.combo = 0;
      const step = p.combo || 0;
      p.combo = (step + 1) % 3;
      p.comboT = g.time;
      const last = step === 2;
      if (p.grounded && !p.motion) {
        const f = norm([g.cam.dir[0], 0, g.cam.dir[2]]);
        p.vel[0] += f[0] * (last ? 6 : 3.5);
        p.vel[2] += f[2] * (last ? 6 : 3.5);
      }
      if (!p.grounded && p.vel[1] < 0) p.vel[1] *= 0.4; // flotte un peu en l'air
      g.later(0.06, () => melee(g, last ? 5.2 : 4.3, last ? 0.1 : 0.35, last ? 2.5 : 1.3, { side: step, kind: last ? 'slash3' : 'slash', kb: last ? 10 : 3, lift: last ? 4 : 0 }));
      act(p, 'swing', last ? 0.42 : 0.3, { step });
      return last ? 1.5 : 1; // le 3e coup est plus lent
    },
  },
  estoc: {
    slot: 'primary', name: 'Estoc', glyph: '↣', interval: 0.48,
    desc: 'Une estocade rapide qui perce sur 7 m : 260 % de dégâts aux ennemis alignés.',
    fire(g) {
      const p = g.player;
      const from = [p.pos[0], p.pos[1] + 1.2, p.pos[2]];
      const dir = aimFlat(g, -0.5, 0.5);
      g.hitscan(from, dir, 7, { coeff: 2.6, proc: 1, pierce: true, kind: 'thrust', fat: 0.9, kb: 4, noBeam: true });
      g.emit('slash', { pos: from, dir, range: 7, kind: 'thrust' });
      act(p, 'thrust', 0.3);
    },
  },
  uppercut: {
    slot: 'secondary', name: 'Uppercut', glyph: '⤒', cd: 3.5,
    desc: 'Frappe vers le haut en t\'élevant : 550 % de dégâts et projette les ennemis en l\'air.',
    use(g) {
      const p = g.player;
      p.vel[1] = 14;
      p.grounded = false;
      melee(g, 4.8, 0.2, 5.5, { kind: 'upper', kb: 3, lift: 17, stun: 0.6, height: 4 });
      act(p, 'upper', 0.5);
      p.motion = null;
      return true;
    },
  },
  tourbillon: {
    slot: 'secondary', name: 'Tourbillon', glyph: '⟲', cd: 2.5,
    desc: 'Deux tours de sabre autour de toi : 2 × 220 %. En l\'air, te maintient en hauteur.',
    use(g) {
      const p = g.player;
      for (let i = 0; i < 2; i++) {
        g.later(i * 0.18, () => {
          if (!p.grounded) p.vel[1] = Math.max(p.vel[1], 5);
          melee(g, 4.8, -1, 2.2, { kind: 'whirl', kb: 6, lift: 3, height: 3.5 });
        });
      }
      act(p, 'whirl', 0.4);
      return true;
    },
  },
  fulgurant: {
    slot: 'utility', name: 'Assaut fulgurant', glyph: '⇝', cd: 8,
    desc: 'Fonce dans la direction visée (même vers le haut) : 300 %. S\'enchaîne jusqu\'à 3 fois, et toucher un ennemi prolonge la fenêtre. Intouchable pendant l\'assaut.',
    use(g) {
      const p = g.player;
      p.dashCombo = { left: 2, window: 1.0 };
      fulgurantDash(g);
      return true;
    },
    // appui suivant pendant la fenêtre : nouvel assaut sans consommer de charge
    extra(g) {
      const p = g.player;
      if (!p.dashCombo || p.dashCombo.left <= 0 || p.dashCombo.window <= 0 || p.motion) return false;
      p.dashCombo.left--;
      fulgurantDash(g);
      return true;
    },
  },
  focalise: {
    slot: 'utility', name: 'Assaut focalisé', glyph: '⟹', cd: 6,
    desc: 'Un seul assaut très long (22 m) dans la direction visée, qui tranche tout sur son passage : 700 %.',
    use(g) {
      const p = g.player;
      const dir = aimFlat(g, -0.5, 0.6);
      g.startMotion({ kind: 'lunge', dir, dur: 0.34, speed: 65, speedEnd: 65, exit: 12, fly: true, invuln: 0.4, hit: { r: 2.8, coeff: 7, kb: 6, lift: 3 } });
      g.emit('dash', { pos: [...p.pos], dir, lunge: true });
      return true;
    },
  },
  evisceration: {
    slot: 'special', name: 'Éviscération', glyph: '✠', cd: 10,
    desc: 'Disparaît et frappe à répétition les ennemis proches (jusqu\'à 25 m) pendant 1,6 s : 110 % par coup. Intouchable.',
    use(g) {
      const p = g.player;
      const near = g.enemies.filter((e) => e.alive && dist(e.pos, p.pos) < 25);
      if (!near.length) return false;
      p.evisc = { t: 0, dur: 1.6, next: 0, origin: [...p.pos] };
      p.motion = null;
      p.grapple = null;
      p.invuln = Math.max(p.invuln, 1.8);
      g.emit('evisc', { pos: [...p.pos] });
      return true;
    },
  },
  ombres: {
    slot: 'special', name: 'Lames d\'ombre', glyph: '⋙', cd: 7,
    desc: 'Projette 3 lames d\'énergie en éventail qui traversent tout : 400 % chacune.',
    use(g) {
      const p = g.player;
      const from = [p.pos[0], p.pos[1] + 1.2, p.pos[2]];
      const base = aimFlat(g, -0.3, 0.3);
      for (let i = -1; i <= 1; i++) {
        const a = i * 0.16;
        const d = [base[0] * Math.cos(a) - base[2] * Math.sin(a), base[1], base[0] * Math.sin(a) + base[2] * Math.cos(a)];
        g.firePlayerProjectile(from, d, { kind: 'vent', speed: 55, range: 60, coeff: 4, proc: 1, radius: 1.2, pierce: true, kb: 6 });
      }
      g.emit('slash', { pos: from, dir: base, range: 5, kind: 'wave' });
      act(p, 'swing', 0.4, { step: 2 });
      return true;
    },
  },
};

function fulgurantDash(g) {
  const p = g.player;
  const dir = aimFlat(g, -0.6, 0.85);
  p.dashCombo.window = 1.0;
  g.startMotion({
    kind: 'lunge', dir, dur: 0.17, speed: 46, speedEnd: 46, exit: 11, fly: true, invuln: 0.25,
    hit: { r: 2.4, coeff: 3, kb: 5, lift: 2, refresh: true },
  });
  g.emit('dash', { pos: [...p.pos], dir, lunge: true });
}

// ------------------------------------------------------------------ gestion des recharges
export function skillCooldown(g, slot) {
  return g.skillDef(slot).cd * g.player.cdMul;
}

function tick(g, slot, dt) {
  const s = g.player.skills[slot];
  if (s.charges >= s.max) { s.cd = 0; return; }
  if (s.cd <= 0) s.cd = skillCooldown(g, slot);
  s.cd -= dt;
  if (s.cd <= 0) {
    s.charges++;
    s.cd = s.charges < s.max ? skillCooldown(g, slot) + s.cd : 0;
  }
}

function take(g, slot) {
  const s = g.player.skills[slot];
  if (s.charges <= 0) return false;
  s.charges--;
  if (s.cd <= 0) s.cd = skillCooldown(g, slot);
  return true;
}

function tryUse(g, slot, input) {
  const s = g.player.skills[slot];
  if (s.charges <= 0) return false;
  const def = g.skillDef(slot);
  if (def.use(g, input) === false) return false;
  take(g, slot);
  if (slot === 'utility') g.player.sprintLock = Math.max(g.player.sprintLock || 0, 1);
  return true;
}

export function updateSkills(g, dt, input) {
  const p = g.player;
  if (!p.alive) return;
  for (const slot of ['secondary', 'utility', 'special']) tick(g, slot, dt);
  if (p.act) {
    p.act.t += dt;
    if (p.act.t > p.act.dur) p.act = null;
  }
  if (p.dashCombo) {
    p.dashCombo.window -= dt;
    if (p.dashCombo.window <= 0 && !p.motion) p.dashCombo = null;
  }
  p.heat = Math.max(0, (p.heat || 0) - dt * (input.fire1 ? 0.15 : 1.2));
  p.busyT = Math.max(0, (p.busyT || 0) - dt);
  p.utilLock = Math.max(0, (p.utilLock || 0) - dt);
  const locked = !!p.leap || !!p.evisc || p.busyT > 0;
  const motionBlocks = p.motion && !p.motion.allowFire;

  // ---------------------------------------------------------------- principale
  const prim = g.skillDef('primary');
  if (input.fire1 && !locked && !motionBlocks) {
    p.fireTimer -= dt;
    let guard = 0;
    while (p.fireTimer <= 0 && guard++ < 6) {
      const mult = prim.fire(g, input) || 1;
      p.fireTimer += (prim.interval * mult) / g.attackSpeed;
      if (!prim.noSprintStop) p.firing = 0.45;
    }
  } else {
    p.fireTimer = Math.max(0, p.fireTimer - dt);
  }
  if (locked) return;

  // ---------------------------------------------------------------- secondaire
  if (input.fire2 && !motionBlocks && tryUse(g, 'secondary', input)) {
    if (!g.skillDef('secondary').noSprintStop) p.firing = 0.5;
  }

  // ---------------------------------------------------------------- utilitaire
  const util = g.skillDef('utility');
  if (util.extra && input.utilityHit && util.extra(g, input)) {
    // assaut suivant enchaîné
  } else if (input.utility && !p.motion && !p.grapple && !(p.utilLock > 0) && !(util.extra && p.dashCombo)) {
    tryUse(g, 'utility', input);
  }

  // ---------------------------------------------------------------- spéciale
  if (input.special && !motionBlocks) tryUse(g, 'special', input);
}
