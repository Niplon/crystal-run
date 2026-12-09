// Keyboard, mouse and touch input.
// Touch: a floating joystick on the left half, camera drag on the right half, and a jump button.
export class Input {
  constructor(el, { joyBase, joyKnob, jumpBtn, actBtn }) {
    this.keys = new Set();
    this.move = { x: 0, y: 0 };
    this.jumpQueued = false;
    this.actQueued = false;      // eat / catch / talk
    this.look = { dx: 0, dy: 0 };   // camera drag since last frame, in pixels
    this.zoom = 0;
    this.lastLook = -1e9;           // time of the last manual camera move
    this.enabled = false;
    this.joy = null;                // {id, ox, oy, x, y}
    this.drag = null;               // {id, x, y}

    addEventListener('keydown', e => {
      if (!this.enabled) return;
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if ((k === ' ' || e.code === 'Space') && !e.repeat) this.jumpQueued = true;
      if ((e.code === 'KeyE' || e.key === 'Enter') && !e.repeat) this.actQueued = true;
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    el.addEventListener('pointerdown', e => {
      if (!this.enabled || e.target.closest('button,a')) return;
      el.setPointerCapture?.(e.pointerId);
      const touch = e.pointerType !== 'mouse';
      if (touch && e.clientX < innerWidth * 0.45 && !this.joy) {
        this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
        joyBase.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
        joyKnob.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
        joyBase.hidden = joyKnob.hidden = false;
      } else if (!this.drag) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    el.addEventListener('pointermove', e => {
      if (this.joy && e.pointerId === this.joy.id) {
        let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy;
        const d = Math.hypot(dx, dy), R = 55;
        if (d > R) { dx *= R / d; dy *= R / d; }
        this.joy.x = dx / R; this.joy.y = -dy / R;
        joyKnob.style.transform = `translate(${this.joy.ox + dx}px,${this.joy.oy + dy}px)`;
      } else if (this.drag && e.pointerId === this.drag.id) {
        this.look.dx += e.clientX - this.drag.x; this.look.dy += e.clientY - this.drag.y;
        this.drag.x = e.clientX; this.drag.y = e.clientY; this.lastLook = performance.now();
      }
    });
    const end = e => {
      if (this.joy && e.pointerId === this.joy.id) { this.joy = null; joyBase.hidden = joyKnob.hidden = true; }
      if (this.drag && e.pointerId === this.drag.id) this.drag = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', e => { e.preventDefault(); this.zoom += Math.sign(e.deltaY); }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());

    jumpBtn.addEventListener('pointerdown', e => { e.preventDefault(); if (this.enabled) this.jumpQueued = true; });
    actBtn.addEventListener('pointerdown', e => { e.preventDefault(); if (this.enabled) this.actQueued = true; });
  }

  /** Read and reset this frame's input. */
  poll() {
    const k = c => this.keys.has(c);
    let x = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    let y = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    if (this.joy) {
      // small dead zone so a resting thumb doesn't drift
      const m = Math.hypot(this.joy.x, this.joy.y);
      if (m > 0.15) { x = this.joy.x; y = this.joy.y; }
    }
    this.move.x = x; this.move.y = y;
    const out = { move: this.move, jump: this.jumpQueued, act: this.actQueued, look: { ...this.look }, zoom: this.zoom };
    this.jumpQueued = this.actQueued = false; this.look.dx = this.look.dy = 0; this.zoom = 0;
    return out;
  }

  reset() { this.keys.clear(); this.joy = null; this.drag = null; this.jumpQueued = this.actQueued = false; }
}
