// Comportements des ennemis. Chaque fonction règle e.vel (horizontal) et déclenche les attaques.
import { norm, sub, dist, distXZ, angleDiff, add, scale } from '../engine/math.js';

function face(e, dx, dz, dt, rate = 8) {
  const target = Math.atan2(dx, dz);
  e.yaw += angleDiff(e.yaw, target) * Math.min(1, rate * dt);
}

function playerCenter(g) {
  const p = g.player.pos;
  return [p[0], p[1] + 1, p[2]];
}

function lineOfSight(g, e, from) {
  e.losT = (e.losT || 0) - 1;
  if (e.losT > 0) return e.los;
  e.losT = 20;
  const to = playerCenter(g);
  const d = sub(to, from);
  const l = Math.hypot(d[0], d[1], d[2]);
  const t = g.terrain.raycast(from, [d[0] / l, d[1] / l, d[2] / l], l);
  e.los = t >= l - 1;
  return e.los;
}

function predict(g, from, speed, k = 0.7) {
  const p = g.player;
  const c = playerCenter(g);
  const t = dist(from, c) / speed;
  return [c[0] + p.vel[0] * t * k, c[1] + Math.max(-2, p.vel[1]) * t * 0.3, c[2] + p.vel[2] * t * k];
}

export function updateEnemy(g, e, dt) {
  const p = g.player;
  e.cd -= dt;
  if (e.age < 0.7 && !e.def.boss) {
    e.vel = [0, 0, 0];
    return;
  }
  if (!p.alive) {
    e.vel = [0, 0, 0];
    return;
  }
  const dx = p.pos[0] - e.pos[0], dz = p.pos[2] - e.pos[2];
  const d = Math.hypot(dx, dz) || 1e-4;
  const dir = [dx / d, 0, dz / d];
  const ctx = { dx, dz, d, dir };
  switch (e.def.ai) {
    case 'melee': return melee(g, e, dt, ctx);
    case 'ranged': return ranged(g, e, dt, ctx);
    case 'flyer': return flyer(g, e, dt, ctx);
    case 'brute': return brute(g, e, dt, ctx);
    case 'colosse': return colosse(g, e, dt, ctx);
    case 'mere': return mere(g, e, dt, ctx);
  }
}

function chase(e, dir, speed, strafe = 0) {
  const s = [-dir[2] * e.strafe, 0, dir[0] * e.strafe];
  e.vel = [(dir[0] + s[0] * strafe) * speed, 0, (dir[2] + s[2] * strafe) * speed];
}

function melee(g, e, dt, { dx, dz, d, dir }) {
  const p = g.player;
  const sp = e.def.speed;
  switch (e.state) {
    case 'chase':
      chase(e, dir, sp, d > 10 ? 0.25 : 0);
      face(e, dx, dz, dt);
      if (d < e.def.radius + 2.6 && e.cd <= 0 && Math.abs(p.pos[1] - e.pos[1]) < 3) {
        e.state = 'windup';
        e.timer = 0.42;
        g.emit('windup', { pos: [...e.pos], id: e.def.id });
      }
      break;
    case 'windup':
      e.vel = [0, 0, 0];
      face(e, dx, dz, dt, 12);
      e.timer -= dt;
      if (e.timer <= 0) {
        e.state = 'lunge';
        e.timer = 0.26;
        e.lunge = dir;
        e.hitDone = false;
      }
      break;
    case 'lunge': {
      e.vel = [e.lunge[0] * 15, 0, e.lunge[2] * 15];
      e.timer -= dt;
      const c = [e.pos[0], e.pos[1] + 0.8, e.pos[2]];
      if (!e.hitDone && dist(c, playerCenter(g)) < e.def.radius + 1.4) {
        e.hitDone = true;
        g.hurtPlayer(e.dmg, e);
      }
      if (e.timer <= 0) {
        e.state = 'recover';
        e.timer = 0.5;
        e.cd = 1.2 + g.rnd() * 0.4;
      }
      break;
    }
    default:
      e.vel = scale(e.vel, 0.85);
      e.timer -= dt;
      if (e.timer <= 0) e.state = 'chase';
  }
}

function ranged(g, e, dt, { dx, dz, d, dir }) {
  const sp = e.def.speed;
  const eye = [e.pos[0], e.pos[1] + 2.1, e.pos[2]];
  const los = lineOfSight(g, e, eye);
  switch (e.state) {
    case 'chase':
      face(e, dx, dz, dt, 6);
      if (d > 26 || !los) chase(e, dir, sp, 0.2);
      else if (d < 11) chase(e, dir, -sp * 0.8);
      else chase(e, dir, sp * 0.15, 3);
      if (e.cd <= 0 && d < 42 && los) {
        e.state = 'windup';
        e.timer = 0.75;
        g.emit('windup', { pos: eye, id: e.def.id });
      }
      break;
    case 'windup':
      e.vel = [0, 0, 0];
      face(e, dx, dz, dt, 10);
      e.timer -= dt;
      if (e.timer <= 0) {
        const target = predict(g, eye, 26);
        g.enemyShot(e, eye, sub(target, eye), 26, e.dmg, 'orb', 0.6);
        e.state = 'chase';
        e.cd = 2.3 + g.rnd() * 1.0;
      }
      break;
    default:
      e.state = 'chase';
  }
}

function flyer(g, e, dt, { dx, dz, d, dir }) {
  const p = g.player;
  e.phase += dt * 0.3 * e.strafe;
  const ring = 14 + (e.id % 5);
  const tx = p.pos[0] - Math.sin(e.phase + e.id) * ring;
  const tz = p.pos[2] - Math.cos(e.phase + e.id) * ring;
  const ty = Math.max(g.terrain.height(e.pos[0], e.pos[2]) + 4, p.pos[1] + 7 + Math.sin(e.anim * 1.3) * 1.5);
  const hx = tx - e.pos[0], hz = tz - e.pos[2];
  const hd = Math.hypot(hx, hz) || 1;
  const speed = e.state === 'windup' ? 0 : Math.min(e.def.speed, hd * 0.8);
  e.vel = [(hx / hd) * speed, 0, (hz / hd) * speed];
  e.pos[1] += (ty - e.pos[1]) * Math.min(1, dt * 1.2);
  face(e, dx, dz, dt, 5);
  if (e.state === 'chase' && e.cd <= 0 && d < 36) {
    e.state = 'windup';
    e.timer = 0.6;
    g.emit('windup', { pos: [...e.pos], id: e.def.id });
  } else if (e.state === 'windup') {
    e.timer -= dt;
    if (e.timer <= 0) {
      const from = [e.pos[0], e.pos[1] - 0.5, e.pos[2]];
      const target = predict(g, from, 30, 0.5);
      const base = norm(sub(target, from));
      for (let i = -1; i <= 1; i++) {
        const a = i * 0.12;
        const dd = [base[0] * Math.cos(a) - base[2] * Math.sin(a), base[1], base[0] * Math.sin(a) + base[2] * Math.cos(a)];
        g.enemyShot(e, from, dd, 30, e.dmg, 'bolt', 0.4);
      }
      e.state = 'chase';
      e.cd = 2.8 + g.rnd() * 1.2;
    }
  }
}

function brute(g, e, dt, { dx, dz, d, dir }) {
  const sp = e.def.speed;
  switch (e.state) {
    case 'chase':
      chase(e, dir, sp);
      face(e, dx, dz, dt, 4);
      if (d < 9 && e.cd <= 0) {
        e.state = 'windup';
        e.timer = 0.95;
        g.emit('windup', { pos: [...e.pos], id: 'brute' });
      }
      break;
    case 'windup':
      e.vel = [0, 0, 0];
      face(e, dx, dz, dt, 3);
      e.timer -= dt;
      if (e.timer <= 0) {
        g.shockwave([e.pos[0], e.pos[1], e.pos[2]], 20, 15, e.dmg, e);
        if (d < 4.8) g.hurtPlayer(e.dmg * 1.2, e);
        e.state = 'recover';
        e.timer = 0.9;
        e.cd = 4 + g.rnd() * 1.5;
      }
      break;
    default:
      e.vel = [0, 0, 0];
      e.timer -= dt;
      if (e.timer <= 0) e.state = 'chase';
  }
}

// ---------------------------------------------------------------- boss
function colosse(g, e, dt, { dx, dz, d, dir }) {
  const p = g.player;
  const enraged = e.hp < e.maxHp * 0.5;
  face(e, dx, dz, dt, 2.5);
  if (e.state === 'chase') {
    chase(e, dir, d > 10 ? e.def.speed * (enraged ? 1.3 : 1) : 0);
    if (e.cd <= 0) {
      const opts = d < 15 ? [['slam', 5], ['barrage', 2], ['volley', 2]] : [['barrage', 4], ['volley', 4], ['slam', 1]];
      e.atk = { kind: g.rnd.weighted(opts), t: 0, n: 0 };
      e.state = 'attack';
      g.emit('bosswind', { pos: [...e.pos], kind: e.atk.kind });
    }
    return;
  }
  e.vel = [0, 0, 0];
  const a = e.atk;
  a.t += dt;
  if (a.kind === 'slam') {
    // trois ondes successives
    const times = [0.9, 1.5, 2.1];
    while (a.n < times.length && a.t >= times[a.n]) {
      g.shockwave([e.pos[0], e.pos[1], e.pos[2]], 32, 16 + a.n * 3, e.dmg * 0.9, e);
      if (d < 6) g.hurtPlayer(e.dmg, e);
      a.n++;
    }
    if (a.t > 2.6) end();
  } else if (a.kind === 'barrage') {
    if (a.n === 0 && a.t > 0.7) {
      const count = enraged ? 10 : 7;
      for (let i = 0; i < count; i++) {
        const r = i === 0 ? 0 : 2.5 + g.rnd() * 9;
        const an = g.rnd() * Math.PI * 2;
        const x = p.pos[0] + Math.cos(an) * r + p.vel[0] * 0.6, z = p.pos[2] + Math.sin(an) * r + p.vel[2] * 0.6;
        g.hazard([x, g.terrain.height(x, z), z], 3.4, 1.2 + i * 0.07, e.dmg * 0.9, 'rocher', e);
      }
      a.n = 1;
    }
    if (a.t > 2.2) end();
  } else if (a.kind === 'volley') {
    const shots = enraged ? 8 : 5;
    while (a.n < shots && a.t >= 0.8 + a.n * 0.2) {
      const eye = [e.pos[0] + Math.sin(e.yaw) * 2, e.pos[1] + 8.6, e.pos[2] + Math.cos(e.yaw) * 2];
      const target = predict(g, eye, 42, 0.8);
      g.enemyShot(e, eye, sub(target, eye), 42, e.dmg * 0.6, 'laser', 0.55);
      a.n++;
    }
    if (a.t > 0.8 + shots * 0.2 + 0.4) end();
  }
  function end() {
    e.state = 'chase';
    e.cd = (enraged ? 1.6 : 2.4) + g.rnd() * 0.8;
  }
}

function mere(g, e, dt, { dx, dz, d, dir }) {
  const p = g.player;
  const b = g.beacon;
  const enraged = e.hp < e.maxHp * 0.5;
  e.phase += dt * 0.25;
  const cx = b ? (b.x + p.pos[0]) / 2 : p.pos[0], cz = b ? (b.z + p.pos[2]) / 2 : p.pos[2];
  const tx = cx + Math.cos(e.phase) * 16, tz = cz + Math.sin(e.phase) * 16;
  const ty = Math.max(g.terrain.height(e.pos[0], e.pos[2]) + 6, p.pos[1] + 11 + Math.sin(e.anim) * 1.5);
  const hx = tx - e.pos[0], hz = tz - e.pos[2];
  const hd = Math.hypot(hx, hz) || 1;
  const sp = e.state === 'attack' ? e.def.speed * 0.3 : Math.min(e.def.speed, hd);
  e.vel = [(hx / hd) * sp, 0, (hz / hd) * sp];
  e.pos[1] += (ty - e.pos[1]) * Math.min(1, dt);
  face(e, dx, dz, dt, 3);
  if (e.state === 'chase') {
    if (e.cd <= 0) {
      const minions = g.enemies.filter((m) => m.alive && m.def.id === 'meduse').length;
      const opts = [['spiral', 4], ['fan', 4], ['summon', minions < 6 ? 2 : 0]];
      e.atk = { kind: g.rnd.weighted(opts), t: 0, n: 0, spin: g.rnd() * 6 };
      e.state = 'attack';
      g.emit('bosswind', { pos: [...e.pos], kind: e.atk.kind });
    }
    return;
  }
  const a = e.atk;
  a.t += dt;
  const from = [e.pos[0], e.pos[1] - 0.8, e.pos[2]];
  if (a.kind === 'spiral') {
    const dur = enraged ? 3 : 2.4;
    const step = 0.11;
    while (a.n * step < a.t - 0.5 && a.n * step < dur) {
      const arms = enraged ? 4 : 3;
      for (let k = 0; k < arms; k++) {
        const ang = a.spin + a.n * 0.32 + (k / arms) * Math.PI * 2;
        g.enemyShot(e, from, [Math.cos(ang), -0.32, Math.sin(ang)], 15, e.dmg, 'spore', 0.6);
      }
      a.n++;
    }
    if (a.t > dur + 0.8) end();
  } else if (a.kind === 'fan') {
    if (a.n < 2 && a.t > 0.7 + a.n * 0.6) {
      const target = predict(g, from, 28, 0.6);
      const base = norm(sub(target, from));
      for (let i = -3; i <= 3; i++) {
        const an = i * 0.11;
        g.enemyShot(e, from, [base[0] * Math.cos(an) - base[2] * Math.sin(an), base[1], base[0] * Math.sin(an) + base[2] * Math.cos(an)], 28, e.dmg, 'spore', 0.5);
      }
      a.n++;
    }
    if (a.t > 2.2) end();
  } else if (a.kind === 'summon') {
    if (a.n === 0 && a.t > 0.8) {
      for (let i = 0; i < 3; i++) {
        const an = (i / 3) * Math.PI * 2;
        const m = g.spawnEnemy('meduse', e.pos[0] + Math.cos(an) * 5, e.pos[2] + Math.sin(an) * 5);
        m.pos[1] = e.pos[1];
      }
      a.n = 1;
    }
    if (a.t > 1.6) end();
  }
  function end() {
    e.state = 'chase';
    e.cd = (enraged ? 1.5 : 2.3) + g.rnd() * 0.8;
  }
}

export { add };
