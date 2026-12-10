// Animation procédurale des survivants : marche avec genoux, appuis selon la direction,
// inclinaisons, poses propres à chaque compétence, chutes, impacts et mort.
import { compose, mul } from '../engine/math.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (k) => k * k * (3 - 2 * k);
const lerpTo = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

// petite réserve de matrices pour éviter les allocations à chaque image
const POOL = Array.from({ length: 48 }, () => new Float32Array(16));
let pi = 0;
const tmp = () => POOL[pi++ % POOL.length];

function m(x, y, z, yaw = 0, pitch = 0, roll = 0, s = 1) {
  return compose(tmp(), x, y, z, yaw, s, s, s, pitch, roll);
}
function mm(a, b) {
  return mul(tmp(), a, b);
}

// Dessine un humanoïde à partir d'une pose.
export function drawHumanoid(set, pose, tint = [1, 1, 1], emi = 0) {
  const [r, g, b] = tint;
  let base = m(pose.pos[0], pose.pos[1], pose.pos[2], pose.yaw, 0, 0, set.scale);
  if (pose.body) {
    const pv = pose.bodyPivot ?? 0.9;
    base = mm(base, m(0, pv + (pose.bodyLift || 0), 0, pose.body.yaw || 0, pose.body.pitch || 0, pose.body.roll || 0));
    base = mm(base, m(0, -pv, 0));
  }
  const hipY = set.hip - pose.crouch;
  // jambes : on plie les genoux pour garder les pieds au sol quand le bassin descend
  const L = set.thighLen;
  const bend = pose.crouch > 0 ? Math.acos(clamp(1 - pose.crouch / (2 * L), -1, 1)) : 0;
  const low = mm(base, m(0, hipY, 0, pose.legYaw));
  for (const side of [1, -1]) {
    const leg = side === 1 ? pose.legL : pose.legR;
    const th = mm(low, m(set.hipX * side, 0, 0, 0, leg.thigh - bend, leg.roll || 0));
    set.thigh.push(th, r, g, b, emi);
    set.shin.push(mm(th, m(0, -L, 0, 0, leg.knee + bend * 2)), r, g, b, emi);
  }
  // haut du corps : pivot à la hanche
  let up = mm(base, m(0, hipY, 0, pose.twist, pose.lean, pose.side));
  up = mm(up, m(0, -set.hip, 0));
  set.torso.push(up, r, g, b, emi);
  const [sx, sy, sz] = set.shoulder;
  const aR = pose.armR, aL = pose.armL;
  set.armR.push(mm(up, m(-sx, sy, sz + (aR.ext || 0), aR.yaw, aR.pitch, aR.roll || 0)), r, g, b, emi);
  set.armL.push(mm(up, m(sx, sy, sz + (aL.ext || 0), aL.yaw, aL.pitch, aL.roll || 0)), r, g, b, emi);
  if (set.cape && set.capeAt) {
    const [cx, cy, cz] = set.capeAt;
    set.cape.push(mm(up, m(cx, cy, cz, 0, pose.cape, pose.capeRoll || 0)), r, g, b, emi);
  }
  return up;
}

const arm = (pitch = 0, yaw = 0, roll = 0, ext = 0) => ({ pitch, yaw, roll, ext });

export class SurvivorAnim {
  constructor() {
    this.reset();
  }

  reset() {
    this.phase = 0;
    this.legs = { tL: 0, kL: 0, tR: 0, kR: 0 };
    this.arms = { L: arm(), R: arm() };
    this.lean = 0;
    this.side = 0;
    this.legYaw = 0;
    this.cape = 0.2;
    this.crouch = 0;
    this.flinch = 0;
    this.land = 0;
    this.recoil = [0, 0];
    this.lastFire = 9;
    this.death = -1;
    this.time = 0;
  }

  event(ev) {
    switch (ev.t) {
      case 'hurt': this.flinch = 1; break;
      case 'land': this.land = clamp(ev.v / 26, 0.3, 1); break;
      case 'shot': this.recoil[ev.kind === 'pistol' && this.hand === 0 ? 0 : 1] = 1; this.lastFire = 0; break;
      case 'slash': case 'throw': this.lastFire = 0; break;
      case 'death': this.death = 0; break;
      case 'revive': this.death = -1; break;
    }
  }

  // p : état du joueur (ou d'un mannequin pour l'écran de sélection)
  pose(p, survId, set, dt) {
    this.time += dt;
    this.hand = p.hand;
    this.lastFire += dt;
    this.flinch = Math.max(0, this.flinch - dt * 4);
    this.land = Math.max(0, this.land - dt * 3.5);
    this.recoil[0] = Math.max(0, this.recoil[0] - dt * 8);
    this.recoil[1] = Math.max(0, this.recoil[1] - dt * 6);
    const fwd = [Math.sin(p.yaw), Math.cos(p.yaw)];
    const right = [-Math.cos(p.yaw), Math.sin(p.yaw)];
    const vx = p.vel[0], vz = p.vel[2];
    const sp = Math.hypot(vx, vz);
    const lf = vx * fwd[0] + vz * fwd[1];
    const ls = vx * right[0] + vz * right[1];
    const act = p.act;
    const k = act ? clamp(act.t / act.dur, 0, 1) : 0;
    const aim = -p.pitch;
    const ground = p.grounded;

    // ---------------------------------------------------------------- jambes
    let ang = Math.atan2(ls, lf);
    let dir = 1;
    if (Math.abs(ang) > Math.PI / 2 + 0.25) { ang -= Math.PI * Math.sign(ang); dir = -1; }
    const walking = ground && sp > 0.6;
    this.legYaw = lerpTo(this.legYaw, walking ? clamp(-ang, -1.1, 1.1) : 0, 10, dt);
    if (ground) this.phase += dir * sp * dt * 1.35;
    const A = clamp(sp / 7, 0, 1.35) * (p.sprinting ? 0.62 : 0.5);
    let tL, kL, tR, kR;
    if (walking) {
      const s1 = Math.sin(this.phase), c1 = Math.cos(this.phase);
      tL = -s1 * A; tR = s1 * A;
      kL = Math.max(0, c1 * dir) * A * 1.5 + 0.06;
      kR = Math.max(0, -c1 * dir) * A * 1.5 + 0.06;
    } else if (!ground) {
      const rising = p.vel[1] > 2;
      tL = rising ? -0.8 : -0.3; kL = rising ? 1.3 : 0.5;
      tR = rising ? 0.05 : 0.2; kR = rising ? 0.7 : 0.35;
    } else {
      tL = 0.02; kL = 0.05; tR = -0.04; kR = 0.08;
    }
    const bob = walking ? Math.abs(Math.cos(this.phase)) * 0.05 * clamp(sp / 5, 0, 1.2) : Math.sin(this.time * 2) * 0.008;

    // ---------------------------------------------------------------- torse
    let lean = clamp(lf / 11, -0.12, 0.22) + (p.sprinting ? 0.1 : 0);
    let side = clamp(ls / 22, -0.14, 0.14);
    let twist = 0;
    let crouch = this.land * 0.28 - bob;
    let body = null, bodyPivot = 0.9, bodyLift = 0;
    let cape = 0.15 + clamp(sp / 12, 0, 1) * 0.9 + (ground ? 0 : 0.35) + Math.sin(this.time * 3) * 0.04;
    let hidden = false;

    // ---------------------------------------------------------------- bras par défaut
    const aiming = this.lastFire < 1.1 || p.firing > 0 || (!p.sprinting && sp > 0.5);
    let L, R;
    const swing = Math.sin(this.phase);
    if (set.sword) {
      R = p.sprinting || !aiming ? arm(2.1 + swing * 0.3, -0.25, 0) : arm(1.3, -0.3, 0.2);
      L = walking ? arm(1.35 - swing * 0.6 * (sp / 8), 0.15) : arm(1.2, 0.2);
    } else if (aiming) {
      const rr = this.recoil[1] * (set.heavy ? 0.5 : 0.3), rl = this.recoil[0] * 0.3;
      if (set.dual) {
        R = arm(aim - rr, 0.05);
        L = arm(aim - rl, -0.05);
      } else if (set.archer) {
        L = arm(aim, -0.05, -0.25);
        R = arm(aim + 0.1, 0.85, 0, -0.1);
      } else {
        R = arm(aim - rr, 0.05, 0, -rr * 0.3);
        L = arm(aim + 0.15, -0.55);
      }
    } else {
      const a = sp < 0.5 ? 0.15 : 0.7;
      R = arm(1.25 + swing * a, -0.12);
      L = arm(1.25 - swing * a, 0.12);
      if (!ground) { R = arm(0.5, -0.5, 0.3); L = arm(0.5, 0.5, -0.3); }
    }

    // ---------------------------------------------------------------- poses des compétences
    const name = act ? act.name : null;
    const motion = p.motion;
    if (motion && motion.hidden) hidden = true;
    if (p.evisc) hidden = true;
    switch (name) {
      case 'throw':
        R = arm(-2.5 + ease(k) * 2.8, 0.1);
        L = arm(-0.5, -0.3);
        twist = -0.4 + ease(k) * 0.7;
        break;
      case 'push':
        R = arm(-0.15, 0.15, 0, 0.25 * (1 - k));
        L = arm(-0.15, -0.15, 0, 0.25 * (1 - k));
        lean += 0.2 * (1 - k);
        break;
      case 'roar':
        R = arm(-0.5, -1.2);
        L = arm(-0.5, 1.2);
        lean -= 0.25 * Math.sin(k * Math.PI);
        break;
      case 'bow':
        L = arm(aim, -0.05, -0.25, 0.05);
        R = k < 0.35 ? arm(aim + 0.1, 0.35, 0, 0.1) : arm(aim + 0.1, 0.35 + (k - 0.35) * 0.8, 0, -0.15);
        twist = -0.15;
        break;
      case 'skyshot':
        L = arm(-1.3, -0.05, -0.2);
        R = arm(-1.2, 0.6);
        lean -= 0.2;
        break;
      case 'grapple':
      case 'hop':
        break;
      case 'leap':
        R = arm(-2.6, -0.2);
        L = arm(-2.6, 0.2);
        crouch -= 0;
        break;
      case 'land':
        R = arm(1.1, -0.2);
        L = arm(1.1, 0.2);
        crouch += 0.45 * (1 - k);
        lean += 0.3 * (1 - k);
        break;
      case 'swing': {
        const e = ease(Math.min(1, k * 1.6));
        if (act.step === 0) { R = arm(-0.1, -1.5 + e * 3.0, 1.5); twist = -0.6 + e * 1.1; }
        else if (act.step === 1) { R = arm(0.05, 1.4 - e * 3.0, -1.5); twist = 0.6 - e * 1.1; }
        else { R = arm(-2.7 + e * 3.6, 0, 0); lean += -0.1 + e * 0.4; crouch += e * 0.15; }
        L = arm(0.6, 0.4);
        break;
      }
      case 'thrust': {
        const e = Math.sin(Math.min(1, k * 1.5) * Math.PI);
        R = arm(aim * 0.6, -0.1, 0, e * 0.45);
        L = arm(0.9, 0.5);
        lean += e * 0.25;
        twist = -0.35 * e;
        break;
      }
      case 'upper':
        R = arm(1.0 - ease(Math.min(1, k * 1.8)) * 3.8, -0.1);
        L = arm(0.3, 0.5);
        lean -= 0.3 * k;
        break;
      case 'whirl':
        body = { yaw: -k * Math.PI * 4 };
        R = arm(0.1, -1.5, 1.5);
        L = arm(0.1, 1.4);
        crouch += 0.15;
        break;
    }

    // ---------------------------------------------------------------- mouvements spéciaux
    if (motion) {
      const mk = clamp(motion.t / motion.dur, 0, 1);
      switch (motion.kind) {
        case 'roll':
          body = { pitch: mk * Math.PI * 2 };
          bodyPivot = 0.55;
          crouch += 0.35;
          tL = -1.4; kL = 2.2; tR = -1.4; kR = 2.2;
          R = arm(0.2, -0.3); L = arm(0.2, 0.3);
          break;
        case 'dive':
          body = { pitch: 1.25 * Math.min(1, mk * 3) };
          R = arm(-1.4, -0.1); L = arm(-1.4, 0.1);
          tL = 0.25; kL = 0.3; tR = 0.45; kR = 0.5;
          break;
        case 'slide':
          crouch += 0.48;
          lean -= 0.42;
          tL = -1.35; kL = 0.1; tR = 0.2; kR = 1.9;
          side += 0.12;
          break;
        case 'charge':
          lean += 0.5;
          L = arm(0.2, -0.9, 0.3);
          R = arm(0.6, -0.4);
          break;
        case 'lunge': {
          const vy = motion.dir[1];
          body = { pitch: 0.75 - vy * 0.9 };
          R = arm(0.5, -1.3, 1.2);
          L = arm(0.9, 0.6);
          tL = 0.5; kL = 0.9; tR = 0.7; kR = 1.0;
          cape += 0.8;
          break;
        }
        case 'blink':
          hidden = true;
          break;
      }
    }
    if (p.grapple) {
      // le bras pointe vers le point d'ancrage
      const a = p.grapple.anchor;
      const dx = a[0] - p.pos[0], dy = a[1] - (p.pos[1] + 1.4), dz = a[2] - p.pos[2];
      const yawTo = Math.atan2(dx, dz) - p.yaw;
      const pitchTo = -Math.atan2(dy, Math.hypot(dx, dz));
      R = arm(pitchTo, yawTo);
      L = arm(0.4, 0.6);
      tL = -0.6; kL = 0.9; tR = 0.2; kR = 0.5;
      lean += 0.15;
    }
    if (p.leap) {
      tL = -0.9; kL = 1.5; tR = -0.5; kR = 1.2;
    }

    // impact reçu
    lean -= this.flinch * 0.3;
    // mort : chute en arrière
    if (this.death >= 0) {
      this.death += dt;
      const d = ease(Math.min(1, this.death / 0.7));
      body = { pitch: -1.45 * d, roll: 0.25 * d };
      bodyPivot = 0.15;
      bodyLift = -0.15 * d;
      R = arm(-0.2 * d + 1.2 * (1 - d), -0.9 * d);
      L = arm(-0.2 * d + 1.2 * (1 - d), 0.9 * d);
      tL = -0.3 * d; kL = 0.6 * d; tR = 0.1; kR = 0.2;
      crouch = 0;
    }

    // ---------------------------------------------------------------- lissage
    const fast = name === 'swing' || name === 'thrust' || name === 'upper' || name === 'throw' || (motion && motion.kind === 'roll');
    const rate = fast ? 40 : 16;
    for (const s of ['L', 'R']) {
      const tgt = s === 'L' ? L : R;
      const cur = this.arms[s];
      cur.pitch = lerpTo(cur.pitch, tgt.pitch, rate, dt);
      cur.yaw = lerpTo(cur.yaw, tgt.yaw, rate, dt);
      cur.roll = lerpTo(cur.roll, tgt.roll || 0, rate, dt);
      cur.ext = lerpTo(cur.ext, tgt.ext || 0, rate, dt);
    }
    const lr = walking ? 30 : 14;
    const lg = this.legs;
    lg.tL = lerpTo(lg.tL, tL, lr, dt); lg.kL = lerpTo(lg.kL, kL, lr, dt);
    lg.tR = lerpTo(lg.tR, tR, lr, dt); lg.kR = lerpTo(lg.kR, kR, lr, dt);
    this.lean = lerpTo(this.lean, lean, 10, dt);
    this.side = lerpTo(this.side, side, 8, dt);
    this.crouch = lerpTo(this.crouch, crouch, 14, dt);
    this.cape = lerpTo(this.cape, clamp(cape, 0.05, 1.5), 6, dt);
    this.twist = lerpTo(this.twist || 0, twist, rate, dt);

    return {
      pos: p.pos, yaw: p.yaw, hidden, body, bodyPivot, bodyLift,
      crouch: Math.max(-0.05, this.crouch), lean: this.lean, side: this.side, twist: this.twist, legYaw: this.legYaw,
      legL: { thigh: lg.tL, knee: lg.kL }, legR: { thigh: lg.tR, knee: lg.kR },
      armL: this.arms.L, armR: this.arms.R, cape: this.cape,
    };
  }
}
