import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { clamp, damp, lerp, rand, randInt } from '../core/math.js';

const RADIUS = 0.38;
const EYE = 1.62;
const GRAVITY = 20;
const JUMP_SPEED = 6.25;
const WALK = 4.6;
const SPRINT = 6.9;
const ADS_WALK = 2.55;
const STEP_HEIGHT = 0.36;

export class Player {
  constructor(game) {
    this.game = game;
    this.position = new THREE.Vector3(0, 0, 16.5);
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.vy = 0;
    this.grounded = true;
    this.support = 0;

    this.maxHealth = 100;
    this.health = 100;
    this.stamina = 100;
    this.alive = true;
    this.time = 0;
    this.lastDamage = -99;
    this.deathTime = 0;

    this.weapons = WEAPONS.map((w) => ({ ...w, mag: w.magSize, reserve: w.reserveStart }));
    this.index = 0;
    this.fireTimer = 0;
    this.reloadTimer = 0;
    this.reloading = false;
    this.ads = 0;
    this.sprinting = false;
    this.moveAmount = 0;
    this.wantFire = false;
    this.prevFire = false;
    this.dryFired = false;
    this.recoilSpread = 0;
    this.recoilAccum = 0;
    this.bob = 0;
    this.stepAccum = 0;
    this.shake = 0;
    this.landing = 0;
    this.walkSpeed = 0;

    this.shotsFired = 0;
    this.shotsHit = 0;
    this.kills = 0;
    this.headshots = 0;
    this.streak = 0;

    this.viewmodel = game.viewmodel;
    this.viewmodel.setWeapon(0, this.weapons[0]);
    this.muzzleWorld = new THREE.Vector3();
    this.tmpDir = new THREE.Vector3();
    this.tmpRight = new THREE.Vector3();
    this.tmpUp = new THREE.Vector3();
    this.tmpOrigin = new THREE.Vector3();
  }

  weapon() {
    return this.weapons[this.index];
  }

  forward(out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch);
    out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    return out.normalize();
  }

  eyePosition(out = new THREE.Vector3()) {
    return out.set(this.position.x, this.position.y + EYE, this.position.z);
  }

  respawn(position) {
    this.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.health = this.maxHealth;
    this.stamina = 100;
    this.alive = true;
    this.deathTime = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireTimer = 0;
    this.recoilAccum = 0;
    this.recoilSpread = 0;
    for (const w of this.weapons) {
      w.mag = w.magSize;
      w.reserve = w.reserveStart;
    }
    this.index = 0;
    this.viewmodel.setWeapon(0, this.weapons[0]);
    this.grounded = true;
    this.support = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.kills = 0;
    this.headshots = 0;
    this.streak = 0;
  }

  update(dt, input) {
    this.time += dt;
    const settings = this.game.settings;

    this.fireTimer = Math.max(0, this.fireTimer - dt);
    this.recoilSpread = damp(this.recoilSpread, 0, 7, dt);
    this.shake = damp(this.shake, 0, 6.5, dt);
    this.landing = damp(this.landing, 0, 9, dt);

    if (!this.alive) {
      this.deathTime += dt;
      this.updateCamera(dt, true);
      return;
    }

    // ── look ────────────────────────────────────────────────────
    const look = input.takeLook();
    const adsSens = lerp(1, settings.adsSensitivity, this.ads);
    this.yaw -= look.x * adsSens;
    const invert = settings.invertY ? -1 : 1;
    this.pitch = clamp(this.pitch - look.y * adsSens * invert, -1.42, 1.42);

    // ── intent ─────────────────────────────────────────────────
    const mx = input.move.x;
    const my = input.move.y;
    const mag = Math.min(1, Math.hypot(mx, my));
    this.moveAmount = mag;

    this.ads = damp(this.ads, input.aiming && !this.sprinting ? 1 : 0, 13, dt);

    const wantSprint =
      !this.ads &&
      mag > 0.55 &&
      my > 0.25 &&
      this.stamina > 1 &&
      (settings.autoSprint || input.sprintHeld || this.moveAmount > 0.95);

    if (wantSprint && this.grounded) {
      this.sprinting = true;
      this.stamina = Math.max(0, this.stamina - dt * 13);
    } else {
      this.sprinting = false;
      this.stamina = Math.min(100, this.stamina + dt * (mag < 0.2 ? 24 : 12));
    }

    // ── movement ───────────────────────────────────────────────
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const fx = -sinY;
    const fz = -cosY;
    const rx = cosY;
    const rz = -sinY;
    const wishX = fx * my + rx * mx;
    const wishZ = fz * my + rz * mx;

    let speed = this.sprinting ? SPRINT : this.ads > 0.4 ? ADS_WALK : WALK;
    if (!this.grounded) speed *= 0.92;
    speed *= mag > 0.1 ? 1 : 0;
    if (mag < 0.25 && mag > 0) speed *= 0.55;

    const accel = this.grounded ? 14 : 3.2;
    this.velocity.x = damp(this.velocity.x, wishX * speed, accel, dt);
    this.velocity.z = damp(this.velocity.z, wishZ * speed, accel, dt);
    this.walkSpeed = Math.hypot(this.velocity.x, this.velocity.z);

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    // ── collision ─────────────────────────────────────────────
    const hit = this.game.world.resolveCircle(this.position, RADIUS, this.position.y);

    if (
      hit &&
      this.grounded &&
      settings.autoJump &&
      mag > 0.3 &&
      hit.top - this.position.y < 1.25 &&
      hit.top > this.position.y + STEP_HEIGHT
    ) {
      this.jump(true);
    }

    // ── vertical ──────────────────────────────────────────────
    const support = this.game.world.groundHeight(this.position.x, this.position.z, this.position.y);

    if (input.consumeJump() && this.grounded) {
      this.jump(false);
    }

    if (!this.grounded) {
      this.vy -= GRAVITY * dt;
      this.position.y += this.vy * dt;
      if (this.position.y <= support) {
        if (this.vy < -3) {
          this.landing = Math.min(1, -this.vy / 8);
          this.shake += this.landing * 0.35;
          this.game.audio.land();
        }
        this.position.y = support;
        this.vy = 0;
        this.grounded = true;
      }
    } else {
      if (this.position.y > support + 0.02) {
        // walked off an edge
        this.grounded = false;
        this.vy = 0;
      } else {
        this.position.y = support;
      }
    }
    this.support = support;

    // steps and bob
    if (this.grounded && this.walkSpeed > 0.6) {
      const stepLength = this.sprinting ? 1.55 : 1.9;
      this.stepAccum += this.walkSpeed * dt;
      if (this.stepAccum > stepLength) {
        this.stepAccum = 0;
        this.game.audio.step(this.sprinting);
      }
      this.bob += dt * (this.sprinting ? 10.5 : 7.2);
    } else {
      this.bob += dt * 1.6;
    }

    // ── shooting ──────────────────────────────────────────────
    this.wantFire = input.firing;
    const w = this.weapon();
    const pressed = input.firing && !this.prevFire;

    if (input.consumeReload()) this.reload();
    if (input.consumeSwap()) this.swap();
    const wantIndex = input.consumeWeaponSelect();
    if (wantIndex >= 0 && wantIndex !== this.index) this.swap(wantIndex);

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) this.finishReload();
    } else if (this.wantFire && this.fireTimer <= 0) {
      const canFire = w.automatic ? true : pressed || !this.prevFire;
      if (canFire) this.shoot(w);
    }

    if (this.wantFire && w.mag <= 0 && !this.reloading) {
      if (!this.dryFired) {
        this.dryFired = true;
        this.game.audio.dryFire();
        this.reload();
      }
    }
    if (!this.wantFire) this.dryFired = false;
    this.prevFire = input.firing;

    // ── health ───────────────────────────────────────────────
    if (this.time - this.lastDamage > 4.5 && this.health < this.maxHealth) {
      this.health = Math.min(this.maxHealth, this.health + dt * 16);
    }

    this.updateCamera(dt, false);
    this.viewmodel.update(dt, {
      ads: this.ads > 0.5,
      moving: this.walkSpeed > 0.5,
      sprinting: this.sprinting,
      lookX: behavior(look.x),
      lookY: behavior(look.y)
    });

    // recoil recovery
    if (this.recoilAccum > 0 && !this.wantFire) {
      const recover = Math.min(this.recoilAccum, dt * 2.2);
      this.pitch -= recover;
      this.recoilAccum -= recover;
    }
  }

  jump(auto) {
    this.vy = JUMP_SPEED;
    this.grounded = false;
    this.position.y += 0.02;
    if (!auto) this.game.audio.jump();
    else this.game.audio.step(true);
  }

  updateCamera(dt, dead) {
    const camera = this.game.display.camera;
    const settings = this.game.settings;
    const bobAmp = this.grounded ? (this.sprinting ? 0.05 : 0.028) : 0;
    const bobY = Math.sin(this.bob * 2) * bobAmp * 0.5 * (1 - this.ads * 0.8);
    const bobX = Math.cos(this.bob) * bobAmp * 0.35 * (1 - this.ads * 0.8);

    let roll = Math.sin(this.bob) * 0.006 * (1 - this.ads) - this.shake * 0.05 * Math.sin(this.time * 33);
    let pitchAdd = this.shake * 0.02 * Math.sin(this.time * 41) - this.landing * 0.06;
    let y = this.position.y + EYE + bobY;

    if (dead) {
      const t = Math.min(1, this.deathTime * 0.9);
      y = lerp(y, this.position.y + 0.35, t);
      roll = lerp(roll, 0.65, t);
      pitchAdd = lerp(pitchAdd, -0.35, t);
    }

    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    camera.position.set(this.position.x + cosY * bobX, y, this.position.z - sinY * bobX);
    camera.rotation.set(this.pitch + pitchAdd, this.yaw, roll);

    const baseFov = settings.fov;
    const targetFov = lerp(baseFov, this.weapon().adsFov, this.ads);
    this.game.display.setFov(dead ? targetFov : targetFov);
  }

  shoot(w) {
    if (this.reloading) return;
    if (w.mag <= 0) {
      this.game.audio.dryFire();
      this.reload();
      return;
    }
    this.fireTimer = 60 / w.rpm;
    w.mag--;
    this.shotsFired++;

    const spreadDeg =
      w.spread * (1 + this.moveAmount * 1.35) +
      this.recoilSpread +
      (this.grounded ? 0 : 1.4);
    const adsFactor = lerp(1, w.adsSpread / w.spread, this.ads);
    const spreadRad = THREE.MathUtils.degToRad(spreadDeg * adsFactor);

    const dir = this.forward(this.tmpDir).clone();
    if (spreadRad > 0.0001) {
      const right = this.tmpRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
      const up = this.tmpUp.crossVectors(right, dir).normalize();
      const r = Math.tan(spreadRad) * Math.sqrt(Math.random());
      const theta = Math.random() * Math.PI * 2;
      dir.addScaledVector(right, Math.cos(theta) * r);
      dir.addScaledVector(up, Math.sin(theta) * r);
      dir.normalize();
    }

    const origin = this.eyePosition(this.tmpOrigin);
    const hit = this.game.playerShoot(origin, dir, w, this);

    // muzzle flash + tracer from the actual gun muzzle
    const muzzle = this.viewmodel.muzzleWorld(this.muzzleWorld, this.game.display.camera);
    this.game.effects.muzzle(muzzle);
    const end = hit.point
      ? hit.point
      : origin.clone().addScaledVector(dir, 60);
    this.game.effects.tracer(muzzle, end, w.tracer, w.kind === 'rifle' ? 1 : 0.8);
    this.game.effects.spark(end, hit.normal || new THREE.Vector3(0, 1, 0), 0xffb060, 2, 1.4);

    this.game.audio.shoot(w.kind);
    this.viewmodel.fire();

    // recoil
    const recoilScale = lerp(1, 0.62, this.ads);
    const pitchKick = w.recoilPitch * 0.011 * recoilScale;
    this.pitch = Math.min(1.42, this.pitch + pitchKick);
    this.recoilAccum += pitchKick * 0.55;
    this.yaw += rand(-1, 1) * w.recoilYaw * 0.0055 * recoilScale;
    this.recoilSpread = Math.min(2.6, this.recoilSpread + w.recoilPitch * 0.32);
    this.shake = Math.min(1.4, this.shake + 0.12);
  }

  reload() {
    const w = this.weapon();
    if (this.reloading || w.mag >= w.magSize || w.reserve <= 0) return;
    this.reloading = true;
    this.reloadTimer = w.reloadTime;
    this.game.audio.magOut();
    this.viewmodel.startReload(w.reloadTime);
    this.game.hud.setReloading(true, w.reloadTime);
  }

  finishReload() {
    const w = this.weapon();
    const need = w.magSize - w.mag;
    const take = Math.min(need, w.reserve);
    w.mag += take;
    w.reserve -= take;
    this.reloading = false;
    this.reloadTimer = 0;
    this.game.audio.magIn();
    this.game.hud.setReloading(false, 0);
    this.game.hud.updateAmmo(w, this.reloading);
  }

  swap(forceIndex) {
    if (this.reloading) {
      this.reloading = false;
      this.reloadTimer = 0;
      this.game.hud.setReloading(false, 0);
    }
    this.index = forceIndex !== undefined ? forceIndex : (this.index + 1) % this.weapons.length;
    this.fireTimer = 0.32;
    this.viewmodel.setWeapon(this.index, this.weapons[this.index]);
    this.game.audio.swap();
    this.game.hud.updateAmmo(this.weapon(), false);
    this.game.hud.setWeaponName(this.weapon().name);
  }

  addAmmo(scale = 1) {
    for (const w of this.weapons) {
      const add = Math.round(w.magSize * 3 * scale);
      w.reserve = Math.min(w.reserveMax, w.reserve + add);
    }
    this.game.hud.updateAmmo(this.weapon(), this.reloading);
  }

  heal(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  takeDamage(amount, fromPosition) {
    if (!this.alive) return;
    this.health -= amount;
    this.lastDamage = this.time;
    this.shake = Math.min(1.6, this.shake + amount * 0.02 + 0.18);
    this.game.hud.flashDamage(amount);
    if (fromPosition) {
      const dx = fromPosition.x - this.position.x;
      const dz = fromPosition.z - this.position.z;
      const angle = Math.atan2(dx, dz);
      this.game.hud.damageFrom(angle, this.yaw);
    }
    this.game.audio.hurt();
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.deathTime = 0;
      this.game.onPlayerDeath();
    }
  }
}

function behavior(v) {
  return Math.abs(v) > 0.003 ? v * 8 : 0;
}

export { EYE, RADIUS };
void randInt;
