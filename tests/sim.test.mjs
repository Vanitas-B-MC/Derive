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

console.log('Parties complètes (invincible)');
for (const surv of ['vigie', 'bastion']) {
  const g = new Game({ survivor: surv, difficulty: 'tempete', seed: 2024 });
  const bot = makeBot(g, { farm: 200 });
  let t = 0, maxEnemies = 0, maxProjs = 0;
  const t0 = performance.now();
  const stageTimes = [];
  let lastStage = 1;
  while (!g.over && t < 60 * 40) {
    g.player.invuln = 10;
    g.update(1 / 60, bot(1 / 60));
    t += 1 / 60;
    maxEnemies = Math.max(maxEnemies, g.enemies.length);
    maxProjs = Math.max(maxProjs, g.projs.length);
    if (g.stage !== lastStage) { stageTimes.push(t.toFixed(0)); lastStage = g.stage; }
    if (!finite(g)) { ok(false, 'valeur invalide à t=' + t.toFixed(1)); break; }
  }
  const ms = performance.now() - t0;
  ok(g.over && g.over.win, `${surv} : victoire en ${(t / 60).toFixed(1)} min, étapes à ${stageTimes.join(', ')} s`);
  console.log(`    niveau ${g.player.level}, ${g.stats.kills} kills, ${g.stats.items} objets, ${g.stats.chests} coffres, or total ${g.stats.gold}, difficulté « ${g.diffLabel.name} »`);
  console.log(`    max ${maxEnemies} ennemis / ${maxProjs} projectiles, simulation ${(ms / t).toFixed(2)} ms par seconde de jeu`);
}

console.log('Survie réelle du bot (sans invincibilité)');
for (const surv of ['vigie', 'bastion']) {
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
