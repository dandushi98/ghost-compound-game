import { clamp } from './math.js';

const MOVE_KEYS = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0]
};

const STICK_RADIUS = 54;
const DEAD_ZONE = 0.16;
const TOUCH_LOOK = 0.0032;
const MOUSE_LOOK = 0.0022;

/**
 * One input surface for touch and desktop:
 *  - touch: left half drags a virtual stick, right half looks, buttons fire/aim/etc.
 *  - desktop: WASD + pointer-locked mouse.
 */
export class InputManager {
  constructor(opts) {
    this.canvas = opts.canvas;
    this.touchLayer = opts.touchLayer;
    this.stickEl = opts.stickEl;
    this.knobEl = opts.knobEl;
    this.settings = opts.settings;
    this.buttons = opts.buttons || {};
    this.isTouch =
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      (navigator.maxTouchPoints || 0) > 0;

    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };
    this.firing = false;
    this.aiming = false;
    this.sprintHeld = false;
    this.enabled = false;

    this.keys = new Set();
    this.actions = { jump: false, reload: false, swap: false, pause: false, weapon: -1 };

    this.pointers = new Map();
    this.stickPointer = null;
    this.stickOrigin = { x: 0, y: 0 };
    this.stickDefault = true;
    this.lookPointer = null;
    this.lookLast = { x: 0, y: 0 };
    this.pointerLocked = false;
    this.fireToggle = false;

    this.bound = false;
  }

  attach() {
    if (this.bound) return;
    this.bound = true;

    document.body.classList.toggle('touch', this.isTouch);

    // ── touch surface ───────────────────────────────────────────
    const layer = this.touchLayer;
    layer.addEventListener('pointerdown', (e) => this._onLayerDown(e), { passive: false });
    layer.addEventListener('pointermove', (e) => this._onLayerMove(e), { passive: false });
    layer.addEventListener('pointerup', (e) => this._onLayerUp(e), { passive: false });
    layer.addEventListener('pointercancel', (e) => this._onLayerUp(e), { passive: false });
    layer.addEventListener('pointerleave', (e) => this._onLayerUp(e), { passive: false });

    // ── buttons ────────────────────────────────────────────────
    const hold = (el, onDown, onUp) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.add('pressed');
        try {
          el.setPointerCapture(e.pointerId);
        } catch (err) {
          /* not critical */
        }
        onDown && onDown(e);
      });
      const up = (e) => {
        el.classList.remove('pressed');
        onUp && onUp(e);
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };

    hold(
      this.buttons.fire,
      () => {
        if (!this.enabled) return;
        if (this.settings.fireMode === 'toggle') {
          this.fireToggle = !this.fireToggle;
          this.firing = this.fireToggle;
        } else {
          this.firing = true;
        }
      },
      () => {
        if (this.settings.fireMode === 'toggle') return;
        this.firing = false;
      }
    );

    hold(
      this.buttons.ads,
      () => {
        this.aiming = true;
      },
      () => {
        this.aiming = false;
      }
    );

    hold(
      this.buttons.jump,
      () => {
        this.actions.jump = true;
      },
      null
    );

    hold(
      this.buttons.reload,
      () => {
        this.actions.reload = true;
      },
      null
    );

    hold(
      this.buttons.swap,
      () => {
        this.actions.swap = true;
      },
      null
    );

    const pauseBtn = this.buttons.pause;
    if (pauseBtn) {
      pauseBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.actions.pause = true;
      });
    }

    // ── keyboard ──────────────────────────────────────────────
    window.addEventListener('keydown', (e) => {
      if (e.repeat) {
        if (MOVE_KEYS[e.code]) e.preventDefault();
        return;
      }
      this.keys.add(e.code);
      if (MOVE_KEYS[e.code]) e.preventDefault();
      switch (e.code) {
        case 'Space':
          e.preventDefault();
          this.actions.jump = true;
          break;
        case 'KeyR':
          this.actions.reload = true;
          break;
        case 'KeyQ':
          this.actions.swap = true;
          break;
        case 'Digit1':
          this.actions.weapon = 0;
          break;
        case 'Digit2':
          this.actions.weapon = 1;
          break;
        case 'Escape':
        case 'KeyP':
          this.actions.pause = true;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.sprintHeld = true;
          break;
        default:
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sprintHeld = false;
    });

    window.addEventListener('blur', () => this.reset());

    // ── mouse ────────────────────────────────────────────────
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.isTouch || !this.enabled) return;
      if (e.pointerType === 'touch') return;
      e.preventDefault();
      if (e.button === 0) {
        if (!this.pointerLocked) this.requestPointerLock();
        this.firing = true;
      } else if (e.button === 2) {
        this.aiming = true;
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (this.isTouch) return;
      if (e.button === 0) this.firing = false;
      if (e.button === 2) this.aiming = false;
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        this.actions.swap = true;
      },
      { passive: false }
    );

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.pointerLocked) return;
      const sens = this.settings.sensitivity;
      this.look.x += (e.movementX || 0) * MOUSE_LOOK * sens;
      this.look.y += (e.movementY || 0) * MOUSE_LOOK * sens;
    });

    // iOS: kill pinch-zoom and double-tap zoom on the whole app.
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
  }

  requestPointerLock() {
    const el = this.canvas;
    if (!el.requestPointerLock) return;
    const p = el.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }

  releasePointerLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) this.reset();
    if (!on) this.releasePointerLock();
  }

  reset() {
    this.keys.clear();
    this.firing = false;
    this.aiming = false;
    this.fireToggle = false;
    this.sprintHeld = false;
    this.move.x = 0;
    this.move.y = 0;
    this.look.x = 0;
    this.look.y = 0;
    this.actions.jump = false;
    this.actions.reload = false;
    this.actions.swap = false;
    this.actions.weapon = -1;
    this.stickPointer = null;
    this.lookPointer = null;
    this.pointers.clear();
    if (this.stickEl) {
      this.stickEl.classList.remove('active');
      this.stickEl.style.left = '';
      this.stickEl.style.top = '';
      this.stickEl.style.bottom = '';
      this.stickEl.style.right = '';
    }
    if (this.knobEl) this.knobEl.style.transform = '';
  }

  /** True when this pointer starts in the movement region. */
  _isMoveRegion(x) {
    const leftHand = this.settings.leftHanded;
    const w = window.innerWidth;
    return leftHand ? x > w * 0.58 : x < w * 0.42;
  }

  _onLayerDown(e) {
    if (!this.enabled) return;
    if (!this.isTouch && e.pointerType !== 'touch') return;
    e.preventDefault();
    this.pointers.set(e.pointerId, true);
    try {
      this.touchLayer.setPointerCapture(e.pointerId);
    } catch (err) {
      /* not critical */
    }

    if (this._isMoveRegion(e.clientX) && this.stickPointer === null) {
      this.stickPointer = e.pointerId;
      this.stickOrigin.x = e.clientX;
      this.stickOrigin.y = e.clientY;
      this.stickDefault = false;
      const el = this.stickEl;
      if (el) {
        el.classList.add('active');
        el.style.left = `${e.clientX - 58}px`;
        el.style.top = `${e.clientY - 58}px`;
        el.style.bottom = 'auto';
        el.style.right = 'auto';
      }
      return;
    }

    if (this.lookPointer === null) {
      this.lookPointer = e.pointerId;
      this.lookLast.x = e.clientX;
      this.lookLast.y = e.clientY;
    }
  }

  _onLayerMove(e) {
    if (!this.enabled) return;
    if (e.pointerId === this.stickPointer) {
      const dx = e.clientX - this.stickOrigin.x;
      const dy = e.clientY - this.stickOrigin.y;
      const len = Math.hypot(dx, dy);
      const scale = len > STICK_RADIUS ? STICK_RADIUS / len : 1;
      const kx = dx * scale;
      const ky = dy * scale;
      if (this.knobEl) this.knobEl.style.transform = `translate(${kx}px, ${ky}px)`;
      let nx = kx / STICK_RADIUS;
      let ny = -ky / STICK_RADIUS;
      const mag = Math.hypot(nx, ny);
      if (mag < DEAD_ZONE) {
        nx = 0;
        ny = 0;
      } else {
        const norm = (mag - DEAD_ZONE) / (1 - DEAD_ZONE);
        nx = (nx / mag) * Math.min(1, norm);
        ny = (ny / mag) * Math.min(1, norm);
      }
      this.move.x = nx;
      this.move.y = ny;
      return;
    }

    if (e.pointerId === this.lookPointer) {
      const dx = e.clientX - this.lookLast.x;
      const dy = e.clientY - this.lookLast.y;
      this.lookLast.x = e.clientX;
      this.lookLast.y = e.clientY;
      const sens = this.settings.sensitivity * (this.aiming ? this.settings.adsSensitivity : 1);
      const p = TOUCH_LOOK * sens;
      this.look.x += dx * p;
      this.look.y += dy * p;
      this.pointers.set(e.pointerId, true);
    }
  }

  _onLayerUp(e) {
    this.pointers.delete(e.pointerId);
    if (e.pointerId === this.stickPointer) {
      this.stickPointer = null;
      this.move.x = 0;
      this.move.y = 0;
      this.stickDefault = true;
      if (this.knobEl) this.knobEl.style.transform = '';
      if (this.stickEl) {
        this.stickEl.classList.remove('active');
        this.stickEl.style.left = '';
        this.stickEl.style.top = '';
        this.stickEl.style.bottom = '';
        this.stickEl.style.right = '';
      }
    }
    if (e.pointerId === this.lookPointer) this.lookPointer = null;
  }

  /** Recompute keyboard movement and merge it with the stick. */
  update() {
    if (!this.enabled) {
      this.move.x = 0;
      this.move.y = 0;
      return;
    }
    if (this.isTouch) return;

    let kx = 0;
    let ky = 0;
    for (const code of this.keys) {
      const m = MOVE_KEYS[code];
      if (!m) continue;
      kx += m[0];
      ky += m[1];
    }
    const mag = Math.hypot(kx, ky);
    if (mag > 1) {
      kx /= mag;
      ky /= mag;
    }
    this.move.x = kx;
    this.move.y = ky;
  }

  /** Radians accumulated since the last frame. */
  takeLook() {
    const x = this.look.x;
    const y = this.look.y;
    this.look.x = 0;
    this.look.y = 0;
    return { x, y };
  }

  consumeJump() {
    const v = this.actions.jump;
    this.actions.jump = false;
    return v;
  }

  consumeReload() {
    const v = this.actions.reload;
    this.actions.reload = false;
    return v;
  }

  consumeSwap() {
    const v = this.actions.swap;
    this.actions.swap = false;
    return v;
  }

  consumePause() {
    const v = this.actions.pause;
    this.actions.pause = false;
    return v;
  }

  consumeWeaponSelect() {
    const v = this.actions.weapon;
    this.actions.weapon = -1;
    return v;
  }

  /** 0..1 intent, with a little keyboard smoothing out of the dead zone. */
  moveMagnitude() {
    return clamp(Math.hypot(this.move.x, this.move.y), 0, 1);
  }
}
