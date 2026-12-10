// Un joueur automatique simple, utilisé par les tests (Node et navigateur).
export function makeBot(g, opts = {}) {
  const st = { target: null, retarget: 0, strafe: 1, strafeT: 0, jumpT: 0 };
  return function botInput(dt) {
    const p = g.player;
    const input = { move: [0, 0], yaw: p.yaw, pitch: p.pitch, fire1: false, fire2: false, utility: false, utilityHit: false, special: false, jump: false, sprint: true, interact: false };
    if (!p.alive) return input;
    // Cible : ennemi le plus proche
    st.retarget -= dt;
    if (st.retarget <= 0 || !st.target || !st.target.alive) {
      st.retarget = 0.4;
      let best = null, bd = 70;
      for (const e of g.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.pos[0] - p.pos[0], e.pos[2] - p.pos[2]);
        const w = e.def.boss ? d * 0.6 : d;
        if (w < bd) { bd = w; best = e; }
      }
      st.target = best;
    }
    // Destination : coffre abordable, sinon balise
    const b = g.beacon;
    let dest = null;
    if (b.state === 'ready') dest = b;
    else if (b.state === 'charging') dest = { x: b.x + Math.cos(g.time * 0.3) * 12, z: b.z + Math.sin(g.time * 0.3) * 12 };
    else {
      let best = null, bd = Infinity;
      for (const it of g.inters) {
        if (it.used) continue;
        const c = g.interCost(it);
        if (c > p.gold) continue;
        const d = Math.hypot(it.x - p.pos[0], it.z - p.pos[2]);
        if (d < bd) { bd = d; best = it; }
      }
      if (best && (g.stageTime < (opts.farm ?? 240) || bd < 30)) dest = best;
      else if (g.stageTime > (opts.farm ?? 240) || !best) dest = b;
    }
    let lookYaw = p.yaw, lookPitch = 0;
    if (st.target) {
      const c = g.enemyCenter(st.target);
      const eye = g.cam.pos;
      const dx = c[0] - eye[0], dy = c[1] - eye[1], dz = c[2] - eye[2];
      lookYaw = Math.atan2(dx, dz);
      lookPitch = Math.atan2(dy, Math.hypot(dx, dz));
      input.fire1 = true;
      input.fire2 = true;
      input.special = Math.hypot(dx, dz) < 35;
    } else if (dest) {
      lookYaw = Math.atan2(dest.x - p.pos[0], dest.z - p.pos[2]);
    }
    input.yaw = lookYaw;
    input.pitch = lookPitch;
    if (dest) {
      const want = Math.atan2(dest.x - p.pos[0], dest.z - p.pos[2]);
      const rel = want - lookYaw;
      input.move = [-Math.sin(rel), Math.cos(rel)];
      const d = Math.hypot(dest.x - p.pos[0], dest.z - p.pos[2]);
      if (d < 3 && dest !== null && (dest.type || dest === b)) input.interact = true;
    }
    st.strafeT -= dt;
    if (st.strafeT <= 0) { st.strafeT = 1 + Math.random() * 2; st.strafe *= -1; }
    if (st.target && Math.hypot(st.target.pos[0] - p.pos[0], st.target.pos[2] - p.pos[2]) < 12) {
      input.move[0] += st.strafe * 0.8;
      input.move[1] -= 0.4;
    }
    st.jumpT -= dt;
    if (st.jumpT <= 0) { st.jumpT = 2 + Math.random() * 3; input.jump = true; }
    st.utilT = (st.utilT ?? 2) - dt;
    if (p.hp < p.maxHp * 0.4 || (opts.mobile && st.utilT <= 0)) {
      input.utility = true;
      input.utilityHit = true;
      st.utilT = 1.5 + Math.random() * 2;
    } else if (p.dashCombo && Math.random() < 0.15) input.utilityHit = true;
    if (b.state === 'idle' && g.stageTime > (opts.farm ?? 240) && Math.hypot(b.x - p.pos[0], b.z - p.pos[2]) < 4) input.interact = true;
    return input;
  };
}
