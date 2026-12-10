// Clavier, souris et verrouillage du pointeur. Les touches sont lues par position (e.code),
// donc ZQSD sur un clavier AZERTY correspond automatiquement à WASD sur QWERTY.

export class Input {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = [false, false, false];
    this.mousePressed = [false, false, false];
    this.yaw = 0;
    this.pitch = 0;
    this.locked = false;
    this.onUnlock = null;
    this.enabled = false;

    window.addEventListener('keydown', (e) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && this.enabled) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse = [false, false, false];
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked) {
        this.lock();
        return;
      }
      this.mouse[e.button] = true;
      this.mousePressed[e.button] = true;
    });
    window.addEventListener('mouseup', (e) => (this.mouse[e.button] = false));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked) {
        this.mouse = [false, false, false];
        if (this.onUnlock) this.onUnlock();
      }
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked || !this.enabled) return;
      const s = 0.0022 * this.settings.sensitivity;
      this.yaw -= e.movementX * s;
      this.pitch -= e.movementY * s * (this.settings.invertY ? -1 : 1);
      this.pitch = Math.max(-1.25, Math.min(1.1, this.pitch));
    });
  }

  lock() {
    try {
      const r = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (r && r.catch) r.catch(() => this.canvas.requestPointerLock());
    } catch {
      this.canvas.requestPointerLock();
    }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  down(code) {
    return this.keys.has(code);
  }

  hit(code) {
    return this.pressed.has(code);
  }

  // Construit l'entrée pour la simulation et vide les appuis ponctuels.
  frame() {
    const k = (c) => this.keys.has(c);
    const mv = [0, 0];
    if (k('KeyW') || k('ArrowUp')) mv[1] += 1;
    if (k('KeyS') || k('ArrowDown')) mv[1] -= 1;
    if (k('KeyA') || k('ArrowLeft')) mv[0] -= 1;
    if (k('KeyD') || k('ArrowRight')) mv[0] += 1;
    if (this.hit('KeyC')) this.settings.autoSprint = !this.settings.autoSprint;
    const input = {
      move: mv,
      yaw: this.yaw,
      pitch: this.pitch,
      fire1: this.mouse[0],
      fire2: this.mouse[2] || this.mousePressed[2],
      utility: k('ShiftLeft') || k('ShiftRight'),
      utilityHit: this.hit('ShiftLeft') || this.hit('ShiftRight'),
      special: k('KeyR') || this.mouse[1],
      jump: this.hit('Space'),
      sprint: this.settings.autoSprint,
      interact: this.hit('KeyE') || this.hit('KeyF'),
    };
    this.mousePressed = [false, false, false];
    return input;
  }

  endFrame() {
    this.pressed.clear();
  }
}
