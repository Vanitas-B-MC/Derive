// Tests de la simulation dans Node : node tests/sim.test.mjs
import { Game } from '../js/core/game.js';
import { ITEMS } from '../js/core/items.js';
import { BIOMES } from '../js/core/biomes.js';
import { Terrain, PLAY } from '../js/core/terrain.js';
import { makeBot } from './bot.mjs';

let fails = 0;
const ok = (cond, msg) => {
  if (!cond) { fails++; console.log('  ✗ ' + msg); } else console.log('  ✓ ' + msg);
};

function finite(g) {
  const p = g.player;
  const nums = [...p.pos, ...p.vel, p.hp, p.gold, p.xp];
  for (const e of g.enemies) nums.push(...e.pos, e.hp);
  for (const pr of g.projs) nums.push(...pr.pos);
  return nums.every(Number.isFinite);
}

console.log('Terrains');
for (const b of BIOMES) {
  for (const seed of [1, 42, 999]) {
    const T = new Terrain(b, seed);
    const h = Array.from(T.h);
    const ok1 = h.every(Number.isFinite);
    ok(ok1 && T.props.length > 40, `${b.name} (graine ${seed}) : ${T.props.length} obstacles, relief ${Math.min(...h).toFixed(1)} → ${Math.max(...h).toFixed(1)} m`);
  }
}

console.log('Placement');
for (let s = 1; s <= 6; s++) {
  const g = new Game({ survivor: 'vigie', seed: s * 7919 });
  for (let k = 0; k < 5; k++) {
    const n = (t) => g.inters.filter((i) => i.type === t).length;
    const b = g.beacon;
    const d = Math.hypot(b.x - g.player.pos[0], b.z - g.player.pos[2]);
    if (k === 0 || fails) ok(n('petit') >= 10 && n('grand') >= 2 && d > 60, `graine ${s}, étape ${g.stage} : ${n('petit')} petits coffres, ${n('grand')} grands, ${n('autel')} autels, balise à ${d.toFixed(0)} m`);
    g.nextStage();
  }
}

console.log('Objets');
{
  const g = new Game({ survivor: 'vigie', seed: 5 });
  for (const it of ITEMS) g.addItem(it.id, true);
  ok(Object.keys(g.player.items).length === ITEMS.length, `${ITEMS.length} objets ajoutés`);
  ok(g.player.jumps === 2 && g.player.skills.utility.max === 2, 'plume et propulseur appliqués');
  // tous les effets tournent sans erreur
  const bot = makeBot(g);
  for (let i = 0; i < 60 * 90; i++) {
    g.player.invuln = 10;
    g.update(1 / 60, bot(1 / 60));
  }
  ok(finite(g), 'aucune valeur invalide après 90 s avec tous les objets');
  ok(g.stats.kills > 10, `${g.stats.kills} éliminations avec tous les objets`);
}

console.log('Toutes les compétences (chaque variante, 3 min de jeu)');
{
  const { SURVIVORS, SLOTS } = await import('../js/core/survivors.js');
  for (const surv of Object.values(SURVIVORS)) {
    for (let v = 0; v < 2; v++) {
      const loadout = Object.fromEntries(SLOTS.map((k) => [k, surv.skills[k][v % surv.skills[k].length]]));
      const g = new Game({ survivor: surv.id, difficulty: 'tempete', seed: 77 + v, loadout });
      const bot = makeBot(g, { farm: 60, mobile: true });
      let err = null, maxSpeed = 0, air = 0, used = 0;
      try {
        for (let i = 0; i < 60 * 180 && !g.over; i++) {
          g.player.invuln = 10;
          const inp = bot(1 / 60);
          if (i % 400 === 0) g.player.gold += 500;
          g.update(1 / 60, inp);
          const p = g.player;
          maxSpeed = Math.max(maxSpeed, Math.hypot(p.vel[0], p.vel[2]));
          if (!p.grounded) air++;
          if (p.motion || p.grapple || p.evisc) used++;
          if (!finite(g)) { err = 'valeur invalide à ' + g.time.toFixed(1) + ' s'; break; }
        }
      } catch (e) { err = e.stack.split('\n').slice(0, 3).join(' | '); }
      ok(!err && g.stats.kills > 15, `${surv.name} [${Object.values(loadout).join(', ')}] : ${g.stats.kills} kills, vitesse max ${maxSpeed.toFixed(0)} m/s, ${(used / 60).toFixed(1)} s en mouvement spécial${err ? ' — ' + err : ''}`);
    }
  }
}

console.log('Parties complètes (invincible)');
for (const surv of ['vigie', 'bastion', 'traqueuse', 'lame']) {
  const g = new Game({ survivor: surv, difficulty: 'tempete', seed: 2024 });
  const bot = makeBot(g, { farm: 200 });
  let t = 0;
  const t0 = performance.now();
  while (!g.over && t < 60 * 40) {
    g.player.invuln = 10;
    g.update(1 / 60, bot(1 / 60));
    t += 1 / 60;
    if (!finite(g)) { ok(false, 'valeur invalide à t=' + t.toFixed(1)); break; }
  }
  const ms = performance.now() - t0;
  ok(g.over && g.over.win, `${surv} : victoire en ${(t / 60).toFixed(1)} min, niveau ${g.player.level}, ${g.stats.kills} kills (${(ms / t).toFixed(2)} ms par seconde de jeu)`);
}

console.log('Survie réelle du bot (sans invincibilité)');
for (const surv of ['vigie', 'bastion', 'traqueuse', 'lame']) {
  const res = [];
  for (const seed of [11, 12, 13]) {
    const g = new Game({ survivor: surv, difficulty: 'tempete', seed });
    const bot = makeBot(g, { farm: 180 });
    let t = 0;
    while (!g.over && t < 60 * 30) { g.update(1 / 60, bot(1 / 60)); t += 1 / 60; }
    res.push(`${(t / 60).toFixed(1)} min, étape ${g.stage}${g.over && !g.over.win ? ' (tué par ' + g.stats.killedBy + ')' : g.over ? ' (victoire)' : ''}`);
  }
  console.log(`  ${surv} : ${res.join(' | ')}`);
}

console.log(fails ? `\n${fails} échec(s)` : '\nTout est bon.');
process.exit(fails ? 1 : 0);
