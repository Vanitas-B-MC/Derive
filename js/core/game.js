// Simulation complète d'une partie. Aucun accès au DOM ni à WebGL : testable dans Node.
import { makeRng } from './rng.js';
import { Terrain, PLAY } from './terrain.js';
import { biomeForStage } from './biomes.js';
import { ITEM, rollItem } from './items.js';
import { SURVIVORS, SLOTS, sanitizeLoadout } from './survivors.js';
import { ENEMIES, ELITES, ELITE_HP, ELITE_DMG } from './enemies.js';
import { Director } from './director.js';
import { updateEnemy } from './ai.js';
import { updateSkills, skillCooldown, SKILLS } from './skills.js';
import { clamp, norm, sub, add, scale, dist, distXZ, dot, len, angleDiff } from '../engine/math.js';

export const DIFFICULTIES = {
  brise: { id: 'brise', name: 'Brise', value: 1, color: '#7ad0a0', desc: 'Pour découvrir le jeu. La difficulté monte lentement et tu régénères plus vite.' },
  tempete: { id: 'tempete', name: 'Tempête', value: 2, color: '#f0c050', desc: 'L\'expérience prévue. Le temps joue contre toi.' },
  ouragan: { id: 'ouragan', name: 'Ouragan', value: 3, color: '#f05a4a', desc: 'Pour les vétérans. Ta régénération est réduite et chaque minute compte.' },
};

export const DIFF_LABELS = ['Calme', 'Brise', 'Vent', 'Rafales', 'Tempête', 'Ouragan', 'Cataclysme', 'Fin du monde'];
export const FINAL_STAGE = 5;
export const GRAVITY = 32;
export const BEACON_TIME = 75;
export const BEACON_RADIUS = 30;

let UID = 1;

export function segSphere(a, b, c, r) {
  // Premier point d'entrée du segment [a,b] dans la sphère (c, r) : t dans [0,1], ou -1.
  const d = sub(b, a);
  const f = sub(a, c);
  const A = dot(d, d);
  const B = 2 * dot(f, d);
  const C = dot(f, f) - r * r;
  if (C <= 0) return 0;
  if (A < 1e-9) return -1;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return -1;
  const t = (-B - Math.sqrt(disc)) / (2 * A);
  return t >= 0 && t <= 1 ? t : -1;
}

export class Game {
  constructor({ survivor = 'vigie', difficulty = 'tempete', seed = Math.floor(Math.random() * 1e9), loadout = null } = {}) {
    this.seed = seed;
    this.rnd = makeRng(seed);
    this.surv = SURVIVORS[survivor];
    this.loadout = sanitizeLoadout(survivor, loadout || {});
    this.queue = [];
    this.zones = [];
    this.diff = DIFFICULTIES[difficulty];
    this.time = 0;
    this.stage = 0;
    this.events = [];
    this.over = null;
    this.stats = { kills: 0, elites: 0, bosses: 0, damage: 0, taken: 0, gold: 0, chests: 0, items: 0, maxHit: 0, killedBy: null };
    this.player = this.makePlayer();
    this.director = new Director(this);
    this.cam = { pos: [0, 0, 0], dir: [0, 0, 1], pivot: [0, 0, 0] };
    this.aim = { point: [0, 0, 0], enemy: null };
    this.nextStage();
  }

  emit(t, data = {}) {
    data.t = t;
    this.events.push(data);
    if (this.events.length > 2000) this.events.splice(0, 1000);
  }

  // ------------------------------------------------------------------ difficulté
  get coeff() {
    return (1 + 0.0506 * this.diff.value * (this.time / 60)) * Math.pow(1.15, this.stage - 1);
  }

  get enemyLevel() {
    return Math.max(1, Math.floor(1 + (this.coeff - 1) / 0.33));
  }

  get diffLabel() {
    const x = (this.coeff - 1) / 0.5;
    const i = clamp(Math.floor(x), 0, DIFF_LABELS.length - 1);
    return { index: i, name: DIFF_LABELS[i], progress: i === DIFF_LABELS.length - 1 ? 1 : x - Math.floor(x) };
  }

  cost(base) {
    return Math.round(base * Math.pow(this.coeff, 1.25));
  }

  // ------------------------------------------------------------------ joueur
  makePlayer() {
    const s = this.surv;
    const p = {
      pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, pitch: 0, grounded: true, jumpsLeft: 0,
      level: 1, xp: 0, gold: 0, items: {}, order: [],
      hp: s.hp, maxHp: s.hp, shield: 0, shieldMax: 0, lastHurt: -99,
      skills: Object.fromEntries(SLOTS.map((k) => {
        const n = SKILLS[this.loadout[k]].charges || 1;
        return [k, { cd: 0, charges: n, max: n }];
      })),
      motion: null, grapple: null, evisc: null, act: null, overT: 0, sprintLock: 0, busyT: 0, invuln: 0, armorBonus: 0, galvan: 0, slow: 0, burns: [], fireTimer: 0, hand: 0,
      firing: 0, sprint: false, sprinting: false, hits: 0, alive: true, deadTime: 0,
      couronneT: 0, droneT: 0, bladeAngle: 0, bladeHits: new Map(), leap: null, lastPos: [0, 0, 0],
    };
    this.player = p;
    this.recalc();
    p.hp = p.maxHp;
    return p;
  }

  count(id) {
    return this.player.items[id] || 0;
  }

  recalc() {
    const p = this.player, s = this.surv, c = (id) => p.items[id] || 0;
    const lv = p.level - 1;
    const oldMax = p.maxHp;
    p.maxHp = s.hp + s.hpLvl * lv + 25 * c('ration');
    if (oldMax && p.hp > 0) p.hp = Math.min(p.maxHp, p.hp + Math.max(0, p.maxHp - oldMax));
    p.shieldMax = p.maxHp * 0.08 * c('cellule');
    p.shield = Math.min(p.shield, p.shieldMax);
    p.damage = s.dmg + s.dmgLvl * lv;
    p.crit = 0.01 + 0.1 * c('lentille') + (c('oeil') ? 0.05 : 0);
    p.critMult = c('oeil') ? 2 + c('oeil') : 2;
    const regenMul = this.diff.value === 1 ? 1.5 : this.diff.value === 3 ? 0.6 : 1;
    p.regen = (s.regen + s.regenLvl * lv + 1.6 * c('mousse')) * regenMul;
    p.armor = s.armor + 15 * c('plaque');
    p.jumps = 1 + c('plume');
    p.cdMul = Math.pow(0.85, c('sablier'));
    for (const k of SLOTS) {
      const sk = p.skills[k];
      sk.max = (SKILLS[this.loadout[k]].charges || 1) + (k === 'utility' ? c('propulseur') : 0);
      sk.charges = Math.min(sk.charges, sk.max);
    }
  }

  skillDef(slot) {
    return SKILLS[this.loadout[slot]];
  }

  // Exécute fn après un délai (en temps de jeu).
  later(t, fn) {
    this.queue.push({ t, fn });
  }

  get attackSpeed() {
    const p = this.player;
    const rage = p.hp < p.maxHp * 0.5 ? 0.4 * this.count('rage') : 0;
    return 1 + 0.15 * this.count('gachette') + rage + (p.overT > 0 ? 0.6 : 0);
  }

  get moveSpeed() {
    const p = this.player;
    let m = 1 + 0.14 * this.count('semelles');
    if (p.galvan > 0) m += 0.35;
    if (p.hp < p.maxHp * 0.5 && this.count('rage')) m += 0.2;
    if (p.slow > 0) m *= 0.6;
    return this.surv.speed * m;
  }

  addItem(id, silent = false) {
    const p = this.player;
    if (!p.items[id]) p.order.push(id);
    p.items[id] = (p.items[id] || 0) + 1;
    this.stats.items++;
    this.recalc();
    if (id === 'propulseur') p.skills.utility.charges++;
    if (!silent) this.emit('item', { id, count: p.items[id] });
  }

  removeItem(id) {
    const p = this.player;
    if (!p.items[id]) return;
    p.items[id]--;
    if (!p.items[id]) {
      delete p.items[id];
      p.order = p.order.filter((x) => x !== id);
    }
    this.recalc();
  }

  xpNeed(level = this.player.level) {
    return Math.round(22 * Math.pow(1.48, level - 1));
  }

  giveXp(n) {
    const p = this.player;
    p.xp += n;
    let up = false;
    while (p.xp >= this.xpNeed()) {
      p.xp -= this.xpNeed();
      p.level++;
      up = true;
    }
    if (up) {
      const before = p.maxHp;
      this.recalc();
      p.hp = Math.min(p.maxHp, p.hp + (p.maxHp - before));
      this.emit('levelup', { level: p.level, pos: [...p.pos] });
    }
  }

  giveGold(n, pos = null) {
    const amount = Math.max(1, Math.round(n * (1 + 0.2 * this.count('piece'))));
    this.player.gold += amount;
    this.stats.gold += amount;
    this.emit('gold', { n: amount, pos });
  }

  heal(n, silent = false) {
    const p = this.player;
    if (!p.alive || n <= 0) return;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + n);
    if (!silent && p.hp - before >= 1) this.emit('heal', { n: p.hp - before, pos: [p.pos[0], p.pos[1] + 2.2, p.pos[2]] });
  }

  hurtPlayer(amount, source = null, opts = {}) {
    const p = this.player;
    if (!p.alive || p.invuln > 0 || this.over || (p.motion && p.motion.invuln > 0) || p.evisc) return 0;
    const armor = p.armor + p.armorBonus + (p.overT > 0 ? 50 : 0);
    let dmg = armor >= 0 ? amount * (100 / (100 + armor)) : amount * (2 - 100 / (100 - armor));
    dmg = Math.max(1, dmg);
    let rest = dmg;
    if (p.shield > 0) {
      const s = Math.min(p.shield, rest);
      p.shield -= s;
      rest -= s;
    }
    p.hp -= rest;
    p.lastHurt = this.time;
    this.stats.taken += dmg;
    this.emit('hurt', { n: dmg, pos: [p.pos[0], p.pos[1] + 2, p.pos[2]], from: source ? [...source.pos] : null });
    if (source && source.elite && !opts.noElite) this.applyElite(source.elite, source);
    if (p.hp <= 0) this.playerDies(source);
    return dmg;
  }

  applyElite(kind, e) {
    const p = this.player;
    if (kind === 'ardent') p.burns.push({ t: 3, dps: e.dmg * 0.25, src: e.def.name });
    if (kind === 'givre') p.slow = 2;
    if (kind === 'orage') this.hazard([p.pos[0], p.pos[1], p.pos[2]], 3.2, 0.9, e.dmg * 0.9, 'foudre', e);
  }

  playerDies(source) {
    const p = this.player;
    if (this.count('phenix')) {
      this.removeItem('phenix');
      p.hp = p.maxHp;
      p.shield = p.shieldMax;
      p.invuln = 2.5;
      this.emit('revive', { pos: [...p.pos] });
      this.explode([...p.pos], 14, 5, { depth: 1, color: [1, 0.7, 0.2], noProc: true });
      return;
    }
    p.hp = 0;
    p.alive = false;
    this.stats.killedBy = source ? source.def.name + (source.elite ? ' ' + ELITES[source.elite].name.toLowerCase() : '') : 'les éléments';
    this.emit('death', { pos: [...p.pos] });
    this.over = { win: false, time: this.time };
  }

  // ------------------------------------------------------------------ étapes
  nextStage() {
    this.stage++;
    this.stageTime = 0;
    this.biome = biomeForStage(this.stage);
    this.terrain = new Terrain(this.biome, (this.seed % 100000) + this.stage * 1013);
    this.colliders = this.terrain.colliders();
    this.enemies = [];
    this.projs = [];
    this.hazards = [];
    this.waves = [];
    this.pickups = [];
    this.inters = [];
    this.beacon = null;
    const T = this.terrain;
    const rnd = this.rnd;

    // Balise, loin du point d'arrivée
    let bp = T.randomFree(6, 0.06, 2000) || T.randomFree(4, 0.2, 2000) || { x: 0, z: 0, y: T.height(0, 0) };
    T.spots.push({ x: bp.x, z: bp.z, r: 6 });
    this.beacon = { x: bp.x, y: bp.y, z: bp.z, state: 'idle', charge: 0, bosses: [], radius: BEACON_RADIUS, found: false };

    let sp = null;
    for (let k = 0; k < 40 && !sp; k++) {
      const c = T.randomFree(2, 0.1, 50);
      if (c && Math.hypot(c.x - bp.x, c.z - bp.z) > 110) sp = c;
    }
    if (!sp) sp = T.randomFree(2, 0.2, 500) || { x: 0, z: 0, y: T.height(0, 0) };
    T.spots.push({ x: sp.x, z: sp.z, r: 8 });
    const p = this.player;
    p.pos = [sp.x, sp.y + 12, sp.z];
    p.vel = [0, -4, 0];
    p.yaw = Math.atan2(bp.x - sp.x, bp.z - sp.z) + rnd.range(-1, 1);
    p.pitch = -0.1;
    p.motion = null;
    p.grapple = null;
    p.evisc = null;
    p.leap = null;
    this.queue = [];
    this.zones = [];
    p.invuln = 3;

    const place = (type, n, r) => {
      for (let i = 0; i < n; i++) {
        const q = T.randomFree(r, 0.12, 300);
        if (!q) continue;
        T.spots.push({ x: q.x, z: q.z, r });
        this.inters.push({ id: UID++, type, x: q.x, y: q.y, z: q.z, yaw: rnd() * Math.PI * 2, used: false, uses: 0, mult: 1, open: 0 });
      }
    };
    place('petit', 15, 2.5);
    place('grand', 3, 3);
    place('autel', 3, 3);
    place('baril', 9, 1.5);
    this.director.resetStage();
    this.emit('stage', { stage: this.stage, biome: this.biome });
  }

  interCost(it) {
    if (it.type === 'petit') return this.cost(25);
    if (it.type === 'grand') return this.cost(50);
    if (it.type === 'autel') return Math.round(this.cost(17) * it.mult);
    return 0;
  }

  interLabel(it) {
    switch (it.type) {
      case 'petit': return 'Ouvrir le coffre';
      case 'grand': return 'Ouvrir le grand coffre';
      case 'autel': return 'Tenter sa chance à l\'autel';
      case 'baril': return 'Fouiller le baril';
      case 'balise':
        if (this.beacon.state === 'idle') return 'Activer la balise';
        if (this.beacon.state === 'ready') return this.stage >= FINAL_STAGE && !this.looped ? 'Quitter la planète' : 'Partir vers la planète suivante';
        return null;
    }
    return null;
  }

  // Objet interactif le plus proche à portée.
  nearInteractable() {
    const p = this.player;
    let best = null, bd = 3.6;
    for (const it of this.inters) {
      if (it.used) continue;
      const d = Math.hypot(it.x - p.pos[0], it.z - p.pos[2]);
      if (d < bd && Math.abs(it.y - p.pos[1]) < 3) { bd = d; best = it; }
    }
    const b = this.beacon;
    if (b && (b.state === 'idle' || b.state === 'ready')) {
      const d = Math.hypot(b.x - p.pos[0], b.z - p.pos[2]);
      if (d < 4.5 && d < bd + 1) best = { type: 'balise', x: b.x, y: b.y, z: b.z };
    }
    return best;
  }

  interact() {
    const it = this.nearInteractable();
    if (!it) return false;
    const p = this.player;
    if (it.type === 'balise') return this.useBeacon();
    const cost = this.interCost(it);
    if (p.gold < cost) {
      this.emit('nogold');
      return false;
    }
    p.gold -= cost;
    const origin = [it.x, it.y + 1.2, it.z];
    if (it.type === 'petit' || it.type === 'grand') {
      it.used = true;
      this.stats.chests++;
      this.dropItem(rollItem(this.rnd, it.type), origin);
      this.emit('chest', { pos: origin, big: it.type === 'grand' });
    } else if (it.type === 'autel') {
      it.uses++;
      it.mult *= 1.45;
      if (this.rnd() < 0.5) {
        it.wins = (it.wins || 0) + 1;
        this.dropItem(rollItem(this.rnd, 'autel'), [it.x, it.y + 2.5, it.z]);
        this.emit('autel', { pos: origin, win: true });
        if (it.wins >= 2) it.used = true;
      } else {
        this.emit('autel', { pos: origin, win: false });
      }
    } else if (it.type === 'baril') {
      it.used = true;
      this.giveGold(14 * this.coeff, origin);
      this.giveXp(4 * this.coeff);
      this.emit('baril', { pos: origin });
    }
    return true;
  }

  useBeacon() {
    const b = this.beacon;
    if (b.state === 'idle') {
      b.state = 'charging';
      b.found = true;
      const bosses = this.stage % FINAL_STAGE === 0 ? ['colosse', 'mere'] : this.stage % 2 === 1 ? ['colosse'] : ['mere'];
      const hpMul = bosses.length > 1 ? 0.75 : 1;
      bosses.forEach((id, i) => {
        const a = this.rnd() * Math.PI * 2 + i * Math.PI;
        const x = b.x + Math.cos(a) * 18, z = b.z + Math.sin(a) * 18;
        const e = this.spawnEnemy(id, x, z, this.stage >= 6 ? this.rnd.pick(['ardent', 'givre', 'orage']) : null);
        e.maxHp *= hpMul;
        e.hp = e.maxHp;
        b.bosses.push(e);
      });
      this.emit('beacon', { phase: 'start', bosses: bosses.map((id) => ENEMIES[id].name) });
      this.director.burst(60 + 30 * this.stage);
      return true;
    }
    if (b.state === 'ready') {
      if (this.stage >= FINAL_STAGE && !this.looped) {
        this.over = { win: true, time: this.time };
        this.emit('victory');
        return true;
      }
      this.emit('travel');
      this.nextStage();
      return true;
    }
    return false;
  }

  // Après la victoire, on peut continuer : la boucle recommence plus difficile.
  continueLoop() {
    this.looped = true;
    this.over = null;
    this.nextStage();
  }

  dropItem(id, pos) {
    const a = this.rnd() * Math.PI * 2;
    this.pickups.push({
      id: UID++, item: id, pos: [...pos], vel: [Math.cos(a) * 3, 9, Math.sin(a) * 3], age: 0, landed: false,
    });
  }

  // ------------------------------------------------------------------ ennemis
  spawnEnemy(defId, x, z, elite = null) {
    const def = ENEMIES[defId];
    const lvl = this.enemyLevel;
    const T = this.terrain;
    let hp = def.hp * (1 + 0.3 * (lvl - 1));
    let dmg = def.dmg * (1 + 0.2 * (lvl - 1));
    if (elite) {
      hp *= ELITE_HP;
      dmg *= ELITE_DMG;
    }
    const gy = T.height(x, z);
    const e = {
      id: UID++, def, elite, level: lvl,
      pos: [x, def.flying ? gy + 9 + this.rnd() * 4 : gy, z], vel: [0, 0, 0], kb: [0, 0, 0], vy: 0, air: false,
      yaw: this.rnd() * Math.PI * 2, hp, maxHp: hp, dmg, state: 'chase', timer: 0, cd: 1 + this.rnd() * 1.5,
      stun: 0, dots: [], flash: 0, anim: this.rnd() * 10, alive: true, age: 0, phase: 0, strafe: this.rnd() < 0.5 ? 1 : -1,
      hitMemo: 0,
    };
    this.enemies.push(e);
    this.emit('spawn', { pos: [...e.pos], boss: !!def.boss, id: def.id });
    if (def.boss) this.emit('boss', { name: def.name, title: def.title });
    return e;
  }

  enemyCenter(e) {
    return [e.pos[0], e.pos[1] + e.def.hitY, e.pos[2]];
  }

  // Dégâts infligés par le joueur. coeff est relatif aux dégâts de base du joueur.
  damageEnemy(e, coeff, o = {}) {
    if (!e.alive) return 0;
    const p = this.player;
    let dmg = o.flat ?? p.damage * coeff;
    if (!o.flat) {
      if (e.hp > e.maxHp * 0.9 && this.count('belier')) dmg *= 1 + 0.75 * this.count('belier');
      if (this.count('viseur') && distXZ(p.pos, e.pos) > 20) dmg *= 1 + 0.15 * this.count('viseur');
    }
    let crit = false;
    if (!o.noCrit && this.rnd() < p.crit) {
      crit = true;
      dmg *= p.critMult;
    }
    e.hp -= dmg;
    e.flash = 0.12;
    this.stats.damage += dmg;
    if (dmg > this.stats.maxHit) this.stats.maxHit = dmg;
    const at = o.pos || this.enemyCenter(e);
    this.emit('dmg', { n: dmg, pos: [at[0], at[1] + 0.6, at[2]], crit, kind: o.kind || 'hit', dot: !!o.dot });
    if (o.kb && !e.def.boss) {
      const m = e.def.id === 'brute' ? 0.35 : 1;
      e.kb[0] += o.kb[0] * m;
      e.kb[2] += o.kb[2] * m;
      if (o.kb[1] && !e.def.flying) {
        e.vy = Math.max(e.vy, o.kb[1] * m);
        e.air = true;
      }
    }
    if (o.stun && !e.def.boss) e.stun = Math.max(e.stun, o.stun);
    // Effets d'objets au contact (seulement pour les coups directs)
    const proc = o.proc ?? 1;
    if (!o.depth && proc > 0 && !o.dot) this.onHitProcs(e, dmg, proc, at);
    if (e.hp <= 0) this.killEnemy(e);
    return dmg;
  }

  onHitProcs(e, dmg, proc, at) {
    const p = this.player;
    const c = (id) => this.count(id);
    if (c('sangsue')) this.heal(c('sangsue') * proc, true);
    if (c('epine') && this.rnd() < 0.1 * c('epine') * proc) {
      e.dots.push({ kind: 'bleed', per: p.damage * 0.8, ticks: 3, next: 1 });
      this.emit('bleed', { pos: at });
    }
    if (c('bobine') && this.rnd() < 0.25 * proc) this.chainLightning(e, 3 + 2 * (c('bobine') - 1), 0.8);
    if (c('roquette') && this.rnd() < 0.1 * c('roquette') * proc) {
      const from = [p.pos[0], p.pos[1] + 2.4, p.pos[2]];
      this.projs.push({
        team: 'p', kind: 'roquette', pos: from, vel: [0, 22, 0], radius: 0.6, life: 4, grav: 0,
        coeff: 3, proc: 0, depth: 1, homing: e, speed: 34, explode: 3.5,
      });
      this.emit('rocket', { pos: from });
    }
    if (c('noyau')) {
      p.hits++;
      if (p.hits % 10 === 0) {
        this.explode(at, 12, 6 + 3 * (c('noyau') - 1), { depth: 1, color: [1, 0.4, 0.9], big: true });
      }
    }
  }

  chainLightning(from, bounces, coeff) {
    const hit = new Set([from]);
    let cur = from;
    for (let i = 0; i < bounces; i++) {
      let best = null, bd = 18;
      for (const e of this.enemies) {
        if (!e.alive || hit.has(e)) continue;
        const d = dist(e.pos, cur.pos);
        if (d < bd) { bd = d; best = e; }
      }
      if (!best) break;
      hit.add(best);
      this.emit('lightning', { from: this.enemyCenter(cur), to: this.enemyCenter(best) });
      this.damageEnemy(best, coeff, { depth: 1, proc: 0, kind: 'elec' });
      cur = best;
    }
  }

  killEnemy(e) {
    if (!e.alive) return;
    e.alive = false;
    const p = this.player;
    const def = e.def;
    this.stats.kills++;
    if (e.elite) this.stats.elites++;
    const pos = this.enemyCenter(e);
    const value = (def.boss ? 300 : def.cost) * (e.elite ? 4 : 1);
    this.giveGold(value * 0.55 * this.coeff, pos);
    this.giveXp(value * 0.8 * this.coeff);
    this.emit('kill', { pos, id: def.id, elite: e.elite, boss: !!def.boss, size: def.radius, body: { def, elite: e.elite, pos: [...e.pos], yaw: e.yaw, kb: [...e.kb], air: e.air || !!def.flying, anim: e.anim } });
    const c = (id) => this.count(id);
    if (c('meche')) {
      this.explode(pos, 7 + 2.5 * (c('meche') - 1), 1.5, { depth: 1, burn: true, color: [1, 0.5, 0.15] });
    }
    if (c('cristal')) this.heal(8 + 6 * (c('cristal') - 1) + p.maxHp * 0.02);
    if (c('galvan')) p.galvan = 1.5 + 1 * (c('galvan') - 1);
    if (e.elite === 'givre') this.hazard([e.pos[0], this.terrain.height(e.pos[0], e.pos[2]), e.pos[2]], 6, 1.3, e.dmg * 1.4, 'givre', e);
    if (e.elite && !def.boss && this.rnd() < 0.08) this.dropItem(rollItem(this.rnd, 'elite'), pos);
    if (def.boss) {
      this.stats.bosses++;
      const n = this.stage % FINAL_STAGE === 0 ? 1 : 1;
      for (let i = 0; i < n; i++) this.dropItem(rollItem(this.rnd, 'boss'), [pos[0], pos[1] + 2, pos[2]]);
      this.emit('bossdown', { name: def.name, pos });
    }
  }

  explode(pos, radius, coeff, o = {}) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const c = this.enemyCenter(e);
      const d = dist(c, pos);
      if (d > radius + e.def.hitR) continue;
      const dir = norm([c[0] - pos[0], 0, c[2] - pos[2]]);
      this.damageEnemy(e, coeff, {
        depth: o.depth, proc: o.proc ?? 1, kind: o.kind || 'boom',
        kb: o.kb ? [dir[0] * o.kb, o.lift || 0, dir[2] * o.kb] : null, stun: o.stun,
      });
      if (o.burn && e.alive) e.dots.push({ kind: 'burn', per: this.player.damage * 0.5, ticks: 3, next: 1 });
    }
    this.emit('explosion', { pos: [...pos], r: radius, color: o.color || [1, 0.6, 0.2], big: !!o.big });
  }

  // Zone de danger annoncée (cercle d'alerte puis impact).
  hazard(pos, radius, delay, dmg, kind, src) {
    this.hazards.push({ pos: [...pos], radius, delay, t: 0, dmg, kind, src });
    this.emit('warn', { pos: [...pos], r: radius, kind });
  }

  // Onde de choc au sol : se saute.
  shockwave(pos, maxR, speed, dmg, src) {
    this.waves.push({ pos: [...pos], r: 0.5, maxR, speed, dmg, src, hit: false });
    this.emit('slam', { pos: [...pos], r: maxR });
  }

  enemyShot(e, from, dir, speed, dmg, kind = 'orb', radius = 0.5, grav = 0) {
    e.atkT = this.time;
    this.projs.push({
      team: 'e', kind, pos: [...from], vel: scale(norm(dir), speed), radius, life: 6, grav, dmg, src: e,
    });
    this.emit('eshot', { pos: [...from], kind });
  }

  // ------------------------------------------------------------------ boucle
  update(dt, input) {
    if (this.over) return;
    this.time += dt;
    this.stageTime += dt;
    const p = this.player;
    this.updatePlayer(dt, input);
    if (this.over) return;
    this.runQueue(dt);
    updateSkills(this, dt, input);
    this.updateItems(dt);
    this.updateZones(dt);
    this.director.update(dt);
    for (const e of this.enemies) if (e.alive) this.updateEnemyCommon(e, dt);
    this.separate();
    this.updateProjectiles(dt);
    this.updateHazards(dt);
    this.updatePickups(dt);
    this.updateBeacon(dt);
    if (input.interact) this.interact();
    this.enemies = this.enemies.filter((e) => e.alive);
    p.lastPos = [...p.pos];
  }

  updatePlayer(dt, input) {
    const p = this.player;
    const T = this.terrain;
    // Visée
    p.yaw = input.yaw ?? p.yaw;
    p.pitch = clamp(input.pitch ?? p.pitch, -1.25, 1.1);
    const fwd = [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
    const right = [-Math.cos(p.yaw), 0, Math.sin(p.yaw)];
    // Statuts
    p.invuln = Math.max(0, p.invuln - dt);
    p.galvan = Math.max(0, p.galvan - dt);
    p.slow = Math.max(0, p.slow - dt);
    p.firing = Math.max(0, p.firing - dt);
    for (const b of p.burns) {
      b.t -= dt;
      p.hp -= b.dps * dt;
      p.lastHurt = this.time;
      if (p.hp <= 0) {
        this.playerDies({ def: { name: b.src }, elite: 'ardent', pos: p.pos });
        if (!p.alive) return;
      }
    }
    p.burns = p.burns.filter((b) => b.t > 0);
    // Régénération et bouclier
    if (p.alive) {
      p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
      if (this.time - p.lastHurt > 7 && p.shield < p.shieldMax) p.shield = Math.min(p.shieldMax, p.shield + p.shieldMax * dt * 0.5);
    }

    // Déplacement : contrôle au sol vif, élan conservé en l'air et après les compétences
    p.overT = Math.max(0, p.overT - dt);
    p.sprintLock = Math.max(0, p.sprintLock - dt);
    const mv = input.move || [0, 0];
    let wish = add(scale(fwd, mv[1]), scale(right, mv[0]));
    const wl = len(wish);
    if (wl > 1) wish = scale(wish, 1 / wl);
    const moving = wl > 0.1;
    p.sprinting = !!input.sprint && moving && (mv[1] > 0.3 || p.sprintLock > 0) && p.firing <= 0;
    let speed = this.moveSpeed * (p.sprinting ? 1.45 : 1);
    if (T.waterLevel !== null && p.pos[1] < T.waterLevel + 0.3) speed *= 0.85;

    if (p.evisc) {
      this.updateEvisc(dt);
      if (!p.alive) return;
    } else if (p.motion) {
      this.updateMotion(dt, input, wish);
    } else if (p.grapple) {
      this.updateGrapple(dt, input);
    } else {
      const tx = wish[0] * speed, tz = wish[2] * speed;
      const cur = Math.hypot(p.vel[0], p.vel[2]);
      if (p.grounded) {
        // au-dessus de la vitesse normale (après un élan) : on ralentit progressivement
        const acc = cur > speed + 0.5 ? 34 : 75;
        const dx = tx - p.vel[0], dz = tz - p.vel[2];
        const dl = Math.hypot(dx, dz);
        const step = Math.min(dl, acc * dt);
        if (dl > 1e-5) { p.vel[0] += (dx / dl) * step; p.vel[2] += (dz / dl) * step; }
      } else {
        // en l'air : on peut orienter sa course sans perdre l'élan acquis
        const cap = Math.max(cur, speed);
        p.vel[0] += wish[0] * 24 * dt;
        p.vel[2] += wish[2] * 24 * dt;
        if (!moving) {
          const k = Math.exp(-0.6 * dt);
          p.vel[0] *= k; p.vel[2] *= k;
        }
        const nl = Math.hypot(p.vel[0], p.vel[2]);
        if (nl > cap) { p.vel[0] *= cap / nl; p.vel[2] *= cap / nl; }
      }
    }

    // Saut
    if (input.jump && p.grapple) {
      // lâcher le grappin en sautant : petite impulsion vers le haut
      p.grapple = null;
      p.vel[1] = Math.max(p.vel[1] + 6, 8);
      this.emit('jump', { pos: [...p.pos], air: true });
    } else if (input.jump && p.motion && p.motion.jumpCancel) {
      // saut pendant une glissade : on garde toute la vitesse
      const sp = Math.hypot(p.vel[0], p.vel[2]);
      this.endMotion(sp);
      p.vel[1] = this.surv.jump;
      p.grounded = false;
      this.emit('jump', { pos: [...p.pos] });
    } else if (input.jump && !p.leap && !p.evisc && !(p.motion && p.motion.fly)) {
      if (p.grounded) {
        p.vel[1] = this.surv.jump;
        p.grounded = false;
        p.jumpsLeft = p.jumps - 1;
        this.emit('jump', { pos: [...p.pos] });
      } else if (p.jumpsLeft > 0) {
        p.jumpsLeft--;
        p.vel[1] = this.surv.jump * 0.92;
        this.emit('jump', { pos: [...p.pos], air: true });
      }
    }
    const gmul = p.evisc ? 0 : p.motion ? (p.motion.fly ? 0 : p.motion.gravity ?? 1) : p.grapple ? 0.35 : p.leap && p.vel[1] < 0 ? 1.8 : 1;
    p.vel[1] -= GRAVITY * dt * gmul;
    if (p.vel[1] < -45) p.vel[1] = -45;

    const nx = p.pos[0] + p.vel[0] * dt;
    const nz = p.pos[2] + p.vel[2] * dt;
    // Pentes trop raides : on glisse au lieu de grimper
    const gNow = T.height(p.pos[0], p.pos[2]);
    const gNext = T.height(nx, nz);
    const climb = (gNext - gNow) / Math.max(1e-4, Math.hypot(nx - p.pos[0], nz - p.pos[2]));
    if (p.grounded && climb > 1.6 && gNext > p.pos[1] + 0.6) {
      // bloque la composante qui monte
      const n = T.normal(nx, nz);
      const hl = Math.hypot(n[0], n[2]) || 1;
      const nn = [n[0] / hl, 0, n[2] / hl];
      const into = p.vel[0] * nn[0] + p.vel[2] * nn[2];
      if (into < 0) {
        p.vel[0] -= into * nn[0];
        p.vel[2] -= into * nn[2];
      }
    } else {
      p.pos[0] = nx;
      p.pos[2] = nz;
    }
    p.pos[1] += p.vel[1] * dt;
    p.pos[0] = clamp(p.pos[0], -PLAY, PLAY);
    p.pos[2] = clamp(p.pos[2], -PLAY, PLAY);
    // Obstacles
    for (const c of this.colliders) {
      const dx = p.pos[0] - c.x, dz = p.pos[2] - c.z;
      const d = Math.hypot(dx, dz);
      const r = c.r + 0.5;
      if (d < r && p.pos[1] < c.top - 0.3) {
        const k = (r - d) / (d || 1);
        p.pos[0] += dx * k;
        p.pos[2] += dz * k;
      }
    }
    const g = T.height(p.pos[0], p.pos[2]);
    const wasAir = !p.grounded;
    if (p.pos[1] <= g) {
      p.pos[1] = g;
      if (p.vel[1] < 0) {
        if (wasAir && p.vel[1] < -14) this.emit('land', { pos: [...p.pos], v: -p.vel[1] });
        p.vel[1] = 0;
      }
      p.grounded = true;
      p.jumpsLeft = p.jumps - 1;
      if (p.leap) this.leapLand();
      if (p.motion && p.motion.fly && p.motion.dir[1] < -0.2) this.endMotion();
    } else {
      p.grounded = p.pos[1] - g < 0.08 && p.vel[1] <= 0;
      if (p.grounded) p.pos[1] = g;
    }

    this.updateCamera(input);
  }

  updateCamera(input) {
    const p = this.player;
    const T = this.terrain;
    const yaw = p.yaw, pitch = p.pitch;
    const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const right = [-Math.cos(yaw), 0, Math.sin(yaw)];
    const cs = this.surv.cam;
    const pivot = [p.pos[0] + right[0] * cs.side, p.pos[1] + cs.up, p.pos[2] + right[2] * cs.side];
    let distCam = input.camDist ?? cs.dist;
    // Évite que la caméra passe sous le terrain
    // Obstacles proches du trajet de la caméra
    const near = this.colliders.filter((c) => Math.abs(c.x - p.pos[0]) < c.r + 9 && Math.abs(c.z - p.pos[2]) < c.r + 9);
    for (let t = 0.5; t <= distCam; t += 0.25) {
      const x = pivot[0] - dir[0] * t, y = pivot[1] - dir[1] * t, z = pivot[2] - dir[2] * t;
      let blocked = y < T.height(x, z) + 0.4;
      for (const c of near) {
        if (blocked) break;
        const dx = x - c.x, dz = z - c.z;
        if (dx * dx + dz * dz < (c.r + 0.3) * (c.r + 0.3) && y < c.top) blocked = true;
      }
      if (blocked) { distCam = Math.max(0.8, t - 0.3); break; }
    }
    const pos = [pivot[0] - dir[0] * distCam, pivot[1] - dir[1] * distCam, pivot[2] - dir[2] * distCam];
    this.cam = { pos, dir, pivot, dist: distCam };
    // Point visé : ennemi ou terrain le plus proche le long du rayon caméra (au-delà du joueur)
    const minT = distCam + 0.5;
    let best = 160, enemy = null;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const c = this.enemyCenter(e);
      const oc = sub(pos, c);
      const b = dot(oc, dir);
      const cc = dot(oc, oc) - e.def.hitR * e.def.hitR;
      const disc = b * b - cc;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > minT && t < best) { best = t; enemy = e; }
    }
    const tg = T.raycast(pos, dir, best);
    if (tg < best && tg > minT) { best = tg; enemy = null; }
    this.aim = { point: [pos[0] + dir[0] * best, pos[1] + dir[1] * best, pos[2] + dir[2] * best], enemy, dist: best };
  }

  // Origine des tirs : à hauteur d'épaule.
  muzzle(side = 0) {
    const p = this.player;
    const fwd = [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
    const right = [-Math.cos(p.yaw), 0, Math.sin(p.yaw)];
    const s = side === 0 ? 0.35 : side;
    return [p.pos[0] + fwd[0] * 0.7 + right[0] * s, p.pos[1] + 1.45, p.pos[2] + fwd[2] * 0.7 + right[2] * s];
  }

  aimDirFrom(from) {
    return norm(sub(this.aim.point, from));
  }

  // Tir instantané (rayon) : renvoie la liste des ennemis touchés.
  hitscan(from, dir, range, o = {}) {
    const hits = [];
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const c = this.enemyCenter(e);
      const oc = sub(from, c);
      const b = dot(oc, dir);
      const cc = dot(oc, oc) - (e.def.hitR + (o.fat || 0)) ** 2;
      const disc = b * b - cc;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      const tt = t < 0 && cc < 0 ? 0 : t;
      if (tt >= 0 && tt <= range) hits.push({ e, t: tt });
    }
    hits.sort((a, b) => a.t - b.t);
    let end = range;
    const tg = this.terrain.raycast(from, dir, range);
    if (tg < end) end = tg;
    const list = [];
    for (const h of hits) {
      if (h.t > end) break;
      list.push(h);
      if (!o.pierce) { end = h.t; break; }
    }
    for (const h of list) {
      const at = [from[0] + dir[0] * h.t, from[1] + dir[1] * h.t, from[2] + dir[2] * h.t];
      this.damageEnemy(h.e, o.coeff ?? 1, { proc: o.proc, pos: at, kb: o.kb ? scale(dir, o.kb) : null, kind: o.kind, stun: o.stun });
    }
    const to = [from[0] + dir[0] * end, from[1] + dir[1] * end, from[2] + dir[2] * end];
    if (!o.noBeam) this.emit('beam', { from, to, kind: o.kind || 'beam', hit: list.length > 0 || tg <= range });
    return list;
  }

  firePlayerProjectile(from, dir, o) {
    this.projs.push({
      team: 'p', kind: o.kind || 'bullet', pos: [...from], vel: scale(dir, o.speed || 160), radius: o.radius || 0.25,
      life: (o.range || 120) / (o.speed || 160), grav: o.grav || 0, coeff: o.coeff, proc: o.proc ?? 1,
      pierce: !!o.pierce, hitSet: o.pierce || o.bounce ? new Set() : null, explode: o.explode || 0, kb: o.kb || 0, depth: o.depth || 0,
      homing: o.homing || null, speed: o.speed || 160, bounce: o.bounce || 0, homingNoRetarget: !!o.homing,
      start: [...from],
    });
  }

  // ------------------------------------------------------------------ compétences de mouvement
  startMotion(m) {
    const p = this.player;
    if (p.motion) this.endMotion();
    p.grapple = null;
    m.t = 0;
    m.dir = norm(m.dir);
    if (!m.fly) m.dir = norm([m.dir[0], 0, m.dir[2]]);
    m.hitSet = new Set();
    m.invuln = m.invuln || 0;
    if (m.armor) p.armorBonus = m.armor;
    p.motion = m;
    p.act = { name: m.kind, t: 0, dur: m.dur };
  }

  updateMotion(dt, input, wish) {
    const p = this.player;
    const m = p.motion;
    m.t += dt;
    m.invuln = Math.max(0, m.invuln - dt);
    if (m.steer) {
      // suit la caméra (charge)
      const want = Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw));
      const cur = Math.atan2(m.dir[0], m.dir[2]);
      const turn = Math.max(-m.steer * dt, Math.min(m.steer * dt, angleDiff(cur, want)));
      const a = cur + turn;
      m.dir = [Math.sin(a), 0, Math.cos(a)];
    }
    if (m.follow && len(wish) > 0.1) {
      const k = Math.min(1, m.follow * dt);
      m.dir = norm([m.dir[0] + (wish[0] - m.dir[0]) * k, 0, m.dir[2] + (wish[2] - m.dir[2]) * k]);
    }
    const k = Math.min(1, m.t / m.dur);
    const sp = m.speed + (m.speedEnd - m.speed) * k;
    p.vel[0] = m.dir[0] * sp;
    p.vel[2] = m.dir[2] * sp;
    if (m.fly) p.vel[1] = m.dir[1] * sp;
    if (m.hit) this.motionHits(m);
    if (p.motion === m && m.t >= m.dur) this.endMotion();
  }

  endMotion(exitSpeed = null) {
    const p = this.player;
    const m = p.motion;
    if (!m) return;
    p.motion = null;
    p.armorBonus = 0;
    const ex = exitSpeed ?? m.exit ?? 0;
    p.vel[0] = m.dir[0] * ex;
    p.vel[2] = m.dir[2] * ex;
    if (m.fly) p.vel[1] = m.dir[1] * ex * 0.6 + (m.dir[1] > 0.2 ? 3 : 0);
    if (m.onEnd) m.onEnd();
  }

  motionHits(m) {
    const p = this.player;
    const h = m.hit;
    const c0 = [p.pos[0], p.pos[1] + 1, p.pos[2]];
    for (const e of this.enemies) {
      if (!e.alive || m.hitSet.has(e)) continue;
      if (dist(this.enemyCenter(e), c0) > e.def.hitR + h.r) continue;
      m.hitSet.add(e);
      const big = e.def.boss || e.def.id === 'brute';
      this.damageEnemy(e, big && m.stopOnBig ? m.stopOnBig : h.coeff, {
        kb: [m.dir[0] * h.kb, h.lift || 0, m.dir[2] * h.kb], stun: h.stun, kind: 'smash',
      });
      this.emit('impact', { pos: this.enemyCenter(e), big });
      if (h.refresh && p.dashCombo) p.dashCombo.window = 1.0;
      if (big && m.stopOnBig) {
        this.emit('quake', { pos: [...p.pos], small: true });
        this.endMotion(0);
        p.vel[0] = -m.dir[0] * 6;
        p.vel[2] = -m.dir[2] * 6;
        p.vel[1] = 6;
        return;
      }
    }
  }

  updateGrapple(dt, input) {
    const p = this.player;
    const gr = p.grapple;
    gr.t += dt;
    if (gr.enemy) {
      if (!gr.enemy.alive) { p.grapple = null; return; }
      gr.anchor = this.enemyCenter(gr.enemy);
    }
    const c = [p.pos[0], p.pos[1] + 1, p.pos[2]];
    const d = sub(gr.anchor, c);
    const l = len(d);
    if (l < 3.2 || gr.t > 2.4 || (input.utilityHit && gr.t > 0.15)) {
      p.grapple = null;
      p.utilLock = 0.35;
      if (l < 3.2) p.vel[1] = Math.max(p.vel[1], 5);
      return;
    }
    const dir = scale(d, 1 / l);
    p.vel = add(p.vel, scale(dir, 75 * dt));
    // léger contrôle latéral
    const sp = len(p.vel);
    if (sp > 36) p.vel = scale(p.vel, 36 / sp);
    p.grounded = false;
  }

  updateEvisc(dt) {
    const p = this.player;
    const ev = p.evisc;
    ev.t += dt;
    ev.next -= dt;
    p.vel = [0, 0, 0];
    if (ev.next <= 0) {
      ev.next = 0.1 / Math.min(2, this.attackSpeed);
      const near = this.enemies.filter((e) => e.alive && dist(e.pos, ev.origin) < 26);
      if (!near.length) {
        ev.t = ev.dur;
      } else {
        const e = this.rnd.pick(near);
        const a = this.rnd() * Math.PI * 2;
        const r = e.def.radius + 1.2;
        const from = [...p.pos];
        p.pos = [e.pos[0] + Math.cos(a) * r, e.def.flying ? e.pos[1] - 1 : e.pos[1], e.pos[2] + Math.sin(a) * r];
        p.yaw = Math.atan2(e.pos[0] - p.pos[0], e.pos[2] - p.pos[2]);
        this.damageEnemy(e, 1.1, { proc: 1, kind: 'slash' });
        this.emit('eviscHit', { from, to: [...p.pos], at: this.enemyCenter(e) });
      }
    }
    if (ev.t >= ev.dur) {
      p.evisc = null;
      p.invuln = Math.max(p.invuln, 0.4);
      p.vel[1] = 4;
      this.emit('eviscEnd', { pos: [...p.pos] });
    }
  }

  runQueue(dt) {
    if (!this.queue.length) return;
    const due = [];
    for (const q of this.queue) {
      q.t -= dt;
      if (q.t <= 0) due.push(q);
    }
    if (!due.length) return;
    this.queue = this.queue.filter((q) => q.t > 0);
    if (this.player.alive) for (const q of due) q.fn();
  }

  // Zones posées par le joueur (pluie de flèches...)
  updateZones(dt) {
    for (const z of this.zones) {
      z.t += dt;
      z.next -= dt;
      for (const e of this.enemies) {
        if (e.alive && z.slow && distXZ(e.pos, z.pos) < z.r + e.def.radius) e.slowT = 0.3;
      }
      if (z.next <= 0 && z.t < z.dur) {
        z.next += z.tick;
        for (const e of this.enemies) {
          if (!e.alive || distXZ(e.pos, z.pos) > z.r + e.def.radius) continue;
          if (e.pos[1] - z.pos[1] > 14) continue;
          this.damageEnemy(e, z.coeff, { proc: 0.2, kind: 'arrow' });
        }
      }
    }
    this.zones = this.zones.filter((z) => z.t < z.dur);
  }

  leapLand() {
    const p = this.player;
    p.leap = null;
    p.act = { name: 'land', t: 0, dur: 0.4 };
    p.invuln = Math.max(p.invuln, 0.1);
    this.explode([p.pos[0], p.pos[1] + 0.5, p.pos[2]], 11, 9, { kb: 14, lift: 12, stun: 1, color: [0.5, 0.8, 1], big: true, kind: 'smash' });
    this.emit('quake', { pos: [...p.pos] });
  }

  // ------------------------------------------------------------------ objets passifs
  updateItems(dt) {
    const p = this.player;
    const c = (id) => this.count(id);
    if (c('couronne')) {
      p.couronneT -= dt;
      if (p.couronneT <= 0) {
        p.couronneT = 2;
        const near = this.enemies.filter((e) => e.alive && dist(e.pos, p.pos) < 25);
        if (near.length) {
          const e = this.rnd.pick(near);
          const c0 = this.enemyCenter(e);
          this.emit('strike', { pos: [c0[0], this.terrain.height(c0[0], c0[2]), c0[2]] });
          this.damageEnemy(e, 2 + (c('couronne') - 1), { depth: 1, proc: 0, kind: 'elec' });
        }
      }
    }
    if (c('drones')) {
      p.droneT -= dt;
      if (p.droneT <= 0) {
        const n = 3 + 2 * (c('drones') - 1);
        p.droneT = 1.0 / n * 1.4;
        p.droneIdx = ((p.droneIdx || 0) + 1) % n;
        let best = null, bd = 32;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const d = dist(e.pos, p.pos);
          if (d < bd) { bd = d; best = e; }
        }
        if (best) {
          const from = this.dronePos(p.droneIdx, n);
          const to = this.enemyCenter(best);
          this.emit('beam', { from, to, kind: 'drone', hit: true });
          this.damageEnemy(best, 0.6, { depth: 1, proc: 0, kind: 'drone' });
        }
      }
    }
    if (c('lames')) {
      const n = 2 + (c('lames') - 1);
      p.bladeAngle += dt * 4.2;
      for (const [id, t] of p.bladeHits) if (this.time > t) p.bladeHits.delete(id);
      for (let i = 0; i < n; i++) {
        const bp = this.bladePos(i, n);
        for (const e of this.enemies) {
          if (!e.alive || p.bladeHits.has(e.id)) continue;
          if (dist(bp, this.enemyCenter(e)) < e.def.hitR + 0.9) {
            p.bladeHits.set(e.id, this.time + 0.5);
            this.damageEnemy(e, 1, { depth: 1, proc: 0, kind: 'blade', pos: bp });
          }
        }
      }
    }
  }

  dronePos(i, n) {
    const p = this.player;
    const a = this.time * 1.3 + (i / n) * Math.PI * 2;
    return [p.pos[0] + Math.cos(a) * 1.4, p.pos[1] + 2.5 + Math.sin(this.time * 3 + i) * 0.2, p.pos[2] + Math.sin(a) * 1.4];
  }

  bladePos(i, n) {
    const p = this.player;
    const a = p.bladeAngle + (i / n) * Math.PI * 2;
    return [p.pos[0] + Math.cos(a) * 3.2, p.pos[1] + 1.1, p.pos[2] + Math.sin(a) * 3.2];
  }

  // ------------------------------------------------------------------ ennemis : commun
  updateEnemyCommon(e, dt) {
    e.age += dt;
    e.anim += dt;
    e.flash = Math.max(0, e.flash - dt);
    // Dégâts sur la durée
    for (const d of e.dots) {
      d.next -= dt;
      if (d.next <= 0 && d.ticks > 0) {
        d.next += 1;
        d.ticks--;
        this.damageEnemy(e, 0, { flat: d.per, noCrit: true, dot: true, kind: d.kind });
        if (!e.alive) return;
      }
    }
    e.dots = e.dots.filter((d) => d.ticks > 0);
    if (e.stun > 0) e.stun -= dt;
    else updateEnemy(this, e, dt);
    if (e.slowT > 0) {
      e.slowT -= dt;
      e.vel[0] *= 0.45; e.vel[2] *= 0.45;
    }
    if (!e.alive) return;
    const T = this.terrain;
    // Recul
    e.pos[0] += (e.vel[0] + e.kb[0]) * dt;
    e.pos[2] += (e.vel[2] + e.kb[2]) * dt;
    const damp = Math.exp(-6 * dt);
    e.kb[0] *= damp;
    e.kb[2] *= damp;
    e.pos[0] = clamp(e.pos[0], -PLAY, PLAY);
    e.pos[2] = clamp(e.pos[2], -PLAY, PLAY);
    const g = T.height(e.pos[0], e.pos[2]);
    if (e.def.flying) {
      if (e.pos[1] < g + 2) e.pos[1] = g + 2;
    } else if (e.air || e.pos[1] > g + 0.05) {
      e.vy -= GRAVITY * dt;
      e.pos[1] += e.vy * dt;
      if (e.pos[1] <= g) {
        e.pos[1] = g;
        e.vy = 0;
        e.air = false;
      }
    } else {
      e.pos[1] = g;
    }
    // Obstacles
    if (!e.def.flying) {
      for (const c of this.colliders) {
        const dx = e.pos[0] - c.x, dz = e.pos[2] - c.z;
        const r = c.r + e.def.radius * 0.8;
        if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
        const d = Math.hypot(dx, dz);
        if (d < r && e.pos[1] < c.top) {
          const k = (r - d) / (d || 1);
          e.pos[0] += dx * k;
          e.pos[2] += dz * k;
        }
      }
    }
  }

  separate() {
    const E = this.enemies;
    for (let i = 0; i < E.length; i++) {
      const a = E[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < E.length; j++) {
        const b = E[j];
        if (!b.alive || !!a.def.flying !== !!b.def.flying) continue;
        const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2];
        const r = (a.def.radius + b.def.radius) * 0.9;
        if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
        const d = Math.hypot(dx, dz);
        if (d < r && d > 1e-4) {
          const push = (r - d) * 0.5 / d;
          const wa = a.def.boss ? 0.1 : 1, wb = b.def.boss ? 0.1 : 1;
          a.pos[0] -= dx * push * wa; a.pos[2] -= dz * push * wa;
          b.pos[0] += dx * push * wb; b.pos[2] += dz * push * wb;
        }
      }
    }
    // Le joueur ne traverse pas les ennemis au sol
    const p = this.player;
    for (const e of E) {
      if (!e.alive || e.def.flying) continue;
      const dx = p.pos[0] - e.pos[0], dz = p.pos[2] - e.pos[2];
      const r = e.def.radius * 0.8 + 0.45;
      const d = Math.hypot(dx, dz);
      if (d < r && d > 1e-4 && p.pos[1] < e.pos[1] + e.def.height * 0.8) {
        p.pos[0] += (dx / d) * (r - d) * 0.6;
        p.pos[2] += (dz / d) * (r - d) * 0.6;
      }
    }
  }

  // ------------------------------------------------------------------ projectiles
  updateProjectiles(dt) {
    const T = this.terrain;
    const p = this.player;
    const pc = [p.pos[0], p.pos[1] + 1, p.pos[2]];
    for (const pr of this.projs) {
      if (pr.dead) continue;
      pr.life -= dt;
      if (pr.life <= 0) {
        if (pr.explode && pr.team === 'p') this.projExplode(pr, pr.pos);
        pr.dead = true;
        continue;
      }
      if (pr.homing) {
        const tgt = pr.homing.alive ? pr.homing : this.enemies.find((e) => e.alive && dist(e.pos, pr.pos) < 40);
        pr.homing = tgt || null;
        if (tgt) {
          const want = scale(norm(sub(this.enemyCenter(tgt), pr.pos)), pr.speed);
          const k = 1 - Math.exp(-5 * dt);
          pr.vel = add(pr.vel, scale(sub(want, pr.vel), k));
        }
      }
      pr.vel[1] -= pr.grav * dt;
      const a = pr.pos;
      const b = add(a, scale(pr.vel, dt));
      // Terrain
      const gb = T.height(b[0], b[2]);
      let tHit = 2, hitTerrain = false;
      if (b[1] < gb) {
        hitTerrain = true;
        const ga = T.height(a[0], a[2]);
        const da = a[1] - ga, db = b[1] - gb;
        tHit = da > 0 ? da / (da - db) : 0;
      }
      // Obstacles
      for (const c of this.colliders) {
        if (b[1] > c.top) continue;
        const dx = b[0] - c.x, dz = b[2] - c.z;
        if (dx * dx + dz * dz < c.r * c.r * 0.8) { hitTerrain = true; tHit = Math.min(tHit, 1); break; }
      }
      if (pr.team === 'p') {
        let consumed = false;
        for (const e of this.enemies) {
          if (!e.alive || (pr.hitSet && pr.hitSet.has(e))) continue;
          const t = segSphere(a, b, this.enemyCenter(e), e.def.hitR + pr.radius);
          if (t < 0 || t > tHit) continue;
          const at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
          if (pr.explode) {
            this.projExplode(pr, at);
            consumed = true;
            break;
          }
          this.damageEnemy(e, pr.coeff, {
            proc: pr.proc, pos: at, depth: pr.depth, kind: pr.kind,
            kb: pr.kb ? scale(norm(pr.vel), pr.kb) : null,
          });
          this.emit('hit', { pos: at, kind: pr.kind });
          if (pr.bounce > 0) {
            // ricochet vers l'ennemi suivant
            pr.hitSet.add(e);
            let next = null, nd = 22;
            for (const o of this.enemies) {
              if (!o.alive || pr.hitSet.has(o)) continue;
              const dd = dist(this.enemyCenter(o), at);
              if (dd < nd) { nd = dd; next = o; }
            }
            if (next) {
              pr.bounce--;
              pr.coeff *= 1.1;
              pr.homing = next;
              pr.pos = at;
              pr.vel = scale(norm(sub(this.enemyCenter(next), at)), pr.speed);
              pr.life = Math.max(pr.life, 1.5);
              pr.bounced = true;
              this.emit('bounce', { pos: at });
              break;
            }
            consumed = true; pr.end = at; break;
          }
          if (pr.pierce) pr.hitSet.add(e);
          else { consumed = true; pr.end = at; break; }
        }
        if (consumed) { pr.dead = true; continue; }
        if (pr.bounced) { pr.bounced = false; continue; }
      } else {
        const t = p.alive ? segSphere(a, b, pc, 0.7 + pr.radius) : -1;
        if (t >= 0 && t <= tHit) {
          if (p.invuln <= 0) {
            this.hurtPlayer(pr.dmg, pr.src);
            pr.dead = true;
            this.emit('ehit', { pos: [...pc] });
            continue;
          }
        }
      }
      if (hitTerrain) {
        const at = [a[0] + (b[0] - a[0]) * Math.min(1, tHit), a[1] + (b[1] - a[1]) * Math.min(1, tHit), a[2] + (b[2] - a[2]) * Math.min(1, tHit)];
        if (pr.explode && pr.team === 'p') this.projExplode(pr, at);
        else if (pr.team === 'e' && pr.splash) this.enemySplash(pr, at);
        else this.emit('spark', { pos: at, team: pr.team, kind: pr.kind });
        pr.dead = true;
        pr.end = at;
        continue;
      }
      pr.pos = b;
    }
    this.projs = this.projs.filter((pr) => !pr.dead);
  }

  projExplode(pr, at) {
    this.explode(at, pr.explode, pr.coeff, { proc: pr.proc, depth: pr.depth, kb: 8, lift: 6, color: pr.kind === 'roquette' ? [1, 0.5, 0.2] : [1, 0.7, 0.3], big: pr.explode > 6 });
  }

  enemySplash(pr, at) {
    const p = this.player;
    if (dist(at, [p.pos[0], p.pos[1] + 1, p.pos[2]]) < pr.splash + 0.6) this.hurtPlayer(pr.dmg, pr.src);
    this.emit('explosion', { pos: at, r: pr.splash, color: [1, 0.35, 0.2] });
  }

  updateHazards(dt) {
    const p = this.player;
    for (const h of this.hazards) {
      h.t += dt;
      if (h.t >= h.delay && !h.done) {
        h.done = true;
        const d = distXZ(p.pos, h.pos);
        if (d < h.radius + 0.4 && p.pos[1] - h.pos[1] < 6) this.hurtPlayer(h.dmg, h.src, { noElite: true });
        if (h.kind === 'givre' && d < h.radius + 0.4) p.slow = 2.5;
        this.emit(h.kind === 'foudre' ? 'strike' : 'explosion', { pos: h.pos, r: h.radius, color: h.kind === 'givre' ? [0.5, 0.85, 1] : h.kind === 'foudre' ? [1, 1, 0.5] : [1, 0.45, 0.2], enemy: true });
      }
    }
    this.hazards = this.hazards.filter((h) => !h.done);
    // Ondes de choc
    for (const w of this.waves) {
      w.r += w.speed * dt;
      if (!w.hit && p.alive) {
        const d = distXZ(p.pos, w.pos);
        const g = this.terrain.height(p.pos[0], p.pos[2]);
        if (Math.abs(d - w.r) < 1.3 && p.pos[1] - g < 1.0) {
          w.hit = true;
          if (this.hurtPlayer(w.dmg, w.src, { noElite: true }) > 0) {
            const dir = norm([p.pos[0] - w.pos[0], 0, p.pos[2] - w.pos[2]]);
            p.vel[0] += dir[0] * 10;
            p.vel[2] += dir[2] * 10;
            p.vel[1] = 7;
            p.grounded = false;
          }
        }
      }
    }
    this.waves = this.waves.filter((w) => w.r < w.maxR);
  }

  updatePickups(dt) {
    const T = this.terrain;
    const p = this.player;
    for (const k of this.pickups) {
      k.age += dt;
      if (!k.landed) {
        k.vel[1] -= 22 * dt;
        k.pos = add(k.pos, scale(k.vel, dt));
        const g = T.height(k.pos[0], k.pos[2]) + 0.8;
        if (k.pos[1] <= g && k.vel[1] < 0) {
          k.pos[1] = g;
          k.landed = true;
        }
      }
      const pc = [p.pos[0], p.pos[1] + 0.9, p.pos[2]];
      const dk = dist(k.pos, pc);
      if (k.landed && p.alive && dk < 5) {
        // attiré par le joueur
        const pull = Math.min(1, dt * (12 / Math.max(dk, 0.5)));
        k.pos = add(k.pos, scale(sub(pc, k.pos), pull));
      }
      if (k.age > 0.6 && p.alive && dk < 1.9) {
        k.taken = true;
        this.addItem(k.item);
      }
    }
    this.pickups = this.pickups.filter((k) => !k.taken);
  }

  updateBeacon(dt) {
    const b = this.beacon;
    const p = this.player;
    if (!b) return;
    const d = Math.hypot(p.pos[0] - b.x, p.pos[2] - b.z);
    if (!b.found && d < 70) {
      b.found = true;
      this.emit('found');
    }
    if (b.state === 'charging') {
      if (d < b.radius && p.alive) b.charge = Math.min(1, b.charge + dt / BEACON_TIME);
      const bossAlive = b.bosses.some((e) => e.alive);
      if (b.charge >= 1 && !bossAlive) {
        b.state = 'ready';
        // Les monstres restants se dissipent
        for (const e of this.enemies) if (e.alive && !e.def.boss) {
          e.alive = false;
          this.emit('dissolve', { pos: this.enemyCenter(e) });
        }
        this.projs = this.projs.filter((pr) => pr.team === 'p');
        this.hazards = [];
        this.waves = [];
        this.emit('beacon', { phase: 'ready' });
      }
    }
  }

  get bossActive() {
    return this.beacon && this.beacon.bosses.filter((e) => e.alive);
  }

  objective() {
    const b = this.beacon;
    if (!b) return '';
    if (b.state === 'idle') return 'Trouve la balise et active-la';
    if (b.state === 'charging') {
      const pct = Math.floor(b.charge * 100);
      const inside = Math.hypot(this.player.pos[0] - b.x, this.player.pos[2] - b.z) < b.radius;
      if (b.charge >= 1) return 'Élimine le gardien de la balise';
      return `Charge la balise : ${pct} %` + (inside ? '' : '  (reviens dans la zone !)');
    }
    if (b.state === 'ready') return this.stage >= FINAL_STAGE && !this.looped ? 'La balise est prête : quitte la planète' : 'La balise est prête : pars vers la planète suivante';
    return '';
  }
}

export { angleDiff, skillCooldown };
