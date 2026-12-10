// Compétences des survivants : principale, secondaire, utilitaire, spéciale.
import { norm, scale, add, sub } from '../engine/math.js';

export function skillCooldown(g, slot) {
  const base = g.surv.skills[slot].cd;
  return base * g.player.cdMul;
}

function tick(g, slot, dt) {
  const s = g.player.skills[slot];
  if (s.charges >= s.max) {
    s.cd = 0;
    return;
  }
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

function spread(dir, amount, rnd) {
  return norm([
    dir[0] + (rnd() * 2 - 1) * amount,
    dir[1] + (rnd() * 2 - 1) * amount,
    dir[2] + (rnd() * 2 - 1) * amount,
  ]);
}

function moveDir(g, input) {
  const p = g.player;
  const fwd = [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
  const right = [-Math.cos(p.yaw), 0, Math.sin(p.yaw)];
  const mv = input.move || [0, 0];
  const d = add(scale(fwd, mv[1]), scale(right, mv[0]));
  const l = Math.hypot(d[0], d[2]);
  return l > 0.1 ? [d[0] / l, 0, d[2] / l] : fwd;
}

export function updateSkills(g, dt, input) {
  const p = g.player;
  if (!p.alive) return;
  for (const slot of ['secondary', 'utility', 'special']) tick(g, slot, dt);
  const id = g.surv.id;
  const busy = !!p.leap;

  // ---------------------------------------------------------------- principale
  const interval = id === 'vigie' ? 0.24 : 0.78;
  if (input.fire1 && !busy && !(p.dash && p.dash.kind === 'charge')) {
    p.fireTimer -= dt;
    let guard = 0;
    while (p.fireTimer <= 0 && guard++ < 6) {
      p.fireTimer += interval / g.attackSpeed;
      p.firing = 0.45;
      if (id === 'vigie') {
        p.hand = 1 - p.hand;
        const from = g.muzzle(p.hand ? 0.55 : -0.35);
        const dir = spread(g.aimDirFrom(from), 0.006, g.rnd);
        g.firePlayerProjectile(from, dir, { kind: 'bullet', speed: 210, range: 140, coeff: 1, proc: 1, radius: 0.2 });
        g.emit('shot', { from, dir, kind: 'pistol' });
      } else {
        const from = g.muzzle(0.45);
        const base = g.aimDirFrom(from);
        for (let i = 0; i < 6; i++) {
          const dir = spread(base, 0.065, g.rnd);
          g.firePlayerProjectile(from, dir, { kind: 'pellet', speed: 170, range: 55, coeff: 0.55, proc: 0.5, radius: 0.22, kb: 2 });
        }
        g.emit('shot', { from, dir: base, kind: 'shotgun' });
      }
    }
  } else {
    p.fireTimer = Math.max(0, p.fireTimer - dt);
  }

  // ---------------------------------------------------------------- secondaire
  if (input.fire2 && !busy && take(g, 'secondary')) {
    p.firing = 0.5;
    if (id === 'vigie') {
      const from = g.muzzle(0.55);
      const dir = g.aimDirFrom(from);
      g.hitscan(from, dir, 160, { coeff: 3.5, proc: 1, pierce: true, kind: 'pierce', fat: 0.35, kb: 4 });
      g.emit('shot', { from, dir, kind: 'pierce' });
    } else {
      const from = [p.pos[0], p.pos[1] + 1.2, p.pos[2]];
      const aim = g.aimDirFrom(from);
      const fwd = norm([aim[0], 0, aim[2]]);
      for (const e of g.enemies) {
        if (!e.alive) continue;
        const c = g.enemyCenter(e);
        const d = sub(c, from);
        const dh = Math.hypot(d[0], d[2]);
        if (dh > 12 + e.def.hitR || Math.abs(d[1]) > 7) continue;
        const cos = (d[0] * fwd[0] + d[2] * fwd[2]) / (dh || 1);
        if (cos < 0.72 && dh > e.def.hitR + 1) continue;
        g.damageEnemy(e, 4.5, { proc: 1, kb: [fwd[0] * 24, 6, fwd[2] * 24], stun: 0.8, kind: 'smash' });
      }
      g.emit('cone', { pos: from, dir: fwd });
    }
  }

  // ---------------------------------------------------------------- utilitaire
  if (input.utility && !p.dash && !busy && take(g, 'utility')) {
    if (id === 'vigie') {
      const dir = moveDir(g, input);
      p.dash = { kind: 'roll', dir, speed: 40, t: 0.28 };
      p.invuln = Math.max(p.invuln, 0.34);
      g.emit('dash', { pos: [...p.pos], dir });
    } else {
      const dir = [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
      p.dash = { kind: 'charge', dir, speed: 33, t: 0.46, hit: new Set() };
      p.armorBonus = 100;
      g.emit('dash', { pos: [...p.pos], dir, charge: true });
    }
  }

  // ---------------------------------------------------------------- spéciale
  if (input.special && !busy && take(g, 'special')) {
    if (id === 'vigie') {
      const from = g.muzzle(0.3);
      const dir = g.aimDirFrom(from);
      g.projs.push({
        team: 'p', kind: 'grenade', pos: from, vel: add(scale(dir, 34), [0, 5, 0]), radius: 0.35, life: 3.5, grav: 26,
        coeff: 7, proc: 1, explode: 9, depth: 0,
      });
      g.emit('throw', { from });
    } else {
      const fwd = [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
      if (p.grounded) {
        p.vel[1] = 15;
        p.vel[0] = fwd[0] * 9;
        p.vel[2] = fwd[2] * 9;
        p.grounded = false;
      } else {
        p.vel[1] = -28;
      }
      p.leap = { t: 0 };
      p.dash = null;
      g.emit('leap', { pos: [...p.pos] });
    }
  }
}
