// Caméra à la 3e personne (calculée par la simulation) + tremblement et effet de vitesse.
import { mat4, perspective, lookAt, mul, invert, transformPoint } from '../engine/math.js';

export class Camera {
  constructor() {
    this.proj = mat4();
    this.view = mat4();
    this.vp = mat4();
    this.invVP = mat4();
    this.fovBase = 72;
    this.fovKick = 0;
    this.pos = [0, 0, 0];
    this.dist = 6;
  }

  update(game, aspect, shake, dt, time) {
    const c = game.cam;
    const p = game.player;
    const targetKick = p.sprinting ? 7 : p.dash ? 10 : 0;
    this.fovKick += (targetKick - this.fovKick) * Math.min(1, dt * 6);
    const fov = ((this.fovBase + this.fovKick) * Math.PI) / 180;
    this.projScale = 0.5 / Math.tan(fov / 2);
    perspective(this.proj, fov, aspect, 0.1, 900);
    const s = shake * shake * 0.35;
    const j = [
      (Math.sin(time * 61) + Math.sin(time * 37)) * s,
      (Math.sin(time * 53) + Math.sin(time * 29)) * s,
      (Math.sin(time * 47) + Math.sin(time * 71)) * s,
    ];
    this.pos = [c.pos[0] + j[0], c.pos[1] + j[1], c.pos[2] + j[2]];
    const target = [this.pos[0] + c.dir[0] * 10, this.pos[1] + c.dir[1] * 10, this.pos[2] + c.dir[2] * 10];
    lookAt(this.view, this.pos, target);
    mul(this.vp, this.proj, this.view);
    invert(this.invVP, this.vp);
    this.dist = c.dist;
  }

  // Projette un point du monde à l'écran. Renvoie null s'il est derrière la caméra.
  project(p, w, h) {
    const r = transformPoint(this.vp, p);
    if (r[3] <= 0.05) return null;
    return { x: (r[0] * 0.5 + 0.5) * w, y: (1 - (r[1] * 0.5 + 0.5)) * h, depth: r[3] };
  }
}
