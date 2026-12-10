// Point d'entrée : boucle principale, menus et liaison simulation ↔ rendu ↔ interface.
import { Renderer } from './engine/gl.js';
import { hexToRgb, norm } from './engine/math.js';
import { Game, DIFFICULTIES, FINAL_STAGE } from './core/game.js';
import { SURVIVORS, SURVIVOR_LIST, SLOTS, SLOT_NAMES, SLOT_KEYS, sanitizeLoadout } from './core/survivors.js';
import { SKILLS } from './core/skills.js';
import { ITEMS, ITEM, RARITY } from './core/items.js';
import { World } from './view/world.js';
import { Camera } from './view/camera.js';
import { Hud, fmtTime, itemIcon } from './view/hud.js';
import { Audio } from './view/audio.js';
import { Input } from './view/input.js';
import { loadSave, writeSave } from './save.js';

const save = loadSave();
const S = save.settings;
const canvas = document.getElementById('view');
const menu = document.getElementById('menu');
const hudEl = document.getElementById('hud');
const TXT = '︎';

let renderer;
try {
  renderer = new Renderer(canvas);
} catch (err) {
  menu.innerHTML = `<div class="panel error"><h2>WebGL2 indisponible</h2><p>DÉRIVE a besoin de WebGL2. Essaie un navigateur récent (Chrome, Firefox, Edge) et vérifie que l'accélération matérielle est activée.</p><p class="muted">${err.message}</p></div>`;
  throw err;
}
renderer.renderScale = S.quality;

const world = new World(renderer);
const camera = new Camera();
const hud = new Hud();
const audio = new Audio(S);
const input = new Input(canvas, S);

let state = 'title';
let game = null;
let menuGame = new Game({ seed: Math.floor(Math.random() * 1e6) });
menuGame.player.alive = false;
let endTimer = 0;
let selSurvivor = save.last.survivor in SURVIVORS ? save.last.survivor : 'vigie';
let selDiff = save.last.difficulty in DIFFICULTIES ? save.last.difficulty : 'tempete';
let fpsAcc = 0, fpsN = 0, fpsShow = 0;
// Mode démo (?bot) : un joueur automatique prend les commandes (tests et vitrine)
const BOT = new URLSearchParams(location.search).has('bot');
let botInput = null;

input.onUnlock = () => {
  if (state === 'play' && !game.over) openPause();
};

// ------------------------------------------------------------------ environnement (couleurs de la planète)
function envFor(biome) {
  const k = biome.ambient;
  const sunCol = hexToRgb(biome.sunCol).map((c) => c * biome.sunPower);
  return {
    skyTop: hexToRgb(biome.skyTop),
    skyHorizon: hexToRgb(biome.skyHorizon),
    fogCol: hexToRgb(biome.fog),
    fogDensity: biome.fogDensity,
    fogHeight: -5,
    sunDir: norm(biome.sunDir),
    sunCol,
    ambientSky: hexToRgb(biome.ambientSky).map((c) => c * k),
    ambientGround: hexToRgb(biome.ambientGround).map((c) => c * k),
    stars: hexToRgb(biome.stars),
  };
}

// ------------------------------------------------------------------ menus
function show(html, dim = false) {
  menu.innerHTML = html;
  menu.className = dim ? 'dim' : '';
  menu.querySelectorAll('[data-act]').forEach((el) => {
    el.addEventListener('click', (e) => {
      audio.init();
      audio.play('click');
      actions[el.dataset.act](el.dataset.arg, e);
    });
  });
}

function titleScreen() {
  state = 'title';
  hudEl.classList.add('hidden');
  input.enabled = false;
  const r = save.records;
  show(`
    <div class="title-screen">
      <div class="logo">DÉRIVE</div>
      <div class="tagline">Ton vaisseau s'est écrasé. La balise est ta seule issue. Le temps joue contre toi.</div>
      <div class="btns">
        <button class="btn primary" data-act="select">Jouer</button>
        <button class="btn" data-act="logbook">Journal</button>
        <button class="btn" data-act="options">Options et commandes</button>
      </div>
      <div class="records">${r.runs ? `Parties : ${r.runs} · Victoires : ${r.wins} · Meilleure étape : ${r.bestStage} · Record de survie : ${fmtTime(r.bestTime)}${r.fastestWin ? ` · Victoire la plus rapide : ${fmtTime(r.fastestWin)}` : ''}` : 'Première expédition'}</div>
    </div>`);
}

let selTab = 'loadout';
let hoverSkill = null;

function loadoutOf(id) {
  save.loadouts = save.loadouts || {};
  save.loadouts[id] = sanitizeLoadout(id, save.loadouts[id]);
  return save.loadouts[id];
}

function statBar(label, v, max) {
  return `<div class="statbar"><span>${label}</span><div><i style="width:${Math.min(100, (v / max) * 100)}%"></i></div><b>${v}</b></div>`;
}

function selectScreen() {
  state = 'select';
  const s = SURVIVORS[selSurvivor];
  const lo = loadoutOf(selSurvivor);
  const sk = (id) => SKILLS[id];
  const tile = (surv) => `
    <button class="ptile ${surv.id === selSurvivor ? 'sel' : ''}" style="--c:${surv.color}" data-act="pickSurvivor" data-arg="${surv.id}" title="${surv.name}">
      <span>${SKILLS[surv.skills.primary[0]].glyph}${TXT}</span><em>${surv.name}</em>
    </button>`;
  let body = '';
  if (selTab === 'apercu') {
    body = `
      <p class="lore">${s.lore}</p>
      ${statBar('Points de vie', s.hp, 170)}
      ${statBar('Armure', s.armor, 30)}
      ${statBar('Vitesse', s.speed, 8)}
      ${statBar('Régénération', s.regen, 1.5)}
      <p class="tip"><b>Conseil :</b> ${s.tips}</p>`;
  } else if (selTab === 'competences') {
    body = SLOTS.map((k) => {
      const d = sk(lo[k]);
      return `<div class="sk"><div class="g">${d.glyph}${TXT}</div><div><b>${d.name} <kbd>${SLOT_KEYS[k]}</kbd>${d.cd ? ` <span>· ${d.cd} s${d.charges > 1 ? ` · ${d.charges} charges` : ''}</span>` : ''}</b><span>${d.desc}</span></div></div>`;
    }).join('');
  } else {
    body = SLOTS.map((k) => {
      const shown = hoverSkill && s.skills[k].includes(hoverSkill) ? hoverSkill : lo[k];
      const d = sk(shown);
      return `
        <div class="lrow">
          <div class="lslot">${SLOT_NAMES[k]}<small>${SLOT_KEYS[k]}</small></div>
          <div class="ltiles">${s.skills[k].map((id) => `
            <button class="ltile ${lo[k] === id ? 'sel' : ''}" data-act="pickSkill" data-arg="${k}:${id}" data-hover="${id}" title="${sk(id).name}"><span>${sk(id).glyph}${TXT}</span></button>`).join('')}
          </div>
          <div class="ldesc"><b>${d.name}</b>${d.cd ? `<small> · ${d.cd} s${d.charges > 1 ? ` · ${d.charges} charges` : ''}</small>` : ''}<span>${d.desc}</span></div>
        </div>`;
    }).join('');
  }
  const dcard = (d) => `<button class="dchip ${d.id === selDiff ? 'sel' : ''}" style="--c:${d.color}" data-act="pickDiff" data-arg="${d.id}" title="${d.desc}">${d.name}</button>`;
  show(`
    <div class="select-wrap">
      <div class="panel select-panel">
        <div class="ptiles">${SURVIVOR_LIST.map(tile).join('')}</div>
        <div class="sname" style="color:${s.color}">${s.name}<small>${s.role}</small></div>
        <div class="tabs">
          <button class="${selTab === 'apercu' ? 'sel' : ''}" data-act="tab" data-arg="apercu">Aperçu</button>
          <button class="${selTab === 'competences' ? 'sel' : ''}" data-act="tab" data-arg="competences">Compétences</button>
          <button class="${selTab === 'loadout' ? 'sel' : ''}" data-act="tab" data-arg="loadout">Loadout</button>
        </div>
        <div class="tabbody">${body}</div>
        <h3>Difficulté</h3>
        <div class="dchips">${Object.values(DIFFICULTIES).map(dcard).join('')}</div>
        <p class="muted small-note">${DIFFICULTIES[selDiff].desc}</p>
        <div class="row-end">
          <button class="btn small" data-act="title">Retour</button>
          <button class="btn primary" data-act="start">Atterrir</button>
        </div>
      </div>
    </div>`, false);
  menu.querySelectorAll('[data-hover]').forEach((el) => {
    el.addEventListener('mouseenter', () => { hoverSkill = el.dataset.hover; updateDesc(); });
    el.addEventListener('mouseleave', () => { hoverSkill = null; updateDesc(); });
  });
  setupShowcase();
}

// Met à jour seulement les descriptions au survol (sans reconstruire l'écran)
function updateDesc() {
  const s = SURVIVORS[selSurvivor];
  const lo = loadoutOf(selSurvivor);
  menu.querySelectorAll('.lrow').forEach((row, i) => {
    const k = SLOTS[i];
    const id = hoverSkill && s.skills[k].includes(hoverSkill) ? hoverSkill : lo[k];
    const d = SKILLS[id];
    row.querySelector('.ldesc').innerHTML = `<b>${d.name}</b>${d.cd ? `<small> · ${d.cd} s${d.charges > 1 ? ` · ${d.charges} charges` : ''}</small>` : ''}<span>${d.desc}</span>`;
  });
}

// Vitrine 3D : le survivant choisi, posé sur la planète du menu
let showcase = null;
function setupShowcase() {
  const T = menuGame.terrain;
  if (!showcase) {
    const b = menuGame.beacon;
    // un endroit plat, avec de la place devant pour la caméra
    let best = null;
    for (let i = 0; i < 300 && !best; i++) {
      const sp = T.randomFree(2, 0.08, 20, i < 150 ? { x: b.x, z: b.z, min: 12, max: 45 } : null);
      if (!sp) continue;
      const yaw = Math.atan2(b.x - sp.x, b.z - sp.z) + 2.4;
      const cx = sp.x + Math.sin(yaw) * 4.6, cz = sp.z + Math.cos(yaw) * 4.6;
      let okk = Math.abs(T.height(cx, cz) - sp.y) < 0.5;
      for (const c of menuGame.colliders) if (Math.hypot(c.x - cx, c.z - cz) < c.r + 1.5 || Math.hypot(c.x - sp.x, c.z - sp.z) < c.r + 3) okk = false;
      if (okk) best = { x: sp.x, z: sp.z, yaw };
    }
    if (!best) best = { x: b.x + 10, z: b.z, yaw: 0 };
    showcase = { x: best.x, z: best.z, yaw: best.yaw, t: 0, step: 0 };
  }
  menuGame.surv = SURVIVORS[selSurvivor];
  const p = menuGame.player;
  p.alive = true;
  p.pos = [showcase.x, T.height(showcase.x, showcase.z), showcase.z];
  p.vel = [0, 0, 0];
  p.yaw = showcase.yaw;
  p.pitch = 0;
  p.grounded = true;
  p.act = null;
  showcase.t = 1.2;
}

function updateShowcase(dt) {
  const p = menuGame.player;
  const sc = showcase;
  sc.t -= dt;
  if (p.act) {
    p.act.t += dt;
    if (p.act.t > p.act.dur) p.act = null;
  }
  if (sc.t <= 0) {
    sc.t = 2.4;
    const id = menuGame.surv.id;
    if (id === 'lame') { p.act = { name: 'swing', t: 0, dur: sc.step % 3 === 2 ? 0.42 : 0.3, step: sc.step % 3 }; world.panim.event({ t: 'slash' }); sc.step++; sc.t = sc.step % 3 === 0 ? 2.4 : 0.45; }
    else if (id === 'traqueuse') { p.act = { name: 'bow', t: 0, dur: 0.5 }; world.panim.event({ t: 'shot', kind: 'bow' }); }
    else if (id === 'bastion') { p.act = { name: 'push', t: 0, dur: 0.5 }; world.panim.event({ t: 'shot', kind: 'shotgun' }); }
    else { world.panim.event({ t: 'shot', kind: 'pistol' }); p.hand = 1 - p.hand; sc.t = sc.step++ % 4 === 3 ? 2.2 : 0.22; }
  }
  const f = [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
  const left = [-f[2], 0, f[0]];
  const base = [p.pos[0], p.pos[1], p.pos[2]];
  const C = [base[0] + f[0] * 4.6 - left[0] * 0.2, base[1] + 1.5, base[2] + f[2] * 4.6 - left[2] * 0.2];
  const target = [base[0] + left[0] * 1.9, base[1] + 1.05, base[2] + left[2] * 1.9];
  C[1] = Math.max(C[1], menuGame.terrain.height(C[0], C[2]) + 0.8);
  menuGame.cam = { pos: C, dir: norm([target[0] - C[0], target[1] - C[1], target[2] - C[2]]), dist: 6 };
}

function logbookScreen() {
  state = 'logbook';
  const known = new Set(save.discovered);
  const r = save.records;
  const order = ['commun', 'rare', 'legendaire'];
  const list = [...ITEMS].sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity));
  show(`
    <div class="screen panel">
      <h2>Journal</h2>
      <p class="muted">Objets découverts : ${known.size} / ${ITEMS.length}. Les objets apparaissent ici après les avoir ramassés une première fois.</p>
      <div class="log-grid">
        ${list.map((it) => known.has(it.id)
          ? `<div class="log-item">${itemIcon(it.id)}<div><b style="color:${RARITY[it.rarity].color}">${it.name}</b><span>${it.desc}</span></div></div>`
          : `<div class="log-item">${itemIcon(it.id, 0, 'unknown')}<div><b class="muted">???</b><span>${RARITY[it.rarity].name} · pas encore trouvé</span></div></div>`).join('')}
      </div>
      <h3>Records</h3>
      <p>Parties : <b>${r.runs}</b> · Victoires : <b>${r.wins}</b> · Meilleure étape : <b>${r.bestStage}</b> · Plus longue survie : <b>${fmtTime(r.bestTime)}</b> · Ennemis éliminés au total : <b>${r.kills}</b></p>
      <div class="row-end"><button class="btn small" data-act="back">Retour</button></div>
    </div>`, true);
}

let optionsReturn = 'title';
function optionsScreen(from) {
  optionsReturn = from || optionsReturn;
  const prev = state;
  state = 'options';
  const range = (key, label, min, max, step, fmt = (v) => v) => `
    <label class="opt"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${S[key]}" data-opt="${key}"><output>${fmt(S[key])}</output></label>`;
  const check = (key, label) => `<label class="opt"><span>${label}</span><input type="checkbox" ${S[key] ? 'checked' : ''} data-opt="${key}"><output></output></label>`;
  show(`
    <div class="screen panel">
      <h2>Options</h2>
      ${range('sensitivity', 'Sensibilité souris', 0.2, 3, 0.05, (v) => Number(v).toFixed(2))}
      ${check('invertY', 'Inverser l\'axe vertical')}
      ${range('fov', 'Champ de vision', 60, 100, 1, (v) => v + '°')}
      ${range('quality', 'Résolution du rendu', 0.5, 1, 0.05, (v) => Math.round(v * 100) + ' %')}
      ${range('sfx', 'Effets sonores', 0, 1, 0.05, (v) => Math.round(v * 100) + ' %')}
      ${range('music', 'Musique', 0, 1, 0.05, (v) => Math.round(v * 100) + ' %')}
      ${check('autoSprint', 'Sprint automatique (touche C)')}
      ${check('showFps', 'Afficher les IPS')}
      <h3>Commandes</h3>
      <div class="controls-help">
        <div><span>Se déplacer</span><span><kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> (ou WASD)</span></div>
        <div><span>Sauter</span><kbd>Espace</kbd></div>
        <div><span>Compétence principale</span><span>Clic gauche</span></div>
        <div><span>Compétence secondaire</span><span>Clic droit</span></div>
        <div><span>Compétence utilitaire</span><kbd>Maj</kbd></div>
        <div><span>Compétence spéciale</span><span><kbd>R</kbd> ou clic molette</span></div>
        <div><span>Interagir</span><kbd>E</kbd></div>
        <div><span>Objets et statistiques</span><span>maintenir <kbd>Tab</kbd></span></div>
        <div><span>Sprint auto</span><kbd>C</kbd></div>
        <div><span>Pause</span><kbd>Échap</kbd></div>
      </div>
      <div class="row-end"><button class="btn small" data-act="back">Retour</button></div>
    </div>`, true);
  menu.querySelectorAll('[data-opt]').forEach((el) => {
    el.addEventListener('input', () => {
      const k = el.dataset.opt;
      S[k] = el.type === 'checkbox' ? el.checked : Number(el.value);
      const out = el.parentElement.querySelector('output');
      if (el.type === 'range') {
        const fm = { sensitivity: (v) => v.toFixed(2), fov: (v) => v + '°', quality: (v) => Math.round(v * 100) + ' %', sfx: (v) => Math.round(v * 100) + ' %', music: (v) => Math.round(v * 100) + ' %' };
        out.textContent = fm[k](S[k]);
      }
      renderer.renderScale = S.quality;
      audio.applyVolumes();
      writeSave(save);
    });
  });
  return prev;
}

let pausedAt = 0;
function openPause() {
  if (state !== 'play') return;
  state = 'pause';
  pausedAt = performance.now();
  input.enabled = false;
  input.unlock();
  hud.tab(game, false);
  show(`
    <div class="screen panel" style="width:min(460px,92vw)">
      <h2>Pause</h2>
      <p class="muted">Étape ${game.stage} · ${game.biome.name} · ${fmtTime(game.time)}</p>
      <div class="btns">
        <button class="btn primary" data-act="resume">Reprendre</button>
        <button class="btn" data-act="optionsPause">Options</button>
        <button class="btn" data-act="abandon">Abandonner la partie</button>
      </div>
    </div>`, true);
}

function resume() {
  menu.innerHTML = '';
  menu.className = '';
  state = 'play';
  input.enabled = true;
  input.keys.clear();
  input.lock();
}

function startRun() {
  save.last = { survivor: selSurvivor, difficulty: selDiff };
  writeSave(save);
  game = new Game({ survivor: selSurvivor, difficulty: selDiff, loadout: loadoutOf(selSurvivor) });
  menuGame.player.alive = false;
  input.yaw = game.player.yaw;
  input.pitch = -0.1;
  hud.setup(game);
  world.setStage(game);
  for (const ev of game.events) hud.onEvent(ev, game);
  game.events.length = 0;
  hudEl.classList.remove('hidden');
  menu.innerHTML = '';
  menu.className = '';
  state = 'play';
  input.enabled = true;
  input.lock();
  audio.init();
  audio.play('stage');
  endTimer = 0;
  if (BOT) import('../tests/bot.mjs').then((m) => { botInput = m.makeBot(game, { farm: 120, mobile: true }); });
}

function recordRun() {
  const r = save.records;
  r.runs++;
  r.kills += game.stats.kills;
  r.bestStage = Math.max(r.bestStage, game.stage);
  r.bestTime = Math.max(r.bestTime, game.time);
  if (game.over && game.over.win) {
    r.wins++;
    if (!r.fastestWin || game.time < r.fastestWin) r.fastestWin = game.time;
  }
  writeSave(save);
}

function endScreen() {
  state = 'end';
  input.enabled = false;
  input.unlock();
  const win = game.over.win;
  if (!game.recorded) {
    recordRun();
    game.recorded = true;
  }
  const st = game.stats;
  const p = game.player;
  show(`
    <div class="screen panel">
      <div class="end-title ${win ? 'win' : 'lose'}">${win ? 'Évasion réussie' : 'Signal perdu'}</div>
      <p class="muted">${win ? `Tu as quitté le Jardin du Zénith après ${fmtTime(game.time)}. Le convoi entendra parler de toi.` : `${game.surv.name} est tombé${game.surv.id === 'vigie' ? 'e' : ''} face à : ${st.killedBy || 'l\'inconnu'}.`}</p>
      <div class="end-grid">
        <div><small>Temps</small><b>${fmtTime(game.time)}</b></div>
        <div><small>Étape</small><b>${game.stage}</b></div>
        <div><small>Niveau</small><b>${p.level}</b></div>
        <div><small>Difficulté atteinte</small><b>${game.diffLabel.name}</b></div>
        <div><small>Éliminations</small><b>${st.kills}</b></div>
        <div><small>Élites / boss</small><b>${st.elites} / ${st.bosses}</b></div>
        <div><small>Dégâts infligés</small><b>${Math.round(st.damage).toLocaleString('fr-FR')}</b></div>
        <div><small>Or récolté</small><b>${st.gold.toLocaleString('fr-FR')}</b></div>
      </div>
      <h3>Objets (${st.items})</h3>
      <div class="end-items">${p.order.map((id) => itemIcon(id, p.items[id])).join('') || '<span class="muted">Aucun</span>'}</div>
      <div class="row-end">
        <button class="btn small" data-act="title">Menu principal</button>
        <div style="display:flex;gap:10px">
          ${win ? '<button class="btn" data-act="loop">Continuer (nouvelle boucle)</button>' : ''}
          <button class="btn primary" data-act="start">Rejouer</button>
        </div>
      </div>
    </div>`, true);
}

const actions = {
  select: selectScreen,
  title: () => {
    if (game && !game.recorded && state !== 'title' && game.time > 5 && (state === 'pause' || state === 'end')) {
      recordRun();
      game.recorded = true;
    }
    game = null;
    titleScreen();
  },
  logbook: logbookScreen,
  options: () => optionsScreen('title'),
  optionsPause: () => optionsScreen('pause'),
  back: () => {
    if (state === 'options' && optionsReturn === 'pause') {
      state = 'play';
      openPause();
    } else titleScreen();
  },
  pickSurvivor: (id) => { selSurvivor = id; hoverSkill = null; selectScreen(); },
  pickSkill: (arg) => {
    const [slot, id] = arg.split(':');
    loadoutOf(selSurvivor)[slot] = id;
    writeSave(save);
    selectScreen();
  },
  tab: (t) => { selTab = t; selectScreen(); },
  pickDiff: (id) => { selDiff = id; selectScreen(); },
  start: startRun,
  resume,
  abandon: () => {
    game.over = { win: false, time: game.time };
    game.stats.killedBy = 'l\'abandon';
    endScreen();
  },
  loop: () => {
    game.continueLoop();
    for (const ev of game.events) hud.onEvent(ev, game);
    game.events.length = 0;
    menu.innerHTML = '';
    menu.className = '';
    state = 'play';
    input.enabled = true;
    input.lock();
  },
};

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (state === 'pause' && performance.now() - pausedAt > 400) resume();
    else if (state === 'options' && optionsReturn === 'pause') { state = 'play'; openPause(); }
    else if (state === 'select' || state === 'logbook' || state === 'options') titleScreen();
  }
  if (e.code === 'Enter' && state === 'select') startRun();
});

// ------------------------------------------------------------------ sons liés aux événements
function sound(ev) {
  switch (ev.t) {
    case 'shot': audio.play(ev.kind); break;
    case 'dmg': if (!ev.dot) audio.play('hit', { crit: ev.crit }); break;
    case 'kill': audio.play(ev.boss ? 'explosion' : 'kill', { big: true }); break;
    case 'explosion': audio.play('explosion', { big: ev.big }); break;
    case 'eshot': audio.play('eshot', { kind: ev.kind }); break;
    case 'hurt': audio.play('hurt'); break;
    case 'item': audio.play('item', { rarity: ITEM[ev.id].rarity }); break;
    case 'chest': case 'baril': audio.play('chest'); break;
    case 'gold': audio.play('gold'); break;
    case 'nogold': audio.play('nogold'); break;
    case 'levelup': audio.play('levelup'); break;
    case 'jump': audio.play('jump'); break;
    case 'dash': audio.play('dash'); break;
    case 'warn': audio.play('warn'); break;
    case 'slam': audio.play('slam'); break;
    case 'lightning': case 'strike': audio.play('lightning'); break;
    case 'beacon': audio.play(ev.phase === 'start' ? 'beacon' : 'ready'); break;
    case 'boss': audio.play('boss'); break;
    case 'death': audio.play('death'); break;
    case 'throw': audio.play('throw'); break;
    case 'quake': audio.play('quake'); break;
    case 'cone': audio.play('cone'); break;
    case 'revive': audio.play('revive'); break;
    case 'stage': audio.play('stage'); break;
    case 'autel': audio.play(ev.win ? 'chest' : 'nogold'); break;
    case 'slash': audio.play('slash', { heavy: ev.kind === 'slash3' || ev.kind === 'upper', hits: ev.hits }); break;
    case 'hook': audio.play('hook'); break;
    case 'blink': audio.play('blink'); break;
    case 'eviscHit': audio.play('evisc'); break;
    case 'rain': audio.play('rain'); break;
    case 'overcharge': audio.play('overcharge'); break;
  }
}

// ------------------------------------------------------------------ boucle
let last = performance.now();
let menuT = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fpsAcc += dt;
  fpsN++;
  if (fpsAcc > 0.5) { fpsShow = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }

  const playing = game && (state === 'play' || state === 'end' || state === 'pause' || (state === 'options' && optionsReturn === 'pause'));
  const g = playing ? game : menuGame;
  camera.fovBase = S.fov;
  const W = canvas.clientWidth, H = canvas.clientHeight;

  if (state === 'play') {
    const inp = input.frame();
    if (BOT && botInput) {
      Object.assign(inp, botInput(dt));
      input.yaw = inp.yaw;
      input.pitch = inp.pitch;
    }
    if (input.down('Tab')) hud.tab(game, true); else hud.tab(game, false);
    let rem = dt;
    let first = true;
    while (rem > 1e-4) {
      const step = Math.min(rem, 1 / 60);
      game.update(step, inp);
      if (first) { inp.jump = false; inp.interact = false; first = false; }
      rem -= step;
    }
    for (const ev of game.events) {
      world.onEvent(ev, game);
      hud.onEvent(ev, game);
      sound(ev);
      if (ev.t === 'item' && !save.discovered.includes(ev.id)) { save.discovered.push(ev.id); writeSave(save); }
    }
    game.events.length = 0;
    if (game.over) {
      endTimer += dt;
      if (endTimer > (game.over.win ? 0.8 : 2.2)) endScreen();
    }
    audio.updateMusic(dt, game);
    document.getElementById('lockHint').style.display = input.locked ? 'none' : 'block';
    input.endFrame();
  } else if (!playing) {
    if (state === 'select' && showcase) {
      updateShowcase(dt);
      input.endFrame();
    } else {
    // Caméra du menu : survol lent de la planète
    menuGame.player.alive = false;
    menuT += dt;
    const T = menuGame.terrain;
    const b = menuGame.beacon;
    const a = menuT * 0.05;
    const cx = b.x + Math.cos(a) * 55, cz = b.z + Math.sin(a) * 55;
    const cy = Math.max(T.height(cx, cz) + 6, b.y + 14);
    const dir = norm([b.x - cx, b.y + 6 - cy, b.z - cz]);
    menuGame.cam = { pos: [cx, cy, cz], dir, dist: 6 };
    input.endFrame();
    }
  } else {
    input.endFrame();
  }

  camera.update(g, W / Math.max(1, H), world.shake, dt, now / 1000);
  world.draw(g, state === 'pause' ? 0 : dt, camera);
  renderer.render(camera, envFor(g.biome), now / 1000);
  if (playing && state !== 'title') hud.update(game, camera, state === 'play' ? dt : 0, state === 'play' ? { sprint: S.autoSprint } : null);
  const fpsEl = document.getElementById('fps');
  fpsEl.textContent = S.showFps ? `${fpsShow} IPS · ${renderer.stats.draws} appels · ${(renderer.stats.tris / 1000).toFixed(0)} k triangles` : '';
}

titleScreen();
world.setStage(menuGame);
requestAnimationFrame(frame);

// Accès de débogage dans la console : window.derive
window.derive = {
  get game() { return game; },
  get state() { return state; },
  get menuGame() { return menuGame; },
  start: (surv = 'vigie', diff = 'tempete') => { selSurvivor = surv; selDiff = diff; startRun(); },
  give: (id, n = 1) => { for (let i = 0; i < n; i++) game.addItem(id); },
  gold: (n = 1000) => { game.player.gold += n; },
  god: () => { game.player.invuln = 1e9; },
  renderer,
  world,
  camera,
};
