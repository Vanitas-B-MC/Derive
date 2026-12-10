// Sons et musique entièrement synthétisés avec la Web Audio API (aucun fichier audio).

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Audio {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.last = {};
    this.music = { next: 0, chordT: 0, chord: 0, scale: [0, 3, 5, 7, 10], root: 45, intensity: 0 };
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.mus = ctx.createGain();
    this.mus.connect(this.master);
    // Réverbération simple pour l'ambiance
    this.verb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.2;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
    }
    this.verb.buffer = ir;
    const vg = ctx.createGain();
    vg.gain.value = 0.35;
    this.verb.connect(vg);
    vg.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.sfx.gain.value = this.settings.sfx * 0.6;
    this.mus.gain.value = this.settings.music * 0.35;
  }

  ok(name, gap) {
    if (!this.ctx) return false;
    const t = this.ctx.currentTime;
    if (this.last[name] && t - this.last[name] < gap) return false;
    this.last[name] = t;
    return true;
  }

  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  tone({ type = 'sine', f = 440, f2 = null, dur = 0.2, vol = 0.3, attack = 0.005, delay = 0, out = null, filter = null, verb = 0 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    const g = ctx.createGain();
    this.env(g, t, attack, vol, dur);
    let node = o;
    if (filter) {
      const bq = ctx.createBiquadFilter();
      bq.type = filter.type || 'lowpass';
      bq.frequency.value = filter.f;
      bq.Q.value = filter.q || 1;
      o.connect(bq);
      node = bq;
    }
    node.connect(g);
    g.connect(out || this.sfx);
    if (verb) {
      const vg = ctx.createGain();
      vg.gain.value = verb;
      g.connect(vg);
      vg.connect(this.verb);
    }
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  noiseHit({ dur = 0.2, vol = 0.3, f = 2000, f2 = null, type = 'lowpass', q = 1, delay = 0, verb = 0 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const bq = ctx.createBiquadFilter();
    bq.type = type;
    bq.frequency.setValueAtTime(f, t);
    if (f2) bq.frequency.exponentialRampToValueAtTime(f2, t + dur);
    bq.Q.value = q;
    const g = ctx.createGain();
    this.env(g, t, 0.003, vol, dur);
    s.connect(bq);
    bq.connect(g);
    g.connect(this.sfx);
    if (verb) {
      const vg = ctx.createGain();
      vg.gain.value = verb;
      g.connect(vg);
      vg.connect(this.verb);
    }
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  play(name, o = {}) {
    if (!this.ctx) return;
    switch (name) {
      case 'pistol':
        if (!this.ok(name, 0.03)) return;
        this.tone({ type: 'square', f: 900, f2: 180, dur: 0.07, vol: 0.12, filter: { f: 3000 } });
        this.noiseHit({ dur: 0.05, vol: 0.12, f: 4000, type: 'highpass' });
        break;
      case 'shotgun':
        this.noiseHit({ dur: 0.25, vol: 0.45, f: 2500, f2: 300 });
        this.tone({ type: 'sine', f: 140, f2: 50, dur: 0.2, vol: 0.4 });
        break;
      case 'pierce':
        this.tone({ type: 'sawtooth', f: 300, f2: 1800, dur: 0.18, vol: 0.18, filter: { f: 4000 } });
        this.noiseHit({ dur: 0.3, vol: 0.2, f: 6000, f2: 1500, type: 'bandpass', q: 3, verb: 0.3 });
        break;
      case 'bow':
        if (!this.ok(name, 0.05)) return;
        this.tone({ type: 'triangle', f: 330, f2: 180, dur: 0.12, vol: 0.12 });
        this.noiseHit({ dur: 0.1, vol: 0.08, f: 2500, f2: 800, type: 'bandpass', q: 2 });
        break;
      case 'ballista':
        this.tone({ type: 'sawtooth', f: 200, f2: 60, dur: 0.3, vol: 0.2, filter: { f: 1500 } });
        this.noiseHit({ dur: 0.35, vol: 0.3, f: 3000, f2: 400, verb: 0.3 });
        break;
      case 'carabine':
        this.noiseHit({ dur: 0.18, vol: 0.32, f: 3500, f2: 500 });
        this.tone({ type: 'square', f: 300, f2: 80, dur: 0.15, vol: 0.18, filter: { f: 2000 }, verb: 0.2 });
        break;
      case 'nail':
        if (!this.ok(name, 0.05)) return;
        this.tone({ type: 'square', f: 1400, f2: 600, dur: 0.03, vol: 0.06, filter: { f: 4000 } });
        break;
      case 'slash':
        if (!this.ok(name, 0.05)) return;
        this.noiseHit({ dur: 0.16, vol: o.heavy ? 0.3 : 0.2, f: 900, f2: 4000, type: 'bandpass', q: 1.5 });
        if (o.hits) this.tone({ type: 'triangle', f: 700, f2: 300, dur: 0.08, vol: 0.12 });
        break;
      case 'hook':
        this.tone({ type: 'square', f: 900, f2: 1500, dur: 0.1, vol: 0.08, filter: { f: 3000 } });
        this.noiseHit({ dur: 0.2, vol: 0.12, f: 5000, type: 'highpass' });
        break;
      case 'blink':
        if (!this.ok(name, 0.06)) return;
        this.tone({ type: 'sine', f: 600, f2: 1800, dur: 0.18, vol: 0.12, verb: 0.5 });
        break;
      case 'evisc':
        if (!this.ok(name, 0.04)) return;
        this.noiseHit({ dur: 0.08, vol: 0.18, f: 4000, f2: 1500, type: 'bandpass', q: 2 });
        break;
      case 'rain':
        this.noiseHit({ dur: 1.2, vol: 0.25, f: 6000, f2: 1500, type: 'bandpass', q: 1, verb: 0.4 });
        break;
      case 'overcharge':
        this.tone({ type: 'sawtooth', f: 100, f2: 800, dur: 0.5, vol: 0.18, filter: { f: 2000 }, verb: 0.4 });
        break;
      case 'hit':
        if (!this.ok(name, 0.04)) return;
        this.tone({ type: 'triangle', f: o.crit ? 1600 : 700, f2: o.crit ? 2200 : 400, dur: 0.05, vol: o.crit ? 0.14 : 0.07 });
        break;
      case 'kill':
        if (!this.ok(name, 0.05)) return;
        this.noiseHit({ dur: 0.18, vol: 0.2, f: 1800, f2: 200 });
        this.tone({ type: 'sine', f: 220, f2: 60, dur: 0.18, vol: 0.2 });
        break;
      case 'explosion':
        if (!this.ok(name, 0.06)) return;
        this.noiseHit({ dur: o.big ? 1.2 : 0.6, vol: o.big ? 0.6 : 0.4, f: 1200, f2: 80, verb: 0.4 });
        this.tone({ type: 'sine', f: 90, f2: 30, dur: o.big ? 0.8 : 0.4, vol: 0.5 });
        break;
      case 'eshot':
        if (!this.ok(name, 0.08)) return;
        this.tone({ type: 'sine', f: o.kind === 'laser' ? 500 : 260, f2: o.kind === 'laser' ? 200 : 520, dur: 0.18, vol: 0.12, verb: 0.2 });
        break;
      case 'hurt':
        if (!this.ok(name, 0.1)) return;
        this.tone({ type: 'square', f: 140, f2: 70, dur: 0.18, vol: 0.18, filter: { f: 900 } });
        this.noiseHit({ dur: 0.12, vol: 0.18, f: 900 });
        break;
      case 'item': {
        const r = o.rarity === 'legendaire' ? [0, 4, 7, 12, 16] : o.rarity === 'rare' ? [0, 4, 7, 12] : [0, 7, 12];
        r.forEach((n, i) => this.tone({ type: 'triangle', f: mtof(72 + n), dur: 0.25, vol: 0.14, delay: i * 0.07, verb: 0.5 }));
        break;
      }
      case 'chest':
        this.noiseHit({ dur: 0.3, vol: 0.2, f: 600, f2: 200, type: 'bandpass', q: 4 });
        this.tone({ type: 'sine', f: 880, dur: 0.4, vol: 0.12, delay: 0.1, verb: 0.5 });
        break;
      case 'gold':
        if (!this.ok(name, 0.07)) return;
        this.tone({ type: 'square', f: 1760, f2: 1760, dur: 0.05, vol: 0.04, filter: { f: 5000 } });
        this.tone({ type: 'square', f: 2350, dur: 0.08, vol: 0.04, delay: 0.04, filter: { f: 5000 } });
        break;
      case 'nogold':
        this.tone({ type: 'square', f: 200, f2: 150, dur: 0.15, vol: 0.1, filter: { f: 1200 } });
        break;
      case 'levelup':
        [0, 4, 7, 11, 14].forEach((n, i) => this.tone({ type: 'sawtooth', f: mtof(60 + n), dur: 0.3, vol: 0.08, delay: i * 0.06, filter: { f: 2500 }, verb: 0.6 }));
        break;
      case 'jump':
        if (!this.ok(name, 0.05)) return;
        this.noiseHit({ dur: 0.15, vol: 0.08, f: 600, f2: 1800, type: 'bandpass', q: 2 });
        break;
      case 'dash':
        this.noiseHit({ dur: 0.3, vol: 0.25, f: 400, f2: 2500, type: 'bandpass', q: 2 });
        break;
      case 'warn':
        if (!this.ok(name, 0.15)) return;
        this.tone({ type: 'sine', f: 1200, dur: 0.08, vol: 0.06 });
        break;
      case 'slam':
        this.tone({ type: 'sine', f: 70, f2: 30, dur: 0.6, vol: 0.55 });
        this.noiseHit({ dur: 0.5, vol: 0.35, f: 500, f2: 60, verb: 0.3 });
        break;
      case 'lightning':
        if (!this.ok(name, 0.06)) return;
        this.noiseHit({ dur: 0.25, vol: 0.25, f: 3000, type: 'highpass', verb: 0.3 });
        break;
      case 'beacon':
        this.tone({ type: 'sine', f: 55, f2: 40, dur: 2.5, vol: 0.5, verb: 0.6 });
        this.tone({ type: 'sawtooth', f: 110, f2: 220, dur: 2.5, vol: 0.12, filter: { f: 800 }, verb: 0.6 });
        break;
      case 'ready':
        [0, 7, 12, 19].forEach((n, i) => this.tone({ type: 'triangle', f: mtof(64 + n), dur: 0.6, vol: 0.12, delay: i * 0.12, verb: 0.7 }));
        break;
      case 'boss':
        this.tone({ type: 'sawtooth', f: 70, f2: 45, dur: 1.6, vol: 0.3, filter: { f: 400 }, verb: 0.6 });
        this.tone({ type: 'sawtooth', f: 73, f2: 47, dur: 1.6, vol: 0.3, filter: { f: 400 } });
        break;
      case 'death':
        [12, 7, 3, 0].forEach((n, i) => this.tone({ type: 'triangle', f: mtof(55 + n), dur: 0.5, vol: 0.15, delay: i * 0.18, verb: 0.7 }));
        break;
      case 'click':
        this.tone({ type: 'triangle', f: 900, dur: 0.04, vol: 0.08 });
        break;
      case 'throw':
        this.noiseHit({ dur: 0.15, vol: 0.12, f: 900, f2: 300, type: 'bandpass' });
        break;
      case 'quake':
        this.tone({ type: 'sine', f: 60, f2: 25, dur: 0.9, vol: 0.6 });
        this.noiseHit({ dur: 0.7, vol: 0.4, f: 700, f2: 50, verb: 0.4 });
        break;
      case 'cone':
        this.noiseHit({ dur: 0.35, vol: 0.35, f: 300, f2: 1500, type: 'bandpass', q: 1.5 });
        this.tone({ type: 'sine', f: 120, f2: 60, dur: 0.3, vol: 0.35 });
        break;
      case 'revive':
        [0, 5, 9, 12, 17, 21].forEach((n, i) => this.tone({ type: 'sine', f: mtof(60 + n), dur: 0.5, vol: 0.12, delay: i * 0.08, verb: 0.8 }));
        break;
      case 'stage':
        this.tone({ type: 'sine', f: 110, f2: 55, dur: 2, vol: 0.4, verb: 0.8 });
        break;
    }
  }

  // Musique d'ambiance générative : nappes + notes pincées sur la gamme de la planète.
  updateMusic(dt, game) {
    if (!this.ctx || this.settings.music <= 0) return;
    const m = this.music;
    const b = game.biome.music;
    m.root = b.root;
    m.scale = b.scale;
    const charging = game.beacon && game.beacon.state === 'charging';
    m.intensity += ((charging ? 1 : 0) - m.intensity) * Math.min(1, dt * 0.5);
    m.chordT -= dt;
    m.next -= dt;
    if (m.chordT <= 0) {
      m.chordT = 8;
      m.chord = (m.chord + (Math.random() < 0.5 ? 3 : 2)) % m.scale.length;
      const n = (i) => m.root + m.scale[(m.chord + i * 2) % m.scale.length] + (m.chord + i * 2 >= m.scale.length ? 12 : 0);
      for (let i = 0; i < 3; i++) {
        this.tone({ type: 'sawtooth', f: mtof(n(i)), dur: 8.5, vol: 0.05, attack: 2.5, out: this.mus, filter: { f: 500 + m.intensity * 500 }, verb: 0.4 });
        this.tone({ type: 'sawtooth', f: mtof(n(i)) * 1.006, dur: 8.5, vol: 0.04, attack: 2.5, out: this.mus, filter: { f: 450 }, verb: 0.4 });
      }
      this.tone({ type: 'sine', f: mtof(m.root - 12 + m.scale[m.chord]), dur: 8.5, vol: 0.12, attack: 1.5, out: this.mus });
    }
    if (m.next <= 0) {
      const fast = m.intensity > 0.5;
      m.next = fast ? 0.25 : 0.6 + Math.random() * 1.2;
      if (Math.random() < (fast ? 0.85 : 0.6)) {
        const deg = Math.floor(Math.random() * m.scale.length);
        const oct = Math.random() < 0.4 ? 24 : 12;
        this.tone({ type: 'triangle', f: mtof(m.root + oct + m.scale[deg]), dur: fast ? 0.3 : 0.9, vol: 0.06, out: this.mus, verb: 0.9 });
      }
      if (fast && Math.random() < 0.5) this.tone({ type: 'square', f: mtof(m.root - 12 + m.scale[m.chord]), dur: 0.18, vol: 0.05, out: this.mus, filter: { f: 300 } });
    }
  }
}
