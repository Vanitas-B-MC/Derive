// Fait le lien entre la simulation et le moteur : place les instances, gère particules et effets.
import { compose, mul, mat4, beamMatrix, dist, sub, norm, cross, hexToRgb, clamp } from '../engine/math.js';
import { buildCommon, buildStage } from './models.js';
import { RARITY, ITEM } from '../core/items.js';
import { ELITES } from '../core/enemies.js';
import { SurvivorAnim, drawHumanoid } from './anim.js';

const TMP = mat4(), BASE = mat4(), LOC = mat4(), OUT = mat4();

function alignToNormal(out, x, y, z, n, s) {
  let ax = cross(n, [0, 0, 1]);
  const l = Math.hypot(ax[0], ax[1], ax[2]) || 1;
  ax = [ax[0] / l, ax[1] / l, ax[2] / l];
  const az = cross(ax, n);
  out[0] = ax[0] * s; out[1] = ax[1] * s; out[2] = ax[2] * s; out[3] = 0;
  out[4] = n[0]; out[5] = n[1]; out[6] = n[2]; out[7] = 0;
  out[8] = az[0] * s; out[9] = az[1] * s; out[10] = az[2] * s; out[11] = 0;
  out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
  return out;
}

export class World {
  constructor(renderer) {
    this.R = renderer;
    this.M = buildCommon(renderer);
    this.stage = null;
    this.parts = [];
    this.fx = []; // effets temporaires (faisceaux, anneaux, flashs)
    this.shake = 0;
    this.time = 0;
    this.stageId = -1;
    this.panim = new SurvivorAnim();
    this.corpses = [];
    this.lastGame = null;
  }

  setStage(game) {
    if (this.stage) for (const m of this.stage.models) this.R.dispose(m);
    this.stage = buildStage(this.R, game.terrain, game.biome);
    this.stageId = game.stage;
    this.parts = [];
    this.fx = [];
    this.corpses = [];
    this.terrainRef = game.terrain;
    this.biome = game.biome;
    this.dust = hexToRgb('#ffffff');
    // poussière ambiante
    this.motes = [];
    for (let i = 0; i < 160; i++) this.motes.push({ o: [Math.random() * 60 - 30, Math.random() * 20, Math.random() * 60 - 30], s: Math.random() * 6.28 });
  }

  // ---------------------------------------------------------------- particules
  emit(n, pos, o = {}) {
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 3500) return;
      const sp = o.speed ?? 6;
      let v = [(Math.random() * 2 - 1), (Math.random() * 2 - 1) + (o.up ?? 0), (Math.random() * 2 - 1)];
      if (o.dir) v = [o.dir[0] + v[0] * (o.spread ?? 0.3), o.dir[1] + v[1] * (o.spread ?? 0.3), o.dir[2] + v[2] * (o.spread ?? 0.3)];
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      const s = sp * (0.4 + Math.random() * 0.6);
      const life = (o.life ?? 0.5) * (0.6 + Math.random() * 0.6);
      this.parts.push({
        p: [pos[0] + (Math.random() - 0.5) * (o.jitter ?? 0), pos[1] + (Math.random() - 0.5) * (o.jitter ?? 0), pos[2] + (Math.random() - 0.5) * (o.jitter ?? 0)],
        v: [(v[0] / l) * s, (v[1] / l) * s, (v[2] / l) * s],
        life, max: life, size: o.size ?? 0.3, end: o.end ?? 0, col: o.col ?? [1, 0.8, 0.4],
        grav: o.grav ?? 0, drag: o.drag ?? 2, smoke: !!o.smoke, alpha: o.alpha ?? 1,
      });
    }
  }

  addFx(f) {
    f.age = 0;
    this.fx.push(f);
  }

  // ---------------------------------------------------------------- événements de la simulation
  onEvent(ev, game) {
    const P = game.player;
    this.panim.event(ev);
    switch (ev.t) {
      case 'shot': {
        const col = ev.kind === 'shotgun' ? [1, 0.75, 0.35] : ev.kind === 'pierce' ? [0.4, 0.9, 1] : ev.kind === 'bow' || ev.kind === 'ballista' ? [1, 0.6, 1] : ev.kind === 'nail' ? [0.7, 0.85, 1] : [1, 0.85, 0.4];
        this.emit(ev.kind === 'shotgun' ? 10 : 4, ev.from, { col, size: 0.22, speed: 5, life: 0.12, dir: ev.dir, spread: 0.5 });
        this.addFx({ k: 'flash', pos: ev.from, life: 0.06, size: ev.kind === 'shotgun' ? 0.7 : 0.4, col });
        if (ev.kind === 'shotgun') this.shake = Math.max(this.shake, 0.18);
        break;
      }
      case 'beam': {
        const heavy = ev.kind === 'pierce' || ev.kind === 'baliste' || ev.kind === 'carabine';
        const col = ev.kind === 'pierce' ? [0.4, 0.95, 1] : ev.kind === 'drone' ? [0.3, 0.9, 1] : ev.kind === 'baliste' ? [1, 0.5, 1] : ev.kind === 'carabine' ? [1, 0.95, 0.6] : [1, 0.9, 0.5];
        this.addFx({ k: 'beam', a: ev.from, b: ev.to, life: heavy ? 0.3 : 0.1, w: ev.kind === 'baliste' ? 0.3 : heavy ? 0.18 : 0.06, col });
        if (heavy) {
          this.shake = Math.max(this.shake, 0.3);
          this.emit(14, ev.to, { col, size: 0.35, speed: 8, life: 0.35 });
        }
        break;
      }
      case 'hit':
        this.emit(4, ev.pos, { col: [1, 0.9, 0.6], size: 0.18, speed: 7, life: 0.2 });
        break;
      case 'spark':
        this.emit(3, ev.pos, { col: ev.team === 'e' ? [1, 0.5, 0.8] : [1, 0.8, 0.5], size: 0.16, speed: 5, life: 0.2, up: 0.5 });
        break;
      case 'dmg':
        break;
      case 'kill': {
        if (ev.body) this.addCorpse(ev.body);
        const big = ev.boss ? 4 : ev.size;
        const col = ev.elite ? ELITES[ev.elite].glow : [1, 0.7, 0.4];
        this.emit(ev.boss ? 120 : 22 + big * 8, ev.pos, { col, size: 0.35 * (ev.boss ? 2 : 1), speed: 9 * (ev.boss ? 2 : 1), life: 0.6, up: 0.4, grav: 6 });
        this.emit(ev.boss ? 40 : 8, ev.pos, { col: [0.25, 0.22, 0.25], size: 1.2 * big, speed: 2, life: 1.2, up: 1, smoke: true, alpha: 0.5, end: 2, jitter: big });
        this.addFx({ k: 'ball', pos: ev.pos, life: 0.25, r0: 0.4 * big, r1: 1.6 * big, col });
        if (ev.boss) this.shake = Math.max(this.shake, 1.2);
        break;
      }
      case 'explosion': {
        const c = ev.color || [1, 0.6, 0.2];
        this.addFx({ k: 'ball', pos: ev.pos, life: 0.35, r0: ev.r * 0.3, r1: ev.r, col: c });
        this.addFx({ k: 'shock', pos: [ev.pos[0], game.terrain.height(ev.pos[0], ev.pos[2]), ev.pos[2]], life: 0.4, r0: ev.r * 0.4, r1: ev.r * 1.2, col: c });
        this.emit(Math.min(70, 12 + ev.r * 5), ev.pos, { col: c, size: 0.45, speed: ev.r * 2.2, life: 0.5, up: 0.4, grav: 4 });
        this.emit(Math.min(20, 3 + ev.r), ev.pos, { col: [0.2, 0.18, 0.18], size: ev.r * 0.35, speed: ev.r * 0.4, life: 1.4, up: 1, smoke: true, alpha: 0.45, end: 2.5, jitter: ev.r * 0.5 });
        const d = dist(ev.pos, P.pos);
        this.shake = Math.max(this.shake, clamp((ev.big ? 1 : 0.5) * (1 - d / 40), 0, 1));
        break;
      }
      case 'lightning':
        this.addFx({ k: 'zap', a: ev.from, b: ev.to, life: 0.18, col: [0.6, 0.85, 1] });
        this.emit(6, ev.to, { col: [0.6, 0.85, 1], size: 0.25, speed: 6, life: 0.25 });
        break;
      case 'strike': {
        const top = [ev.pos[0], ev.pos[1] + 30, ev.pos[2]];
        this.addFx({ k: 'zap', a: top, b: ev.pos, life: 0.22, col: [1, 1, 0.6], w: 0.25 });
        this.addFx({ k: 'ball', pos: [ev.pos[0], ev.pos[1] + 0.5, ev.pos[2]], life: 0.25, r0: 0.5, r1: ev.r || 2.5, col: [1, 1, 0.6] });
        this.emit(16, ev.pos, { col: [1, 1, 0.7], size: 0.3, speed: 8, life: 0.35, up: 1 });
        break;
      }
      case 'slam':
        this.shake = Math.max(this.shake, 0.6);
        this.emit(30, [ev.pos[0], ev.pos[1] + 0.3, ev.pos[2]], { col: [0.5, 0.45, 0.4], size: 0.9, speed: 6, life: 0.9, smoke: true, alpha: 0.5, end: 2, up: 0.2 });
        break;
      case 'warn':
        break;
      case 'chest':
        this.emit(30, ev.pos, { col: [1, 0.85, 0.4], size: 0.3, speed: 6, life: 0.7, up: 1.5, grav: 8 });
        break;
      case 'autel':
        this.emit(ev.win ? 40 : 12, [ev.pos[0], ev.pos[1] + 1.6, ev.pos[2]], { col: ev.win ? [0.5, 0.8, 1] : [0.6, 0.6, 0.6], size: 0.3, speed: 5, life: 0.8, up: 1 });
        break;
      case 'baril':
        this.emit(20, ev.pos, { col: [1, 0.85, 0.3], size: 0.25, speed: 6, life: 0.6, up: 2, grav: 10 });
        break;
      case 'item':
        this.emit(30, [P.pos[0], P.pos[1] + 1, P.pos[2]], { col: RARITY[ITEM[ev.id].rarity].glow, size: 0.3, speed: 5, life: 0.6, up: 1 });
        break;
      case 'levelup':
        this.addFx({ k: 'shock', pos: [...P.pos], life: 0.7, r0: 0.5, r1: 6, col: [1, 0.9, 0.4] });
        this.emit(50, [P.pos[0], P.pos[1] + 1, P.pos[2]], { col: [1, 0.9, 0.4], size: 0.3, speed: 4, life: 1.0, up: 2.5, drag: 1 });
        break;
      case 'hurt':
        this.shake = Math.max(this.shake, 0.35);
        break;
      case 'dash':
        if (ev.lunge) { this.emit(16, [ev.pos[0], ev.pos[1] + 1, ev.pos[2]], { col: [0.35, 1, 0.8], size: 0.35, speed: 4, life: 0.3 }); break; }
        this.emit(14, [ev.pos[0], ev.pos[1] + 0.3, ev.pos[2]], { col: [0.7, 0.65, 0.6], size: 0.6, speed: 3, life: 0.5, smoke: true, alpha: 0.4, end: 1.5 });
        break;
      case 'jump':
        if (ev.air) this.emit(12, ev.pos, { col: [0.8, 0.9, 1], size: 0.25, speed: 4, life: 0.35, dir: [0, -1, 0], spread: 1 });
        break;
      case 'land':
        this.emit(10, ev.pos, { col: [0.6, 0.55, 0.5], size: 0.6, speed: 3, life: 0.5, smoke: true, alpha: 0.35, end: 1.5 });
        break;
      case 'cone': {
        const c = [0.5, 0.85, 1];
        for (let i = 0; i < 40; i++) {
          const a = (Math.random() - 0.5) * 1.4;
          const d = [ev.dir[0] * Math.cos(a) - ev.dir[2] * Math.sin(a), (Math.random() - 0.3) * 0.3, ev.dir[0] * Math.sin(a) + ev.dir[2] * Math.cos(a)];
          this.emit(1, ev.pos, { col: c, size: 0.4, speed: 22, life: 0.35, dir: d, spread: 0.05, drag: 3 });
        }
        this.shake = Math.max(this.shake, 0.4);
        break;
      }
      case 'quake':
        this.shake = Math.max(this.shake, 0.9);
        this.emit(40, [ev.pos[0], ev.pos[1] + 0.3, ev.pos[2]], { col: [0.55, 0.5, 0.45], size: 1.2, speed: 9, life: 1, smoke: true, alpha: 0.5, end: 2, up: 0.2 });
        break;
      case 'impact':
        this.emit(10, ev.pos, { col: [0.6, 0.9, 1], size: 0.3, speed: 8, life: 0.3 });
        this.shake = Math.max(this.shake, 0.3);
        break;
      case 'eshot':
        this.emit(5, ev.pos, { col: ev.kind === 'orb' ? [0.7, 1, 0.4] : ev.kind === 'laser' ? [1, 0.4, 0.2] : [1, 0.5, 1], size: 0.3, speed: 3, life: 0.25 });
        break;
      case 'ehit':
        this.emit(10, ev.pos, { col: [1, 0.3, 0.3], size: 0.25, speed: 6, life: 0.3 });
        break;
      case 'spawn':
        this.emit(ev.boss ? 80 : 10, [ev.pos[0], ev.pos[1] + 0.5, ev.pos[2]], { col: [0.8, 0.4, 1], size: ev.boss ? 0.8 : 0.35, speed: ev.boss ? 8 : 3, life: 0.8, up: 2 });
        break;
      case 'dissolve':
        this.emit(16, ev.pos, { col: [0.6, 0.9, 1], size: 0.3, speed: 2, life: 1, up: 2 });
        break;
      case 'revive':
        this.addFx({ k: 'ball', pos: [ev.pos[0], ev.pos[1] + 1, ev.pos[2]], life: 0.6, r0: 1, r1: 14, col: [1, 0.7, 0.2] });
        this.emit(80, [ev.pos[0], ev.pos[1] + 1, ev.pos[2]], { col: [1, 0.7, 0.2], size: 0.5, speed: 10, life: 1, up: 1 });
        break;
      case 'beacon':
        if (ev.phase === 'start') this.shake = Math.max(this.shake, 0.8);
        break;
      case 'slash':
        if (ev.kind === 'thrust') {
          this.addFx({ k: 'beam', a: ev.pos, b: [ev.pos[0] + ev.dir[0] * ev.range, ev.pos[1] + ev.dir[1] * ev.range, ev.pos[2] + ev.dir[2] * ev.range], life: 0.15, w: 0.25, col: [0.4, 1, 0.85] });
        } else if (ev.kind === 'whirl') {
          for (let i = 0; i < 3; i++) this.addFx({ k: 'arc', pos: ev.pos, yaw: Math.atan2(ev.dir[0], ev.dir[2]) + i * 2.09, roll: 0, size: ev.range, life: 0.2, col: [0.4, 1, 0.85] });
        } else {
          const roll = ev.kind === 'slash3' || ev.kind === 'upper' ? -Math.PI / 2 : ev.side === 1 ? Math.PI : 0;
          const col = ev.kind === 'wave' ? [0.5, 1, 0.9] : [0.4, 1, 0.85];
          this.addFx({ k: 'arc', pos: ev.pos, yaw: Math.atan2(ev.dir[0], ev.dir[2]), roll, pitch: ev.kind === 'upper' ? -0.6 : 0, size: ev.range * 0.9, life: 0.18, col });
        }
        if (ev.hits) this.shake = Math.max(this.shake, 0.15 + Math.min(0.25, ev.hits * 0.05));
        break;
      case 'hook':
        if (!ev.grapple) this.addFx({ k: 'beam', a: ev.from, b: ev.to, life: 0.25, w: 0.06, col: [0.6, 0.75, 0.95] });
        this.emit(8, ev.to, { col: [0.7, 0.85, 1], size: 0.25, speed: 5, life: 0.3 });
        break;
      case 'blink':
        this.emit(ev.small ? 14 : 30, ev.pos, { col: [0.85, 0.5, 1], size: 0.35, speed: ev.small ? 4 : 6, life: 0.5, jitter: 0.8 });
        this.addFx({ k: 'ball', pos: ev.pos, life: 0.25, r0: 0.3, r1: ev.small ? 1.2 : 2, col: [0.8, 0.45, 1] });
        break;
      case 'evisc':
      case 'eviscEnd':
        this.addFx({ k: 'shock', pos: [ev.pos[0], ev.pos[1] + 0.2, ev.pos[2]], life: 0.4, r0: 1, r1: 6, col: [0.35, 1, 0.8] });
        this.emit(25, [ev.pos[0], ev.pos[1] + 1, ev.pos[2]], { col: [0.35, 1, 0.8], size: 0.35, speed: 6, life: 0.4 });
        break;
      case 'eviscHit':
        this.addFx({ k: 'beam', a: [ev.from[0], ev.from[1] + 1.1, ev.from[2]], b: [ev.to[0], ev.to[1] + 1.1, ev.to[2]], life: 0.18, w: 0.18, col: [0.35, 1, 0.8] });
        this.addFx({ k: 'arc', pos: ev.at, yaw: Math.random() * 6.28, roll: (Math.random() - 0.5) * 2.5, size: 2.4, life: 0.15, col: [0.5, 1, 0.9] });
        this.shake = Math.max(this.shake, 0.15);
        break;
      case 'rain':
        this.addFx({ k: 'shock', pos: ev.pos, life: 0.5, r0: 1, r1: ev.r, col: [0.9, 0.5, 1] });
        break;
      case 'overcharge':
        this.addFx({ k: 'shock', pos: ev.pos, life: 0.6, r0: 1, r1: 8, col: [0.4, 0.8, 1] });
        this.emit(40, [ev.pos[0], ev.pos[1] + 1, ev.pos[2]], { col: [0.5, 0.85, 1], size: 0.3, speed: 8, life: 0.5 });
        break;
      case 'bounce':
        this.emit(8, ev.pos, { col: [0.9, 0.7, 1], size: 0.25, speed: 6, life: 0.25 });
        break;
      case 'bleed':
        this.emit(5, ev.pos, { col: [0.8, 0.05, 0.05], size: 0.25, speed: 3, life: 0.5, grav: 10 });
        break;
      case 'leap':
        this.emit(14, ev.pos, { col: [0.6, 0.55, 0.5], size: 0.8, speed: 3, life: 0.5, smoke: true, alpha: 0.4, end: 1.5 });
        break;
    }
  }

  // ---------------------------------------------------------------- image
  draw(game, dt, cam) {
    this.time += dt;
    const t = this.time;
    if (game.terrain !== this.terrainRef) this.setStage(game);
    const S = this.stage, R = this.R;
    const T = game.terrain;
    R.begin();
    S.terrain.push(mat4(), 1, 1, 1, 0);
    S.far.push(mat4(), 1, 1, 1, 0);
    if (S.water) S.water.push(compose(TMP, 0, Math.sin(t * 0.6) * 0.05, 0), 1, 1, 1, 0.1);

    // Obstacles et décor (avec un tri grossier par distance pour alléger)
    const cx = cam.pos[0], cz = cam.pos[2];
    for (const p of T.props) {
      const v = S.props[p.kind][p.seed % 3];
      const emi = p.kind === 'crystal' ? (game.biome.id === 'toundra' ? 0.12 : 0.35) + Math.sin(t * 1.5 + p.seed) * 0.08 : p.kind === 'mushroom' ? 0.15 : 0;
      const yaw = p.kind === 'arch' ? -p.yaw : p.yaw;
      const fy = p.kind === 'floater' ? Math.sin(t * 0.5 + p.seed) * 0.6 : 0;
      v.push(compose(TMP, p.x, p.y + fy, p.z, yaw, p.s), 1, 1, 1, emi);
    }
    for (const d of T.decor) {
      const dx = d.x - cx, dz = d.z - cz;
      if (dx * dx + dz * dz > 110 * 110) continue;
      const sway = Math.sin(t * 1.6 + d.x * 0.3) * 0.12;
      if (d.v < 0.75) S.tuft.push(compose(TMP, d.x, d.y, d.z, d.yaw, d.s, d.s, d.s, sway), 1, 1, 1, 0);
      else S.pebble.push(compose(TMP, d.x, d.y, d.z, d.yaw, d.s), 1, 1, 1, 0);
    }

    this.drawInteractables(game, t);
    this.drawBeacon(game, t);
    if (game !== this.lastGame) {
      this.lastGame = game;
      this.panim.reset();
      this.corpses = [];
    }
    this.drawPlayer(game, t, cam, dt);
    for (const e of game.enemies) if (e.alive) this.drawEnemy(game, e, t, cam, dt);
    this.drawCorpses(game, t, cam, dt);
    this.drawZones(game, t);
    this.drawProjectiles(game, t);
    this.drawHazards(game, t);
    this.drawPickups(game, t);
    this.drawFx(dt);
    this.drawParticles(dt, cam, game);
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }

  shadow(x, z, r, T, y = null) {
    const g = T.height(x, z);
    const h = y === null ? 0 : Math.max(0, y - g);
    const k = clamp(1 - h / 12, 0.2, 1);
    alignToNormal(TMP, x, g + 0.06, z, T.normal(x, z), r * (0.7 + 0.3 * k));
    this.M.shadow.push(TMP, k, k, k, 0);
  }

  part(model, base, x, y, z, yaw = 0, s = 1, pitch = 0, roll = 0, r = 1, g = 1, b = 1, e = 0) {
    compose(LOC, x, y, z, yaw, s, s, s, pitch, roll);
    mul(OUT, base, LOC);
    model.push(OUT, r, g, b, e);
  }

  drawPlayer(game, t, cam, dt) {
    const p = game.player;
    const T = game.terrain;
    const set = this.M[game.surv.id];
    const pose = this.panim.pose(p, game.surv.id, set, dt);
    if (!p.alive && this.panim.death < 0) return;
    const visible = !pose.hidden && cam.dist >= 1.6;
    if (visible) {
      const blink = p.invuln > 0 && p.invuln < 2.6 && p.alive && !p.motion ? 0.5 + 0.5 * Math.sin(t * 40) : 0;
      const over = p.overT > 0 ? 0.35 + 0.15 * Math.sin(t * 20) : 0;
      const charge = p.motion && (p.motion.kind === 'charge' || p.motion.kind === 'lunge') ? 0.5 : 0;
      const tint = p.overT > 0 ? [0.8, 1, 1.4] : [1, 1, 1];
      drawHumanoid(set, pose, tint, blink * 0.6 + over + charge);
    }
    if (!pose.hidden) this.shadow(p.pos[0], p.pos[2], 0.7, T, p.pos[1]);
    if (!p.alive) return;
    const chest = [p.pos[0], p.pos[1] + 1.1, p.pos[2]];
    // Traînées selon le mouvement en cours
    const m = p.motion;
    if (m) {
      if (m.kind === 'charge') this.emit(3, chest, { col: [0.5, 0.8, 1], size: 0.5, speed: 1, life: 0.3 });
      if (m.kind === 'lunge') {
        this.emit(4, chest, { col: [0.35, 1, 0.8], size: 0.45, speed: 0.5, life: 0.35, jitter: 0.6 });
        this.addFx({ k: 'beam', a: [chest[0] - m.dir[0] * 2.5, chest[1] - m.dir[1] * 2.5, chest[2] - m.dir[2] * 2.5], b: chest, life: 0.15, w: 0.25, col: [0.3, 1, 0.8] });
      }
      if (m.kind === 'slide' && p.grounded) this.emit(2, [p.pos[0], p.pos[1] + 0.2, p.pos[2]], { col: [0.6, 0.55, 0.5], size: 0.6, speed: 2, life: 0.6, smoke: true, alpha: 0.4, end: 1.5, up: 0.5 });
      if (m.kind === 'roll' || m.kind === 'dive') this.emit(1, [p.pos[0], p.pos[1] + 0.3, p.pos[2]], { col: [0.6, 0.55, 0.5], size: 0.5, speed: 1, life: 0.5, smoke: true, alpha: 0.3, end: 1.2 });
      if (m.kind === 'blink') this.emit(5, chest, { col: [0.85, 0.5, 1], size: 0.35, speed: 1.5, life: 0.4, jitter: 0.8 });
    }
    if (p.leap && Math.random() < 0.6) this.emit(2, [p.pos[0], p.pos[1] + 0.5, p.pos[2]], { col: [0.5, 0.8, 1], size: 0.4, speed: 1, life: 0.3 });
    if (p.overT > 0 && Math.random() < 0.5) this.emit(1, [p.pos[0] + (Math.random() - 0.5) * 1.2, p.pos[1] + Math.random() * 2, p.pos[2] + (Math.random() - 0.5) * 1.2], { col: [0.5, 0.85, 1], size: 0.2, speed: 2, life: 0.25 });
    if (p.evisc && Math.random() < 0.8) this.emit(3, chest, { col: [0.35, 1, 0.8], size: 0.4, speed: 3, life: 0.3, jitter: 1 });
    // Chaîne du grappin
    if (p.grapple) {
      const hand = [p.pos[0] - Math.cos(p.yaw) * 0.5, p.pos[1] + 1.45, p.pos[2] + Math.sin(p.yaw) * 0.5];
      beamMatrix(TMP, hand, p.grapple.anchor, 0.06);
      this.M.beam.push(TMP, 0.55, 0.7, 0.9, 0);
      this.M.glowBall.push(compose(TMP, p.grapple.anchor[0], p.grapple.anchor[1], p.grapple.anchor[2], 0, 0.35), 0.5, 0.8, 1, 0);
    }
    // Objets visibles : drones et lames
    const nd = game.count('drones');
    if (nd) {
      const n = 3 + 2 * (nd - 1);
      for (let i = 0; i < n; i++) {
        const dp = game.dronePos(i, n);
        this.M.drone.push(compose(TMP, dp[0], dp[1], dp[2], t * 2 + i, 0.6, 0.6, 0.6, Math.sin(t * 3 + i) * 0.2), 1, 1, 1, 0.1);
      }
    }
    const nl = game.count('lames');
    if (nl) {
      const n = 2 + (nl - 1);
      for (let i = 0; i < n; i++) {
        const bp = game.bladePos(i, n);
        this.M.blade.push(compose(TMP, bp[0], bp[1], bp[2], t * 12, 0.6, 0.6, 0.6, 0.3), 0.9, 1, 1.1, 0.6);
        if (Math.random() < 0.5) this.emit(1, bp, { col: [0.7, 0.9, 1], size: 0.2, speed: 0.5, life: 0.2 });
      }
    }
  }

  // ---------------------------------------------------------------- ennemis
  enemyView(e, dt) {
    const v = e._v || (e._v = { flinch: 0, lastFlash: 0, tumble: 0, prevS: 0 });
    if (e.flash > v.lastFlash + 0.005) v.flinch = 1;
    v.lastFlash = e.flash;
    v.flinch = Math.max(0, v.flinch - dt * 5);
    v.tumble = e.air && !e.def.flying ? v.tumble + dt * 8 * (e.strafe || 1) : v.tumble * (1 - Math.min(1, dt * 10));
    return v;
  }

  // Pas lourds : poussière (et tremblement pour le Colosse)
  footstep(game, e, v, s, sp, sideX) {
    if (sp < 0.8 || Math.sign(s) === Math.sign(v.prevS)) { v.prevS = s; return; }
    v.prevS = s;
    const big = e.def.id === 'colosse';
    const side = s > 0 ? 1 : -1;
    const x = e.pos[0] + Math.cos(e.yaw) * sideX * side, z = e.pos[2] - Math.sin(e.yaw) * sideX * side;
    this.emit(big ? 10 : 5, [x, e.pos[1] + 0.2, z], { col: [0.5, 0.45, 0.4], size: big ? 1.4 : 0.7, speed: 2.5, life: 0.8, smoke: true, alpha: 0.4, end: 1.6, up: 0.4 });
    if (big && dist(e.pos, game.player.pos) < 30) this.shake = Math.max(this.shake, 0.18);
  }

  drawEnemy(game, e, t, cam, dt = 0, dead = null) {
    const M = this.M;
    const T = game.terrain;
    if (!dead) {
      // Ne pas boucher l'écran quand la caméra traverse un grand ennemi
      const cc = game.enemyCenter(e);
      const cd = Math.hypot(cam.pos[0] - cc[0], cam.pos[2] - cc[2]);
      if (cd < e.def.radius * 1.15 && cam.pos[1] < e.pos[1] + e.def.height * (e.def.flying ? 0.6 : 1.05) && cam.pos[1] > e.pos[1] - (e.def.flying ? e.def.height : 0)) {
        this.shadow(e.pos[0], e.pos[2], e.def.radius * 1.1, T, e.def.flying ? e.pos[1] : null);
        return;
      }
    }
    const v = dead ? e._v : this.enemyView(e, dt);
    const el = e.elite ? ELITES[e.elite] : null;
    const dk = dead ? dead.dark : 1;
    const tint = el ? el.tint : [1, 1, 1];
    const fl = e.flash > 0 ? 1.2 : 0;
    const em = dead ? 0 : fl + (el ? 0.25 : 0);
    const r = tint[0] * dk, g = tint[1] * dk, b = tint[2] * dk;
    const spawn = Math.min(1, e.age / 0.7);
    const sp = Math.hypot(e.vel[0], e.vel[2]);
    const cyc = e.anim * (2 + sp * 0.9);
    const wind = e.state === 'windup' || e.state === 'attack';
    const scl = e.def.boss ? 1 : 0.4 + 0.6 * spawn;
    const since = e.atkT !== undefined ? game.time - e.atkT : 9;
    const recoil = dead ? 0 : Math.max(0, 1 - since / 0.35);
    let pitch = -v.flinch * 0.22 + (dead ? dead.pitch : 0);
    let roll = v.tumble + (dead ? dead.roll : 0);
    const y = dead ? dead.y : e.pos[1] - (1 - spawn) * (e.def.flying ? 0 : 1.5);
    compose(BASE, e.pos[0], y, e.pos[2], e.yaw, scl, scl, scl, pitch, roll);
    switch (e.def.id) {
      case 'rodeur': {
        const set = M.rodeur;
        const crouch = e.state === 'windup' ? -0.22 * Math.min(1, (0.42 - e.timer) / 0.2) : 0;
        const lunge = e.state === 'lunge';
        const stride = dead ? 0 : Math.sin(cyc) * 0.75 * Math.min(1, sp / 4);
        const bob = dead ? 0 : Math.abs(Math.sin(cyc)) * 0.09 * Math.min(1, sp / 4);
        const bp = (lunge ? -0.28 : 0) + Math.sin(cyc * 2) * 0.04 * Math.min(1, sp / 4);
        this.part(set.body, BASE, 0, crouch + bob, 0, 0, 1, bp, 0, r, g, b, em);
        const jaw = e.state === 'windup' ? -0.35 : lunge ? -0.5 : 0;
        this.part(set.head, BASE, 0, 1.1 + crouch + bob, 0.75, Math.sin(e.anim * 0.7) * 0.15 * (sp < 1 ? 1 : 0), 1, jaw + Math.sin(cyc * 2) * 0.06, 0, r, g, b, em);
        const fL = lunge ? -0.9 : dead ? 0.4 : stride, bL = lunge ? 0.9 : dead ? -0.4 : -stride;
        this.part(set.leg, BASE, 0.38, 0.78 + crouch + bob, 0.45, 0, 1, fL, dead ? 0.3 : 0, r, g, b, em);
        this.part(set.leg, BASE, -0.38, 0.78 + crouch + bob, 0.45, 0, 1, lunge ? -0.9 : dead ? 0.4 : -stride, dead ? -0.3 : 0, r, g, b, em);
        this.part(set.leg, BASE, 0.38, 0.78 + crouch + bob, -0.5, 0, 1, lunge ? 0.9 : dead ? -0.4 : -stride, 0, r, g, b, em);
        this.part(set.leg, BASE, -0.38, 0.78 + crouch + bob, -0.5, 0, 1, bL, 0, r, g, b, em);
        break;
      }
      case 'cracheur': {
        const set = M.cracheur;
        const bob = dead ? 0 : Math.abs(Math.sin(cyc)) * 0.08;
        const sway = dead ? 0 : Math.sin(cyc) * 0.12 * Math.min(1, sp / 2);
        const lean = (wind ? -0.25 : 0) - recoil * 0.35 + (e.state === 'windup' ? Math.sin(t * 25) * 0.02 : 0);
        compose(LOC, 0, bob, 0, 0, 1, 1, 1, lean, sway);
        mul(OUT, BASE, LOC);
        set.body.push(OUT, r, g, b, em);
        const pulse = dead ? 0.2 : wind ? 0.6 + 0.4 * Math.sin(t * 30) : 0.5 + 0.2 * Math.sin(t * 3) + recoil * 0.5;
        const ss = (wind ? 1.12 + Math.sin(t * 30) * 0.04 : 1) * (1 - recoil * 0.25);
        compose(LOC, 0, bob, 0, 0, ss, ss, ss, lean, sway);
        mul(OUT, BASE, LOC);
        set.sac.push(OUT, pulse * r, pulse * g, pulse * b, 0);
        const s = dead ? 0 : Math.sin(cyc) * 0.55 * Math.min(1, sp / 3);
        this.part(set.leg, BASE, 0.42, 0.85, 0, 0, 1, s, 0, r, g, b, em);
        this.part(set.leg, BASE, -0.42, 0.85, 0, 0, 1, -s, 0, r, g, b, em);
        break;
      }
      case 'meduse': {
        const set = M.meduse;
        const fwd = [Math.sin(e.yaw), Math.cos(e.yaw)];
        const lf = e.vel[0] * fwd[0] + e.vel[2] * fwd[1];
        const ls = -e.vel[0] * fwd[1] + e.vel[2] * fwd[0];
        compose(LOC, 0, 0, 0, 0, 1, 1, 1, lf * 0.06, ls * 0.06);
        mul(BASE, BASE, LOC);
        const pul = 1 + Math.sin(e.anim * 3) * 0.06 + recoil * 0.15;
        compose(LOC, 0, 0, 0, 0, pul, 1 / pul, pul);
        mul(TMP, BASE, LOC);
        set.bell.push(TMP, r, g, b, em);
        const glow = dead ? 0.2 : wind ? 1.4 : 0.8 + 0.2 * Math.sin(t * 4 + e.id) + recoil;
        this.part(set.core, BASE, 0, 0, 0, 0, 1, 0, 0, glow * r, glow * g, glow * b, 0);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const w = e.anim * 2.4 + i;
          this.part(set.tent, BASE, Math.cos(a) * 0.6, -0.2, Math.sin(a) * 0.6, a, 1, Math.sin(w) * 0.25 - lf * 0.05, Math.cos(w * 0.8) * 0.2, r, g, b, em);
        }
        break;
      }
      case 'brute': {
        const set = M.brute;
        let armA = Math.sin(cyc) * 0.45 * Math.min(1, sp / 2), armB = -armA;
        let bodyP = 0;
        if (e.state === 'windup') { const k = Math.min(1, (0.95 - e.timer) / 0.5); armA = armB = -2.7 * k; bodyP = -0.12 * k; }
        if (e.state === 'recover') { armA = armB = 0.5; bodyP = 0.22; }
        if (dead) { armA = -0.4; armB = 0.3; }
        const sway = dead ? 0 : Math.sin(cyc) * 0.06 * Math.min(1, sp / 2);
        this.part(set.body, BASE, 0, Math.abs(Math.sin(cyc)) * 0.12, 0, 0, 1, bodyP, sway, r, g, b, em);
        this.part(set.arm, BASE, 1.3, 3.2, 0.1, 0, 1, armA, 0.15, r, g, b, em);
        this.part(set.arm, BASE, -1.3, 3.2, 0.1, 0, 1, armB, -0.15, r, g, b, em);
        const s = dead ? 0 : Math.sin(cyc) * 0.45 * Math.min(1, sp / 2);
        this.part(set.leg, BASE, 0.6, 1.6, 0, 0, 1, s, 0, r, g, b, em);
        this.part(set.leg, BASE, -0.6, 1.6, 0, 0, 1, -s, 0, r, g, b, em);
        if (!dead) this.footstep(game, e, v, Math.sin(cyc), sp, 0.6);
        break;
      }
      case 'colosse': {
        const set = M.colosse;
        const a = e.atk;
        let armR = Math.sin(cyc * 0.5) * 0.35, armL = -armR, lean = 0;
        if (e.state === 'attack' && a) {
          if (a.kind === 'slam') armR = armL = -2.4 + Math.abs(Math.sin(a.t * 5.2)) * 2.4;
          if (a.kind === 'barrage') { armR = armL = a.t < 0.7 ? -2.8 * (a.t / 0.7) : -0.6; lean = a.t < 0.7 ? -0.1 : 0.05; }
          if (a.kind === 'volley') { lean = -0.12; armR = -0.6; armL = 0.2; }
        }
        if (dead) { armR = -1.2; armL = 0.6; }
        const enr = e.hp < e.maxHp * 0.5 && !dead ? 0.6 : 0;
        const sway = dead ? 0 : Math.sin(cyc * 0.6) * 0.04;
        compose(LOC, 0, 0, 0, 0, 1, 1, 1, lean, sway);
        mul(BASE, BASE, LOC);
        this.part(set.body, BASE, 0, 0, 0, 0, 1, 0, 0, r, g, b, em);
        const eg = dead ? 0.1 : 0.8 + 0.4 * Math.sin(t * 6) + (a && a.kind === 'volley' && e.state === 'attack' ? 1 : 0) + enr;
        this.part(set.eye, BASE, 0, 0, 0, 0, 1, 0, 0, eg, eg * 0.8, eg * 0.6, 0);
        this.part(set.arm, BASE, 2.8, 6.6, 0.2, 0, 1, armR, 0.12, r, g, b, em);
        this.part(set.arm, BASE, -2.8, 6.6, 0.2, 0, 1, armL, -0.12, r, g, b, em);
        const s = dead ? 0 : Math.sin(cyc * 0.6) * 0.35 * Math.min(1, sp / 2);
        this.part(set.leg, BASE, 1.1, 3.5, 0, 0, 1, s, 0, r, g, b, em);
        this.part(set.leg, BASE, -1.1, 3.5, 0, 0, 1, -s, 0, r, g, b, em);
        if (!dead) {
          this.footstep(game, e, v, Math.sin(cyc * 0.6), sp, 1.1);
          if (Math.random() < 0.3) this.emit(1, [e.pos[0] + (Math.random() - 0.5) * 3, e.pos[1] + 6 + Math.random() * 2, e.pos[2]], { col: [1, 0.5, 0.2], size: 0.3, speed: 1, life: 0.8, up: 2 });
        }
        break;
      }
      case 'mere': {
        const set = M.mere;
        const bob = Math.sin(e.anim * 1.5) * 0.4;
        const tilt = dead ? 0 : Math.max(-0.25, Math.min(0.25, sp * 0.04));
        compose(LOC, 0, 0, 0, 0, 1, 1, 1, tilt, 0);
        mul(BASE, BASE, LOC);
        this.part(set.body, BASE, 0, bob, 0, 0, 1, 0, 0, r, g, b, em);
        const cg = dead ? 0.15 : (e.state === 'attack' ? 1.5 : 0.9) + 0.2 * Math.sin(t * 5);
        this.part(set.core, BASE, 0, bob, 0, 0, 1, 0, 0, cg, cg, cg, 0);
        const flap = dead ? 0.6 : Math.sin(e.anim * (e.state === 'attack' ? 8 : 4)) * 0.4;
        this.part(set.wing, BASE, 1.4, bob + 0.5, -0.4, 0, 1, 0, flap, r, g, b, em);
        this.part(set.wing, BASE, -1.4, bob + 0.5, -0.4, Math.PI, 1, 0, -flap, r, g, b, em);
        if (!dead) for (let i = 0; i < 8; i++) {
          const a = e.anim * (e.state === 'attack' ? 2.5 : 0.8) + (i / 8) * Math.PI * 2;
          this.part(set.shard, BASE, Math.cos(a) * 3.6, bob + Math.sin(a * 2) * 0.5, Math.sin(a) * 3.6, -a, 1, 0, 0.3, 1, 1, 1, 0);
        }
        break;
      }
    }
    if (dead) return;
    // Portail d'apparition
    if (e.age < 0.8 && !e.def.boss) {
      const k = e.age / 0.8;
      const gy = T.height(e.pos[0], e.pos[2]) + 0.15;
      const rr = e.def.radius * (1.2 + k);
      M.flatRing.push(compose(TMP, e.pos[0], e.def.flying ? e.pos[1] : gy, e.pos[2], t, rr, 1, rr), 0.7 * (1 - k), 0.3 * (1 - k), 1 * (1 - k), 0);
    }
    // Aura d'élite
    if (el && Math.random() < 0.5) {
      const c = game.enemyCenter(e);
      this.emit(1, [c[0] + (Math.random() - 0.5) * e.def.radius * 2, c[1] + (Math.random() - 0.5) * e.def.height * 0.6, c[2] + (Math.random() - 0.5) * e.def.radius * 2], { col: el.glow, size: 0.3, speed: 1, life: 0.6, up: 2 });
    }
    // Signal d'attaque imminent
    if (e.state === 'windup' && !e.def.boss) {
      const c = game.enemyCenter(e);
      this.M.glowBall.push(compose(TMP, c[0], c[1] + e.def.height * 0.55, c[2], 0, 0.18 + 0.05 * Math.sin(t * 30)), 1, 0.3, 0.2, 0);
    }
    if (e.slowT > 0 && Math.random() < 0.3) this.emit(1, game.enemyCenter(e), { col: [0.8, 0.5, 1], size: 0.2, speed: 1, life: 0.4 });
    this.shadow(e.pos[0], e.pos[2], e.def.radius * 1.1, T, e.def.flying ? e.pos[1] : null);
  }

  // Cadavres : basculent, s'enfoncent puis se dissipent
  drawCorpses(game, t, cam, dt) {
    const T = game.terrain;
    for (const c of this.corpses) {
      c.t += dt;
      const big = c.e.def.boss;
      const slow = big ? 2.2 : 1;
      const k = Math.min(1, c.t / (0.45 * slow));
      const gy = T.height(c.e.pos[0], c.e.pos[2]);
      if (c.e.def.flying) {
        c.vy -= 22 * dt;
        c.y = Math.max(gy, c.y + c.vy * dt);
        c.spin += dt * (c.y > gy ? 4 : 0);
      }
      const sink = Math.max(0, c.t - 0.9 * slow) * (big ? 1.5 : 1.3);
      const dead = {
        pitch: c.e.def.flying ? c.spin * 0.5 : c.pitch * k * k,
        roll: c.e.def.flying ? c.spin : c.side * 1.45 * (k * k * (3 - 2 * k)),
        y: (c.e.def.flying ? c.y : gy) - sink,
        dark: Math.max(0.15, 1 - c.t / (1.6 * slow)),
      };
      this.drawEnemy(game, c.e, t, cam, dt, dead);
      if (c.t > 0.9 * slow && Math.random() < (big ? 1 : 0.4)) {
        this.emit(big ? 3 : 1, [c.e.pos[0] + (Math.random() - 0.5) * c.e.def.radius * 2, gy + Math.random() * c.e.def.height * 0.5, c.e.pos[2] + (Math.random() - 0.5) * c.e.def.radius * 2], { col: [0.7, 0.6, 0.9], size: 0.3, speed: 1, life: 0.8, up: 2 });
      }
      if (c.t > 0.3 * slow && c.t < 0.4 * slow && !c.thud && !c.e.def.flying) {
        c.thud = true;
        this.emit(big ? 30 : 8, [c.e.pos[0], gy + 0.3, c.e.pos[2]], { col: [0.5, 0.45, 0.4], size: big ? 1.8 : 0.8, speed: big ? 5 : 2.5, life: 0.9, smoke: true, alpha: 0.4, end: 1.6, up: 0.3 });
        if (big) this.shake = Math.max(this.shake, 0.8);
      }
    }
    this.corpses = this.corpses.filter((c) => c.t < (c.e.def.boss ? 4.5 : 2.2));
  }

  addCorpse(body) {
    if (this.corpses.length > 40) this.corpses.shift();
    const e = {
      def: body.def, elite: body.elite, pos: [...body.pos], yaw: body.yaw, vel: [0, 0, 0], state: 'dead',
      anim: body.anim || 0, age: 99, flash: 0, timer: 0, hp: 0, maxHp: 1, id: 0, atk: null,
      _v: { flinch: 0, lastFlash: 0, tumble: 0, prevS: 0 },
    };
    // côté de chute : selon le recul reçu
    const kb = body.kb || [0, 0, 0];
    const lateral = -kb[0] * Math.cos(body.yaw) + kb[2] * Math.sin(body.yaw);
    const side = Math.abs(lateral) > 0.5 ? Math.sign(lateral) : Math.random() < 0.5 ? -1 : 1;
    this.corpses.push({ e, t: 0, side, pitch: (Math.random() - 0.5) * 0.6, y: body.pos[1], vy: 0, spin: 0 });
  }

  drawInteractables(game, t) {
    const M = this.M;
    const T = game.terrain;
    for (const it of game.inters) {
      compose(BASE, it.x, it.y, it.z, it.yaw);
      if (it.type === 'petit' || it.type === 'grand') {
        const set = M[it.type];
        if (it.used) it.open = Math.min(1, it.open + 0.05);
        const e = it.used ? 0 : 0.08 + 0.06 * Math.sin(t * 2 + it.id);
        this.part(set.base, BASE, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1, e);
        const lidY = it.type === 'petit' ? 0.62 : 0.9;
        const lidZ = it.type === 'petit' ? 0.42 : 0.65;
        this.part(set.lid, BASE, 0, lidY, lidZ, 0, 1, -it.open * 1.9, 0, 1, 1, 1, e);
        if (!it.used && Math.random() < 0.04) this.emit(1, [it.x, it.y + 1, it.z], { col: [1, 0.85, 0.4], size: 0.15, speed: 0.4, life: 1.2, up: 2 });
      } else if (it.type === 'autel') {
        M.autel.base.push(BASE, 1, 1, 1, 0);
        if (!it.used) {
          const gy = 2.3 + Math.sin(t * 1.5 + it.id) * 0.15;
          this.part(M.autel.gem, BASE, 0, gy, 0, t, 1, 0, 0, 0.6, 0.85, 1.2, 0);
          if (Math.random() < 0.08) this.emit(1, [it.x, it.y + gy, it.z], { col: [0.5, 0.8, 1], size: 0.15, speed: 0.6, life: 1, up: 1 });
        }
      } else if (it.type === 'baril') {
        if (!it.used) M.baril.push(BASE, 1, 1, 1, 0);
      }
      if (it.type !== 'baril' || !it.used) this.shadow(it.x, it.z, it.type === 'grand' ? 1.6 : 1.1, T);
    }
  }

  drawBeacon(game, t) {
    const b = game.beacon;
    if (!b) return;
    const M = this.M;
    compose(BASE, b.x, b.y, b.z, 0);
    M.balise.base.push(BASE, 1, 1, 1, 0);
    let col = [1, 0.3, 0.25], pulse = 0.7 + 0.3 * Math.sin(t * 2);
    if (b.state === 'charging') { col = [1, 0.75, 0.3]; pulse = 0.8 + 0.4 * Math.sin(t * 6); }
    if (b.state === 'ready') { col = [0.4, 1, 1]; pulse = 1.2 + 0.2 * Math.sin(t * 3); }
    const cy = 3.4 + Math.sin(t * 1.2) * 0.25;
    this.part(M.balise.core, BASE, 0, cy, 0, t * 0.8, 1 + (b.state === 'charging' ? b.charge * 0.6 : 0), 0, 0, col[0] * pulse, col[1] * pulse, col[2] * pulse, 0);
    const spin = b.state === 'charging' ? 1.5 + b.charge * 4 : 0.4;
    for (let i = 0; i < 6; i++) {
      const a = t * spin + (i / 6) * Math.PI * 2;
      this.part(M.balise.shard, BASE, Math.cos(a) * 2.2, cy + Math.sin(a * 3) * 0.3, Math.sin(a) * 2.2, -a, 1, 0, 0.4, col[0], col[1], col[2], 0);
    }
    // Colonne de lumière visible de loin
    if (b.state !== 'charging' || b.charge < 1) {
      const h = b.state === 'ready' ? 120 : 60;
      beamMatrix(TMP, [b.x, b.y + 3.4, b.z], [b.x, b.y + h, b.z], b.state === 'ready' ? 0.6 : 0.3);
      M.beam.push(TMP, col[0] * 0.25, col[1] * 0.25, col[2] * 0.25, 0);
    }
    if (b.state === 'charging') {
      compose(TMP, b.x, b.y - 3, b.z, t * 0.1, b.radius, 7, b.radius);
      M.ring.push(TMP, col[0] * 0.16, col[1] * 0.16, col[2] * 0.16, 0);
      if (Math.random() < 0.6) {
        const a = Math.random() * Math.PI * 2;
        const x = b.x + Math.cos(a) * b.radius, z = b.z + Math.sin(a) * b.radius;
        this.emit(1, [x, game.terrain.height(x, z) + 0.5, z], { col, size: 0.3, speed: 1, life: 1.5, up: 3 });
      }
    }
    if (b.state === 'ready' && Math.random() < 0.5) this.emit(1, [b.x, b.y + 3.4, b.z], { col: [0.4, 1, 1], size: 0.35, speed: 3, life: 1, up: 1 });
  }

  drawProjectiles(game, t) {
    const M = this.M;
    for (const pr of game.projs) {
      const v = pr.vel;
      const sp = Math.hypot(v[0], v[1], v[2]) || 1;
      switch (pr.kind) {
        case 'bullet':
        case 'pellet': {
          const back = Math.min(pr.kind === 'pellet' ? 2.5 : 4, pr.start ? dist(pr.pos, pr.start) : 3);
          const tail = [pr.pos[0] - (v[0] / sp) * back, pr.pos[1] - (v[1] / sp) * back, pr.pos[2] - (v[2] / sp) * back];
          beamMatrix(TMP, tail, pr.pos, pr.kind === 'pellet' ? 0.07 : 0.09);
          M.beam.push(TMP, 1, 0.8, 0.4, 0);
          break;
        }
        case 'arrow':
        case 'javelot': {
          const yaw = Math.atan2(v[0], v[2]), pitch = -Math.asin(Math.max(-1, Math.min(1, v[1] / sp)));
          (pr.kind === 'arrow' ? M.arrow : M.javelot).push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], yaw, 1, 1, 1, pitch), 1, 1, 1, pr.kind === 'arrow' ? 0.4 : 0);
          if (Math.random() < 0.8) this.emit(1, pr.pos, { col: [1, 0.55, 1], size: 0.2, speed: 0.3, life: 0.25 });
          break;
        }
        case 'glaive':
          M.glaive.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], t * 25, 1.1), 1.2, 1, 1.4, 0);
          M.glowBall.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], 0, 0.8), 0.35, 0.2, 0.45, 0);
          this.emit(1, pr.pos, { col: [0.9, 0.6, 1], size: 0.25, speed: 0.5, life: 0.3 });
          break;
        case 'vent': {
          const yaw = Math.atan2(v[0], v[2]);
          M.arc.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], yaw, 2.2, 2.2, 2.2, 0, Math.PI / 2), 0.4, 1, 0.85, 0);
          if (Math.random() < 0.7) this.emit(1, pr.pos, { col: [0.4, 1, 0.85], size: 0.4, speed: 0.5, life: 0.3, jitter: 1 });
          break;
        }
        case 'rivet': {
          const tail = [pr.pos[0] - (v[0] / sp) * 1.5, pr.pos[1] - (v[1] / sp) * 1.5, pr.pos[2] - (v[2] / sp) * 1.5];
          beamMatrix(TMP, tail, pr.pos, 0.06);
          M.beam.push(TMP, 0.6, 0.8, 1, 0);
          break;
        }
        case 'grenade':
          M.grenade.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], t * 8, 1, 1, 1, t * 6), 1, 1, 1, 0);
          if (Math.random() < 0.7) this.emit(1, pr.pos, { col: [1, 0.6, 0.2], size: 0.2, speed: 0.2, life: 0.25 });
          break;
        case 'roquette': {
          const yaw = Math.atan2(v[0], v[2]), pitch = -Math.asin(v[1] / sp);
          M.rocket.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], yaw, 1, 1, 1, pitch), 1, 1, 1, 0);
          this.emit(2, pr.pos, { col: [1, 0.6, 0.2], size: 0.3, speed: 0.5, life: 0.2 });
          this.emit(1, pr.pos, { col: [0.5, 0.5, 0.5], size: 0.5, speed: 0.3, life: 0.8, smoke: true, alpha: 0.35, end: 1.5 });
          break;
        }
        case 'orb': {
          const s = 0.55 + Math.sin(t * 20) * 0.05;
          M.glowBall.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], 0, s), 0.6, 1, 0.3, 0);
          M.orb.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], 0, s * 0.5), 0.8, 1, 0.5, 0);
          if (Math.random() < 0.6) this.emit(1, pr.pos, { col: [0.6, 1, 0.3], size: 0.3, speed: 0.4, life: 0.3 });
          break;
        }
        case 'bolt':
        case 'spore': {
          const col = pr.kind === 'bolt' ? [1, 0.45, 0.9] : [1, 0.35, 0.8];
          M.glowBall.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], 0, pr.radius * 1.1), col[0], col[1], col[2], 0);
          M.orb.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], 0, pr.radius * 0.5), 1, 0.85, 1, 0);
          break;
        }
        case 'laser': {
          const tail = [pr.pos[0] - (v[0] / sp) * 3, pr.pos[1] - (v[1] / sp) * 3, pr.pos[2] - (v[2] / sp) * 3];
          beamMatrix(TMP, tail, pr.pos, 0.35);
          M.beam.push(TMP, 1, 0.35, 0.15, 0);
          M.orb.push(compose(TMP, pr.pos[0], pr.pos[1], pr.pos[2], 0, 0.3), 1, 0.8, 0.6, 0);
          break;
        }
      }
    }
  }

  drawHazards(game, t) {
    const M = this.M;
    for (const h of game.hazards) {
      const k = h.t / h.delay;
      const col = h.kind === 'givre' ? [0.4, 0.8, 1] : h.kind === 'foudre' ? [1, 1, 0.4] : [1, 0.3, 0.15];
      const a = 0.14 + 0.1 * Math.sin(t * 20);
      M.discAdd.push(compose(TMP, h.pos[0], h.pos[1] + 0.25, h.pos[2], 0, h.radius * k, 1, h.radius * k), col[0] * a, col[1] * a, col[2] * a, 0);
      M.flatRing.push(compose(TMP, h.pos[0], h.pos[1] + 0.3, h.pos[2], 0, h.radius, 1, h.radius), col[0] * 0.6, col[1] * 0.6, col[2] * 0.6, 0);
      compose(TMP, h.pos[0], h.pos[1] - 0.6, h.pos[2], 0, h.radius, 1.2, h.radius);
      M.ring.push(TMP, col[0] * 0.18, col[1] * 0.18, col[2] * 0.18, 0);
      if (h.kind === 'rocher' && k > 0.45) {
        // rocher qui tombe
        const y = h.pos[1] + (1 - k) * 40;
        M.glowBall.push(compose(TMP, h.pos[0], y, h.pos[2], 0, 1.0), 0.45, 0.16, 0.05, 0);
        M.orb.push(compose(TMP, h.pos[0], y, h.pos[2], 0, 0.75), 0.22, 0.18, 0.18, 0);
      }
    }
    for (const w of game.waves) {
      compose(TMP, w.pos[0], w.pos[1] - 0.8, w.pos[2], 0, w.r, 2.4, w.r);
      M.ring.push(TMP, 0.7, 0.38, 0.17, 0);
      M.flatRing.push(compose(TMP, w.pos[0], w.pos[1] + 0.2, w.pos[2], 0, w.r, 1, w.r), 0.9, 0.45, 0.2, 0);
    }
  }

  drawZones(game, t) {
    const M = this.M;
    for (const z of game.zones) {
      const k = 1 - z.t / z.dur;
      M.flatRing.push(compose(TMP, z.pos[0], z.pos[1] + 0.3, z.pos[2], t * 0.5, z.r, 1, z.r), 0.6 * k, 0.3 * k, 0.8 * k, 0);
      M.discAdd.push(compose(TMP, z.pos[0], z.pos[1] + 0.2, z.pos[2], 0, z.r, 1, z.r), 0.12 * k, 0.05 * k, 0.16 * k, 0);
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * z.r;
        this.emit(1, [z.pos[0] + Math.cos(a) * r, z.pos[1] + 14, z.pos[2] + Math.sin(a) * r], { col: [1, 0.6, 1], size: 0.18, speed: 45, life: 0.32, dir: [0, -1, 0], spread: 0.02, drag: 0 });
      }
    }
  }

  drawPickups(game, t) {
    const M = this.M;
    for (const k of game.pickups) {
      const it = ITEM[k.item];
      const c = RARITY[it.rarity].glow;
      const y = k.pos[1] + (k.landed ? Math.sin(t * 2.5 + k.id) * 0.2 : 0);
      M.gem.push(compose(TMP, k.pos[0], y, k.pos[2], t * 1.6, 0.42), c[0] * 1.2, c[1] * 1.2, c[2] * 1.2, 0);
      M.glowBall.push(compose(TMP, k.pos[0], y, k.pos[2], 0, 0.7 + Math.sin(t * 4) * 0.08), c[0] * 0.35, c[1] * 0.35, c[2] * 0.35, 0);
      beamMatrix(TMP, [k.pos[0], y, k.pos[2]], [k.pos[0], y + 9, k.pos[2]], 0.12);
      M.beam.push(TMP, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, 0);
      if (Math.random() < 0.3) this.emit(1, [k.pos[0], y, k.pos[2]], { col: c, size: 0.15, speed: 0.6, life: 0.8, up: 2 });
    }
  }

  drawFx(dt) {
    const M = this.M;
    for (const f of this.fx) {
      f.age += dt;
      const k = Math.min(1, f.age / f.life);
      const fade = 1 - k;
      const c = f.col;
      switch (f.k) {
        case 'beam':
          beamMatrix(TMP, f.a, f.b, f.w * (0.4 + fade * 0.6));
          M.beam.push(TMP, c[0] * fade, c[1] * fade, c[2] * fade, 0);
          break;
        case 'zap': {
          // éclair en zigzag
          let prev = f.a;
          const segs = 6;
          for (let i = 1; i <= segs; i++) {
            const s = i / segs;
            const j = i === segs ? 0 : 0.8;
            const p = [
              f.a[0] + (f.b[0] - f.a[0]) * s + (Math.random() - 0.5) * j,
              f.a[1] + (f.b[1] - f.a[1]) * s + (Math.random() - 0.5) * j,
              f.a[2] + (f.b[2] - f.a[2]) * s + (Math.random() - 0.5) * j,
            ];
            beamMatrix(TMP, prev, p, (f.w || 0.1) * fade);
            M.beam.push(TMP, c[0] * 1.5, c[1] * 1.5, c[2] * 1.5, 0);
            prev = p;
          }
          break;
        }
        case 'arc': {
          const sz = f.size * (0.85 + k * 0.25);
          M.arc.push(compose(TMP, f.pos[0], f.pos[1], f.pos[2], f.yaw, sz, sz, sz, f.pitch || 0, f.roll), c[0] * fade, c[1] * fade, c[2] * fade, 0);
          break;
        }
        case 'flash':
          M.glowBall.push(compose(TMP, f.pos[0], f.pos[1], f.pos[2], 0, f.size * (1 - k * 0.5)), c[0] * fade, c[1] * fade, c[2] * fade, 0);
          break;
        case 'ball': {
          const r = f.r0 + (f.r1 - f.r0) * Math.sqrt(k);
          M.glowBall.push(compose(TMP, f.pos[0], f.pos[1], f.pos[2], 0, r), c[0] * fade * 0.5, c[1] * fade * 0.5, c[2] * fade * 0.5, 0);
          break;
        }
        case 'shock': {
          const r = f.r0 + (f.r1 - f.r0) * Math.sqrt(k);
          M.flatRing.push(compose(TMP, f.pos[0], f.pos[1] + 0.3, f.pos[2], 0, r, 1, r), c[0] * fade * 0.7, c[1] * fade * 0.7, c[2] * fade * 0.7, 0);
          compose(TMP, f.pos[0], f.pos[1] - 0.3, f.pos[2], 0, r, 1.2 * fade, r);
          M.ring.push(TMP, c[0] * fade * 0.25, c[1] * fade * 0.25, c[2] * fade * 0.25, 0);
          break;
        }
      }
    }
    this.fx = this.fx.filter((f) => f.age < f.life);
  }

  drawParticles(dt, cam, game) {
    const R = this.R;
    const list = this.parts;
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i];
      q.life -= dt;
      if (q.life <= 0) {
        list[i] = list[list.length - 1];
        list.pop();
        continue;
      }
      const d = Math.exp(-q.drag * dt);
      q.v[0] *= d; q.v[1] = q.v[1] * d - q.grav * dt; q.v[2] *= d;
      q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt;
      const k = q.life / q.max;
      const size = q.size * (q.end ? 1 + (1 - k) * q.end : 0.4 + k * 0.6);
      if (q.smoke) R.smoke.add(q.p[0], q.p[1], q.p[2], size, q.col[0], q.col[1], q.col[2], q.alpha * k);
      else R.glow.add(q.p[0], q.p[1], q.p[2], size, q.col[0], q.col[1], q.col[2], q.alpha * Math.min(1, k * 1.5));
    }
    // Poussière ambiante autour de la caméra
    const dc = game.biome.dust;
    const t = this.time;
    for (const m of this.motes) {
      const x = Math.floor((cam.pos[0] - m.o[0]) / 60) * 60 + m.o[0] + 30 + Math.sin(t * 0.3 + m.s) * 2;
      const z = Math.floor((cam.pos[2] - m.o[2]) / 60) * 60 + m.o[2] + 30 + Math.cos(t * 0.25 + m.s) * 2;
      const y = cam.pos[1] - 6 + ((m.o[1] + t * 0.4) % 20);
      R.glow.add(x, y, z, 0.12, dc[0], dc[1], dc[2], 0.35 + 0.25 * Math.sin(t * 2 + m.s));
    }
  }
}
