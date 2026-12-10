// Interface en jeu (DOM) : barres, compétences, objets, nombres de dégâts, annonces.
import { ITEM, RARITY } from '../core/items.js';
import { FINAL_STAGE } from '../core/game.js';
import { SLOTS, SLOT_KEYS } from '../core/survivors.js';

const $ = (id) => document.getElementById(id);
const TXT = '︎'; // force l'affichage texte des symboles (pas d'émoji)

export const fmtTime = (s) => {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};

const fmtN = (n) => (n >= 10000 ? (n / 1000).toFixed(1).replace('.', ',') + ' k' : String(Math.round(n)));

export function itemIcon(id, count = 0, cls = '') {
  const it = ITEM[id];
  const r = RARITY[it.rarity];
  return `<div class="item ${it.rarity} ${cls}" style="--c:${r.color}" data-item="${id}"><span>${it.glyph}${TXT}</span>${count > 1 ? `<em>×${count}</em>` : ''}</div>`;
}

export class Hud {
  constructor() {
    this.root = $('hud');
    this.labels = $('labels');
    this.pool = [];
    for (let i = 0; i < 90; i++) {
      const el = document.createElement('div');
      el.className = 'dmg';
      el.style.display = 'none';
      this.labels.appendChild(el);
      this.pool.push({ el, life: 0, pos: null, vy: 0 });
    }
    this.costPool = [];
    for (let i = 0; i < 16; i++) {
      const el = document.createElement('div');
      el.className = 'cost';
      el.style.display = 'none';
      this.labels.appendChild(el);
      this.costPool.push(el);
    }
    this.itemKey = '';
    this.toasts = [];
    this.toastT = 0;
    this.announceT = 0;
    this.hurtFlash = 0;
    this.hitT = 0;
    this.lastTab = false;
  }

  setup(game) {
    $('skills').innerHTML = SLOTS.map((slot) => `
      <div class="skill" id="sk-${slot}" title="${game.skillDef(slot).name}">
        <div class="glyph">${game.skillDef(slot).glyph}${TXT}</div>
        <div class="cd"></div><div class="cdtxt"></div><div class="charges"></div>
        <div class="key">${SLOT_KEYS[slot]}</div>
      </div>`).join('');
    this.itemKey = null;
    this.toasts = [];
    this.toastT = 0;
    this.announceT = 0;
    this.hurtFlash = 0;
    for (const s of this.pool) { s.life = 0; s.el.style.display = 'none'; }
    $('toast').className = '';
    $('announce').className = '';
    $('tabPanel').classList.remove('show');
  }

  number(pos, text, cls) {
    let slot = this.pool.find((s) => s.life <= 0);
    if (!slot) slot = this.pool.reduce((a, b) => (a.life < b.life ? a : b));
    slot.life = cls.includes('crit') ? 1.0 : 0.8;
    slot.max = slot.life;
    slot.pos = [pos[0] + (Math.random() - 0.5) * 0.6, pos[1], pos[2] + (Math.random() - 0.5) * 0.6];
    slot.el.className = 'dmg ' + cls;
    slot.el.textContent = text;
    slot.el.style.display = 'block';
  }

  toast(html, cls = '') {
    this.toasts.push({ html, cls });
  }

  announce(title, sub = '', cls = '', dur = 3.2) {
    const el = $('announce');
    el.innerHTML = `<div class="a-title">${title}</div>${sub ? `<div class="a-sub">${sub}</div>` : ''}`;
    el.className = 'show ' + cls;
    this.announceT = dur;
  }

  onEvent(ev, game) {
    switch (ev.t) {
      case 'dmg': {
        const n = Math.max(1, Math.round(ev.n));
        this.number(ev.pos, String(n), (ev.crit ? 'crit' : '') + (ev.dot ? ' dot' : '') + (ev.kind === 'elec' ? ' elec' : ''));
        this.hitT = 0.12;
        break;
      }
      case 'hurt':
        this.number(ev.pos, '-' + Math.round(ev.n), 'hurt');
        this.hurtFlash = Math.min(1, this.hurtFlash + 0.35 + ev.n / game.player.maxHp);
        break;
      case 'heal':
        if (ev.n >= 3) this.number(ev.pos, '+' + Math.round(ev.n), 'heal');
        break;
      case 'item': {
        const it = ITEM[ev.id];
        this.toast(`${itemIcon(ev.id)}<div><b style="color:${RARITY[it.rarity].color}">${it.name}${ev.count > 1 ? ` ×${ev.count}` : ''}</b><span>${it.short}</span></div>`);
        break;
      }
      case 'levelup':
        this.announce(`Niveau ${ev.level}`, 'Tes statistiques augmentent', 'small', 1.6);
        break;
      case 'stage':
        this.announce(ev.biome.name, `Étape ${ev.stage} — ${ev.biome.subtitle}`, 'stage', 4.5);
        break;
      case 'beacon':
        if (ev.phase === 'start') this.announce('La balise s\'éveille', `${ev.bosses.join(' et ')} approche${ev.bosses.length > 1 ? 'nt' : ''}`, 'danger', 3.5);
        else this.announce('Balise chargée', game.stage >= FINAL_STAGE && !game.looped ? 'Le signal est prêt : tu peux quitter la planète' : 'Rejoins-la pour partir', 'good', 3.5);
        break;
      case 'bossdown':
        this.announce(`${ev.name} est vaincu`, '', 'good', 2.5);
        break;
      case 'nogold':
        this.flash($('gold'));
        break;
      case 'revive':
        this.announce('Plume de phénix', 'Tu renais de tes cendres', 'good', 2.5);
        break;
      case 'autel':
        if (!ev.win) this.toast('<div><b>L\'autel reste muet…</b><span>Retente ta chance</span></div>', 'muted');
        break;
      case 'found':
        this.toast('<div><b>Balise repérée</b><span>Son signal est marqué à l\'écran</span></div>', 'muted');
        break;
    }
  }

  flash(el) {
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  update(game, cam, dt, input) {
    const p = game.player;
    const W = window.innerWidth, H = window.innerHeight;
    // Temps et difficulté
    $('timer').textContent = fmtTime(game.time);
    $('stageName').textContent = `Étape ${game.stage} · ${game.biome.name}`;
    const d = game.diffLabel;
    $('diffName').textContent = d.name;
    $('diffFill').style.width = `${(d.index + d.progress) / 8 * 100}%`;
    $('diffFill').style.background = `hsl(${120 - d.index * 17}, 75%, 55%)`;
    $('objective').textContent = game.objective();
    // Joueur
    $('hpfill').style.width = `${(p.hp / p.maxHp) * 100}%`;
    $('shieldfill').style.width = `${p.shieldMax ? (p.shield / p.maxHp) * 100 : 0}%`;
    $('hptext').textContent = `${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}${p.shield >= 1 ? `  +${Math.round(p.shield)}` : ''}`;
    $('xpfill').style.width = `${(p.xp / game.xpNeed()) * 100}%`;
    $('level').textContent = p.level;
    $('gold').innerHTML = `<span class="coin">◆${TXT}</span> ${fmtN(p.gold)}`;
    $('hpbar').classList.toggle('low', p.hp < p.maxHp * 0.3);
    const buffs = [];
    if (p.burns.length) buffs.push('<span class="buff burn">Brûlure</span>');
    if (p.slow > 0) buffs.push('<span class="buff slow">Ralenti</span>');
    if (p.galvan > 0) buffs.push('<span class="buff fast">Galvanisé</span>');
    if (p.hp < p.maxHp * 0.5 && game.count('rage')) buffs.push('<span class="buff rage">Rage</span>');
    if (input && input.sprint) buffs.push('<span class="buff sprint">Sprint auto</span>');
    $('buffs').innerHTML = buffs.join('');

    // Compétences
    for (const slot of ['primary', 'secondary', 'utility', 'special']) {
      const s = p.skills[slot];
      const el = $('sk-' + slot);
      if (!el) continue;
      const base = (game.skillDef(slot).cd || 0) * p.cdMul;
      const empty = slot !== 'primary' && s.charges <= 0;
      const frac = slot === 'primary' || !base ? 0 : s.charges < s.max ? Math.max(0, s.cd) / base : 0;
      el.querySelector('.cd').style.background = empty || frac > 0 ? `conic-gradient(rgba(0,0,0,0) ${(1 - frac) * 360}deg, rgba(0,0,0,${empty ? 0.65 : 0.25}) 0)` : 'none';
      el.querySelector('.cdtxt').textContent = empty ? Math.ceil(s.cd) : '';
      const combo = slot === 'utility' && p.dashCombo && p.dashCombo.left > 0 && p.dashCombo.window > 0;
      el.querySelector('.charges').textContent = combo ? '+' + p.dashCombo.left : s.max > 1 ? s.charges : '';
      el.classList.toggle('ready', !empty || combo);
      el.classList.toggle('combo', !!combo);
    }

    // Objets (reconstruits seulement s'ils changent)
    const key = p.order.map((id) => id + p.items[id]).join(',');
    if (key !== this.itemKey) {
      this.itemKey = key;
      $('items').innerHTML = p.order.map((id) => itemIcon(id, p.items[id])).join('');
    }

    // Boss
    const bosses = game.bossActive || [];
    $('bossbars').innerHTML = bosses.map((e) => `<div class="boss"><div class="bname">${e.def.name}<small>${e.def.title || ''}</small></div><div class="bbar"><div style="width:${Math.max(0, e.hp / e.maxHp) * 100}%"></div></div></div>`).join('');

    // Viseur
    const ch = $('crosshair');
    ch.classList.toggle('enemy', !!game.aim.enemy);
    this.hitT -= dt;
    ch.classList.toggle('hit', this.hitT > 0);
    ch.classList.toggle('bastion', game.surv.id === 'bastion');

    // Interaction
    const it = game.nearInteractable();
    const prompt = $('prompt');
    if (it && p.alive) {
      const label = game.interLabel(it);
      if (label) {
        const cost = it.type === 'balise' ? 0 : game.interCost(it);
        const can = p.gold >= cost;
        prompt.innerHTML = `<kbd>E</kbd> ${label}${cost ? ` <span class="${can ? 'ok' : 'no'}">◆${TXT} ${cost}</span>` : ''}`;
        prompt.style.display = 'block';
      } else prompt.style.display = 'none';
    } else prompt.style.display = 'none';

    // Étiquettes de prix au-dessus des coffres proches
    let ci = 0;
    for (const x of game.inters) {
      if (x.used || x.type === 'baril' || ci >= this.costPool.length) continue;
      const dd = Math.hypot(x.x - p.pos[0], x.z - p.pos[2]);
      if (dd > 28) continue;
      const s = cam.project([x.x, x.y + (x.type === 'autel' ? 3.2 : 1.9), x.z], W, H);
      if (!s) continue;
      const el = this.costPool[ci++];
      const cost = game.interCost(x);
      el.style.display = 'block';
      el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;
      el.style.opacity = String(Math.min(1, (28 - dd) / 8));
      el.className = 'cost' + (p.gold >= cost ? '' : ' no');
      el.textContent = `${cost}`;
    }
    for (; ci < this.costPool.length; ci++) this.costPool[ci].style.display = 'none';

    // Nombres de dégâts
    for (const s of this.pool) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.el.style.display = 'none';
        continue;
      }
      s.pos[1] += dt * 1.6;
      const pr = cam.project(s.pos, W, H);
      if (!pr) {
        s.el.style.display = 'none';
        continue;
      }
      s.el.style.display = 'block';
      const k = s.life / s.max;
      const scale = Math.max(0.55, Math.min(1.4, 14 / pr.depth)) * (k > 0.8 ? 1 + (k - 0.8) * 2 : 1);
      s.el.style.transform = `translate(${pr.x}px, ${pr.y}px) translate(-50%, -50%) scale(${scale})`;
      s.el.style.opacity = String(Math.min(1, k * 2.5));
    }

    // Marqueur de la balise
    const b = game.beacon;
    const mark = $('beaconMark');
    if (b && (b.found || b.state !== 'idle')) {
      const pos = [b.x, b.y + 5, b.z];
      let s = cam.project(pos, W, H);
      const dist = Math.hypot(b.x - p.pos[0], b.z - p.pos[2]);
      const m = 40;
      let off = false;
      if (!s || s.x < m || s.x > W - m || s.y < m || s.y > H - m) {
        off = true;
        if (!s) {
          // derrière la caméra : on retourne la direction
          const v = cam.project([2 * cam.pos[0] - pos[0], pos[1], 2 * cam.pos[2] - pos[2]], W, H) || { x: W / 2, y: H };
          s = { x: W - v.x, y: H - m };
        }
        s = { x: Math.max(m, Math.min(W - m, s.x)), y: Math.max(m, Math.min(H - m, s.y)) };
      }
      mark.style.display = dist < 8 && !off ? 'none' : 'block';
      mark.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%)`;
      mark.className = b.state === 'ready' ? 'ready' : b.state === 'charging' ? 'charging' : '';
      mark.innerHTML = `<i></i><span>${Math.round(dist)} m</span>`;
    } else mark.style.display = 'none';

    // Toasts
    this.toastT -= dt;
    const toast = $('toast');
    if (this.toastT <= 0 && this.toasts.length) {
      const t = this.toasts.shift();
      toast.innerHTML = t.html;
      toast.className = 'show ' + t.cls;
      this.toastT = this.toasts.length ? 1.6 : 3;
    } else if (this.toastT <= 0) toast.className = '';

    this.announceT -= dt;
    if (this.announceT <= 0) $('announce').className = '';

    // Vignette rouge
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.5);
    const low = p.hp < p.maxHp * 0.3 && p.alive ? 0.35 + 0.15 * Math.sin(performance.now() / 200) : 0;
    $('vignette').style.opacity = String(Math.min(1, this.hurtFlash + low));
    $('invuln').style.opacity = p.invuln > 0 && p.alive ? '1' : '0';
  }

  tab(game, show) {
    const panel = $('tabPanel');
    if (!show) {
      panel.classList.remove('show');
      return;
    }
    const p = game.player;
    const st = game.stats;
    const fmt = (x, d = 0) => x.toFixed(d).replace('.', ',');
    panel.innerHTML = `
      <div class="tab-cols">
        <div>
          <h3>${game.surv.name} · niveau ${p.level}</h3>
          <table>
            <tr><td>Dégâts</td><td>${fmt(p.damage, 1)}</td></tr>
            <tr><td>Vitesse d'attaque</td><td>×${fmt(game.attackSpeed, 2)}</td></tr>
            <tr><td>Critique</td><td>${fmt(p.crit * 100)} % (×${p.critMult})</td></tr>
            <tr><td>Régénération</td><td>${fmt(p.regen, 1)} PV/s</td></tr>
            <tr><td>Armure</td><td>${p.armor}</td></tr>
            <tr><td>Vitesse</td><td>${fmt(game.moveSpeed, 1)} m/s</td></tr>
            <tr><td>Sauts</td><td>${p.jumps}</td></tr>
          </table>
          <h3>Partie</h3>
          <table>
            <tr><td>Ennemis éliminés</td><td>${st.kills}</td></tr>
            <tr><td>Dégâts infligés</td><td>${fmtN(st.damage)}</td></tr>
            <tr><td>Plus gros coup</td><td>${fmtN(st.maxHit)}</td></tr>
            <tr><td>Coffres ouverts</td><td>${st.chests}</td></tr>
            <tr><td>Niveau des ennemis</td><td>${game.enemyLevel}</td></tr>
          </table>
        </div>
        <div class="tab-items">
          <h3>Objets (${st.items})</h3>
          ${p.order.length ? p.order.map((id) => `<div class="tab-item">${itemIcon(id, p.items[id])}<div><b style="color:${RARITY[ITEM[id].rarity].color}">${ITEM[id].name}</b><span>${ITEM[id].desc}</span></div></div>`).join('') : '<p class="muted">Aucun objet pour l\'instant. Ouvre des coffres !</p>'}
        </div>
      </div>`;
    panel.classList.add('show');
  }
}
