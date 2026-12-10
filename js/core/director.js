// Le directeur : il gagne des crédits avec le temps et les dépense pour faire apparaître des ennemis.
import { ENEMIES, SPAWN_CARDS, ELITE_LIST, ELITE_COST } from './enemies.js';
import { PLAY } from './terrain.js';

export class Director {
  constructor(game) {
    this.g = game;
    this.resetStage();
  }

  resetStage() {
    this.credits = 30;
    this.timer = 4;
    this.waveCredits = 0;
  }

  // Bonus ponctuel (activation de la balise).
  burst(n) {
    this.credits += n * this.g.coeff;
    this.timer = Math.min(this.timer, 1);
  }

  get cap() {
    return Math.min(60, 30 + this.g.stage * 4);
  }

  update(dt) {
    const g = this.g;
    const charging = g.beacon && g.beacon.state === 'charging';
    if (g.beacon && g.beacon.state === 'ready') return;
    const rate = (1.1 + 0.55 * g.coeff) * (charging ? 1.8 : 1) * (0.85 + 0.15 * g.diff.value);
    this.credits += rate * dt;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = charging ? g.rnd.range(2.5, 4.5) : g.rnd.range(4, 8);
    const alive = g.enemies.filter((e) => e.alive && !e.def.boss).length;
    if (alive >= this.cap) return;
    this.spawnWave(Math.min(this.cap - alive, 6));
  }

  spawnWave(maxCount) {
    const g = this.g;
    const rnd = g.rnd;
    const cards = SPAWN_CARDS.map((id) => ENEMIES[id]).filter((d) => !d.minCoeff || g.coeff >= d.minCoeff);
    const affordable = cards.filter((d) => d.cost <= this.credits);
    if (!affordable.length) return 0;
    const def = rnd.weighted(affordable.map((d) => [d, d.weight]));
    // Élite si on peut se l'offrir
    let elite = null;
    const eliteChance = Math.min(0.55, Math.max(0, (g.coeff - 1.25) * 0.35));
    if (this.credits >= def.cost * ELITE_COST * 1.5 && rnd() < eliteChance) elite = rnd.pick(ELITE_LIST);
    const unit = def.cost * (elite ? ELITE_COST : 1);
    const center = this.spawnPoint(def);
    if (!center) return 0;
    let n = 0;
    while (this.credits >= unit && n < maxCount) {
      const a = rnd() * Math.PI * 2, r = rnd() * 4 + n * 0.6;
      const x = Math.max(-PLAY + 2, Math.min(PLAY - 2, center.x + Math.cos(a) * r));
      const z = Math.max(-PLAY + 2, Math.min(PLAY - 2, center.z + Math.sin(a) * r));
      g.spawnEnemy(def.id, x, z, elite);
      this.credits -= unit;
      n++;
      if (def.id === 'brute' && n >= 2) break;
      if (elite && n >= 3) break;
    }
    return n;
  }

  spawnPoint(def) {
    const g = this.g;
    const T = g.terrain;
    const p = g.player.pos;
    const rnd = g.rnd;
    for (let k = 0; k < 30; k++) {
      // de préférence hors du champ de vision
      const back = g.player.yaw + Math.PI + (rnd() * 2 - 1) * 2.0;
      const a = rnd() < 0.7 ? back : rnd() * Math.PI * 2;
      const d = rnd.range(26, 52);
      const x = p[0] + Math.sin(a) * d, z = p[2] + Math.cos(a) * d;
      if (Math.abs(x) > PLAY - 3 || Math.abs(z) > PLAY - 3) continue;
      if (!def.flying && T.slope(x, z) > 0.35) continue;
      if (T.waterLevel !== null && !def.flying && T.height(x, z) < T.waterLevel - 0.5) continue;
      return { x, z };
    }
    return null;
  }
}
