import * as THREE from 'three';
import { Player } from './player.js';
import { EnemyManager } from './enemy.js';
import { Effects } from './effects.js';
import { ViewModel } from './weapons.js';
import { NavGrid } from './nav.js';
import { clamp, pick, rand } from '../core/math.js';

const CALLSIGNS = [
  'RAVEN-1', 'RAVEN-2', 'RAVEN-3', 'JACKAL-1', 'JACKAL-2', 'VIPER-4',
  'WRAITH-2', 'HYENA-1', 'SHRIKE-3', 'GHOUL-2', 'TALON-1', 'MAMBA-3'
];

const NOTES = [
  'KEEP MOVING. RELOAD BEHIND COVER.',
  'HOLD THE HANGAR DOORWAY. THEY STACK ON THE EAST SIDE.',
  'THE CONTAINER LANES BREAK THEIR LINE OF SIGHT. USE THEM.',
  'HEADSHOTS BREAK A PUSH. AIM FOR THE VISOR.',
  'STRAFE BETWEEN BURSTS. STANDING STILL IS DEATH.',
  'RESUPPLY CRATES REFILL RESERVE AMMO. GRAB THEM EARLY.'
];

/**
 * Mission loop: waves, scoring, pickups, the player, the bots and every effect
 * in one place, plus the cinematic camera used behind the title screen.
 */
export class Game {
  constructor({ display, scene, world, textures, audio, hud, settings, input, screens }) {
    this.display = display;
    this.scene = scene;
    this.world = world;
    this.tex = textures;
    this.audio = audio;
    this.hud = hud;
    this.settings = settings;
    this.input = input;
    this.screens = screens;

    this.state = 'title';
    this.time = 0;
    this.titleTime = 0;
    this.score = 0;
    this.wave = 0;
    this.kills = 0;
    this.headshots = 0;
    this.streak = 0;
    this.queue = 0;
    this.maxAlive = 3;
    this.spawnTimer = 0;
    this.waveDone = true;
    this.waveTimer = 0;
    this.deathTimer = 0;
    this.overShown = false;
    this.pickups = [];
    this.onGameOver = () => {};
    this.shakeAmount = 1;
  }

  init() {
    this.effects = new Effects(this.scene, this.tex);
    this.viewmodel = new ViewModel(this.display.viewScene);
    this.nav = new NavGrid(this.world).build();
    this.world.sampleCoverPoints();
    this.player = new Player(this);
    this.enemies = new EnemyManager(this);
    this.createPickups();
    this.viewmodel.group.visible = false;
    return this;
  }

  // ── lifecycle ────────────────────────────────────────────────

  start() {
    this.state = 'playing';
    this.time = 0;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.streak = 0;
    this.wave = 0;
    this.queue = 0;
    this.waveDone = true;
    this.overShown = false;
    this.deathTimer = 0;
    this.enemies.reset();
    this.effects.reset();
    this.player.respawn(new THREE.Vector3(0, 0, 16.5));
    this.viewmodel.group.visible = true;
    this.hud.setVisible(true);
    this.hud.setScore(0);
    this.hud.setWave(1, 0);
    this.hud.setWeaponName(this.player.weapon().name);
    this.hud.updateAmmo(this.player.weapon(), false);
    this.hud.setReloading(false, 0);
    this.hud.banner('HOLD THE COMPOUND', 'SURVIVE THE WAVES', 3.4);
    this.resetPickups();
    this.audio.startAmbient();
    this.audio.setMusic(true);
    this.waveTimer = 5;
    this.input.setEnabled(true);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.audio.setMusic(false);
    this.input.setEnabled(false);
    this.hud.setVisible(false);
    this.screens.showPause(this.stats());
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.input.setEnabled(true);
    this.hud.setVisible(true);
    this.audio.setMusic(true);
    this.screens.showHud();
  }

  quit() {
    this.state = 'title';
    this.audio.setMusic(false);
    this.input.setEnabled(false);
    this.enemies.reset();
    this.effects.reset();
    this.viewmodel.group.visible = false;
    this.hud.setVisible(false);
    this.screens.show('title');
  }

  stats() {
    const p = this.player;
    const acc = p.shotsFired > 0 ? Math.round((p.shotsHit / p.shotsFired) * 100) : 0;
    const isBest = this.score > this.screens.best;
    return {
      score: this.score,
      wave: Math.max(1, this.wave),
      kills: this.kills,
      headshots: this.headshots,
      accuracy: acc,
      isBest,
      note: pick(NOTES)
    };
  }

  onPlayerDeath() {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.deathTimer = 2.4;
    this.overShown = false;
    this.audio.setMusic(false);
    this.hud.banner('KILLED IN ACTION', 'THE COMPOUND IS OVERRUN', 3);
    const killer = this.enemies.enemies.find((e) => e.alive);
    if (killer) this.hud.killFeed(`${killer.callsign || 'HOSTILE'} ▸ YOU`);
  }

  // ── waves ───────────────────────────────────────────────────

  enemyConfig(wave) {
    return {
      health: 72 + wave * 11,
      speed: Math.min(3.5, 2.05 + wave * 0.075),
      accuracy: Math.min(0.7, 0.24 + wave * 0.042),
      damage: 5 + wave * 0.8,
      reaction: Math.max(0.16, 0.55 - wave * 0.035),
      rpm: 460 + Math.min(240, wave * 20)
    };
  }

  beginWave(n) {
    this.wave = n;
    this.waveDone = false;
    this.queue = Math.min(32, 3 + n * 2);
    this.maxAlive = Math.min(8, 3 + Math.floor(n * 0.75));
    this.spawnTimer = 0.25;
    this.hud.banner(`WAVE ${String(n).padStart(2, '0')}`, `${this.queue} HOSTILES INBOUND`, 3);
    this.audio.siren();
    this.hud.setWave(n, this.queue);
  }

  spawnEnemy() {
    const position = this.world.randomSpawnAwayFrom(this.player.position, 13);
    const config = this.enemyConfig(this.wave);
    const enemy = this.enemies.spawn(position, config);
    enemy.callsign = pick(CALLSIGNS);
    return enemy;
  }

  updateWaves(dt) {
    if (this.queue > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.enemies.alive < this.maxAlive) {
        this.spawnEnemy();
        this.queue--;
        this.spawnTimer = Math.max(0.4, 1.5 - this.wave * 0.05);
      }
      return;
    }
    if (this.enemies.alive > 0) return;

    if (!this.waveDone) {
      this.waveDone = true;
      this.waveTimer = 6.5;
      const bonus = 250 * this.wave;
      this.score += bonus;
      this.hud.setScore(this.score);
      this.hud.banner('WAVE CLEARED', `+${bonus} POINTS · RESUPPLY`, 3.2);
      this.audio.waveClear();
      this.player.heal(30);
      this.player.addAmmo(0.7);
      this.resetPickups();
    }
    this.waveTimer -= dt;
    if (this.waveTimer <= 0) this.beginWave(this.wave + 1);
  }

  onEnemyKilled(enemy, head) {
    this.kills++;
    this.streak++;
    if (head) this.headshots++;
    const mult = 1 + Math.min(1, this.streak * 0.06);
    const base = 100 + (head ? 75 : 0);
    this.score += Math.round(base * mult);
    this.hud.setScore(this.score);
    const name = enemy.callsign || 'HOSTILE';
    this.hud.killFeed(`YOU ▸ ${name}${head ? ' · HEADSHOT' : ''}`, head);
    this.audio.kill();
    if (Math.random() < 0.3) {
      this.addPickup(Math.random() < 0.65 ? 'ammo' : 'med', enemy.position.clone(), true);
    }
  }

  // ── player shooting ─────────────────────────────────────────

  playerShoot(origin, dir, weapon, player) {
    const wall = this.world.raycast(origin, dir, 90);
    let bestDist = wall.hit ? wall.dist : 90;
    let bestEnemy = null;
    let bestHead = false;
    let bestPoint = wall.hit
      ? origin.clone().addScaledVector(dir, bestDist)
      : origin.clone().addScaledVector(dir, Math.min(90, bestDist));
    let normal = wall.hit ? wall.normal.clone() : dir.clone().negate();

    for (const enemy of this.enemies.enemies) {
      if (!enemy.alive) continue;
      const hit = enemy.rayHit(origin, dir, bestDist);
      if (hit && hit.dist < bestDist) {
        bestDist = hit.dist;
        bestEnemy = hit.enemy;
        bestHead = hit.head;
        bestPoint = hit.point;
        normal = dir.clone().negate();
      }
    }

    if (bestEnemy) {
      const falloff = clamp(1.08 - bestDist * 0.006, 0.72, 1);
      const damage = weapon.damage * (bestHead ? weapon.headMult : 1) * falloff;
      bestEnemy.takeDamage(damage, bestHead);
      player.shotsHit++;
      this.hud.hitmarker(bestHead);
      this.audio.hit(bestHead);
      this.effects.blood(bestPoint, dir);
    } else if (wall.hit) {
      this.effects.spark(bestPoint, normal, 0xffc070, 5, 3.2);
      this.effects.dust(bestPoint, normal, 1);
      this.effects.decal(bestPoint, normal);
      this.audio.ricochet(bestPoint.x, bestPoint.z);
    }

    return { point: bestPoint, normal, hit: !!bestEnemy };
  }

  // ── pickups ────────────────────────────────────────────────

  createPickups() {
    this.pickupGeo = new THREE.BoxGeometry(0.44, 0.32, 0.32);
    this.pickupRingGeo = new THREE.PlaneGeometry(1.1, 1.1);
    this.world.pickupSpots.forEach((spot, i) => {
      this.addPickup(i % 3 === 2 ? 'med' : 'ammo', spot.clone());
    });
  }

  addPickup(kind, position, temporary = false) {
    const color = kind === 'med' ? 0xff3b30 : 0x1ce2cf;
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      this.pickupGeo || new THREE.BoxGeometry(0.44, 0.32, 0.32),
      new THREE.MeshPhongMaterial({
        color: 0x2b3236,
        shininess: 45,
        specular: new THREE.Color(0x6a7a84),
        emissive: new THREE.Color(color).multiplyScalar(0.25)
      })
    );
    body.position.y = 0.32;
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.06, 0.34),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6) })
    );
    band.position.y = 0.36;
    const ring = new THREE.Mesh(
      this.pickupRingGeo || new THREE.PlaneGeometry(1.1, 1.1),
      new THREE.MeshBasicMaterial({
        map: this.tex.lightPool,
        color: new THREE.Color(color),
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    group.add(body, band, ring);
    group.position.copy(position);
    group.position.y = 0;
    this.scene.add(group);
    const pickup = {
      group,
      body,
      band,
      kind,
      position: position.clone(),
      active: true,
      temporary,
      timer: temporary ? 26 : 0,
      phase: rand(0, Math.PI * 2)
    };
    this.pickups.push(pickup);
    return pickup;
  }

  resetPickups() {
    for (const p of this.pickups) {
      if (p.temporary) {
        p.active = false;
        p.group.visible = false;
      } else {
        p.active = true;
        p.group.visible = true;
      }
    }
  }

  updatePickups(dt) {
    const player = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.temporary && p.active) {
        p.timer -= dt;
        if (p.timer <= 0) {
          p.active = false;
          p.group.visible = false;
        }
      }
      if (!p.active) {
        if (p.temporary) {
          this.scene.remove(p.group);
          this.pickups.splice(i, 1);
        }
        continue;
      }
      p.phase += dt;
      p.body.rotation.y += dt * 1.4;
      p.body.position.y = 0.32 + Math.sin(p.phase * 2) * 0.05;

      const dx = p.position.x - player.position.x;
      const dz = p.position.z - player.position.z;
      if (dx * dx + dz * dz < 1.4 && player.alive) {
        if (p.kind === 'med') {
          player.heal(38);
          this.hud.killFeed('+ MEDKIT');
        } else {
          player.addAmmo(0.45);
          this.hud.killFeed('+ AMMO');
        }
        this.audio.pickup();
        p.active = false;
        p.group.visible = false;
      }
    }
  }

  // ── update & render ────────────────────────────────────────

  updateTitleCamera(dt) {
    this.titleTime += dt;
    const cam = this.display.camera;
    const a = this.titleTime * 0.055;
    const r = 25 + Math.sin(this.titleTime * 0.11) * 3;
    cam.position.set(Math.cos(a) * r, 8.5 + Math.sin(this.titleTime * 0.17) * 1.8, Math.sin(a) * r);
    cam.lookAt(0, 1.4, 0);
  }

  crosshairSpread() {
    const w = this.player.weapon();
    const deg =
      w.spread * (1 + this.player.moveAmount * 1.15) * (1 - this.player.ads * 0.6) +
      this.player.recoilSpread;
    return clamp(3 + deg * 4.4, 3, 26);
  }

  update(dt) {
    this.time += dt;

    if (this.state === 'playing') {
      this.input.update();
      this.player.update(dt, this.input);
      this.enemies.update(dt);
      this.effects.update(dt);
      this.world.update(dt);
      this.updatePickups(dt);
      this.updateWaves(dt);

      this.hud.update(dt, {
        health: this.player.health,
        maxHealth: this.player.maxHealth,
        stamina: this.player.stamina,
        spread: this.crosshairSpread(),
        ads: this.player.ads,
        yaw: this.player.yaw,
        weapon: this.player.weapon(),
        reloading: this.player.reloading
      });
      this.hud.setWave(Math.max(1, this.wave), this.enemies.alive + this.queue);
      this.hud.setFps(
        `FPS ${Math.round(1000 / Math.max(1, this.display.frameAvg))} · ${this.display.renderer.info.render.calls} DRAWS`,
        this.settings.showFps
      );
      this.audio.setListener(
        this.player.position.x,
        this.player.position.y,
        this.player.position.z
      );
      this.audio.update(dt);
    } else if (this.state === 'dead') {
      this.deathTimer -= dt;
      this.player.update(dt, this.input);
      this.enemies.update(dt);
      this.effects.update(dt);
      this.world.update(dt);
      this.updatePickups(dt);
      this.hud.update(dt, null);
      if (this.deathTimer <= 0 && !this.overShown) {
        this.overShown = true;
        this.hud.setVisible(false);
        this.onGameOver(this.stats());
      }
    } else if (this.state === 'title') {
      this.updateTitleCamera(dt);
      this.world.update(dt);
      this.enemies.update(dt);
      this.audio.update(dt);
    } else if (this.state === 'paused') {
      this.world.update(dt * 0.15);
    }
  }

  render() {
    this.display.render(this.scene);
  }
}
