import * as THREE from 'three';
import { GeoBatch } from './geo.js';
import { clamp, rand, randInt, shortestAngle, damp, mulberry32 } from '../core/math.js';

const EYE_H = 1.56;
const HEAD_H = 1.6;
const BODY_R = 0.34;

function soldierGeometry() {
  const b = new GeoBatch();
  const C = {
    uniform: 0x3b4235,
    uniformDark: 0x2b3027,
    vest: 0x24282a,
    skin: 0x6a5546,
    boot: 0x1b1d1c,
    helmet: 0x2f342f,
    metal: 0x2a2e31
  };
  const ao = (x, y, z) => 0.55 + 0.45 * clamp(y / 1.8, 0, 1);

  const box = (x, y, z, sx, sy, sz, color, ry = 0) =>
    b.box(x, y, z, sx, sy, sz, color, { ao, jitter: 0.09, rotY: ry });

  // boots and legs
  box(-0.11, 0, 0.03, 0.15, 0.14, 0.3, C.boot);
  box(0.11, 0, 0.03, 0.15, 0.14, 0.3, C.boot);
  box(-0.11, 0.14, 0, 0.15, 0.36, 0.17, C.uniformDark);
  box(0.11, 0.14, 0, 0.15, 0.36, 0.17, C.uniformDark);
  box(-0.11, 0.5, 0, 0.17, 0.4, 0.19, C.uniform);
  box(0.11, 0.5, 0, 0.17, 0.4, 0.19, C.uniform);
  box(-0.11, 0.47, 0.06, 0.18, 0.12, 0.06, C.vest);
  box(0.11, 0.47, 0.06, 0.18, 0.12, 0.06, C.vest);

  // torso, vest, pouches, belt
  box(0, 0.9, 0, 0.44, 0.58, 0.24, C.uniform);
  box(0, 0.98, 0.01, 0.48, 0.42, 0.3, C.vest);
  box(0, 1.18, -0.14, 0.34, 0.26, 0.1, C.vest);
  for (let i = 0; i < 3; i++) {
    box(-0.13 + i * 0.13, 0.88, 0.16, 0.11, 0.13, 0.06, C.vest);
  }
  box(0, 0.78, 0.02, 0.46, 0.08, 0.28, C.uniformDark);
  box(-0.26, 1.24, 0, 0.14, 0.16, 0.22, C.uniform, 0.2);
  box(0.26, 1.24, 0, 0.14, 0.16, 0.22, C.uniform, -0.2);

  // arms and hands
  box(-0.27, 0.98, -0.04, 0.14, 0.3, 0.15, C.uniform);
  box(0.27, 0.98, -0.04, 0.14, 0.3, 0.15, C.uniform);
  box(-0.28, 0.75, -0.16, 0.13, 0.26, 0.14, C.uniformDark);
  box(0.28, 0.75, -0.16, 0.13, 0.26, 0.14, C.uniformDark);
  box(-0.28, 0.62, -0.28, 0.12, 0.11, 0.12, C.skin);
  box(0.26, 0.66, -0.32, 0.12, 0.11, 0.12, C.skin);

  // neck + head + helmet
  box(0, 1.48, 0, 0.13, 0.1, 0.13, C.skin);
  box(0, 1.58, 0, 0.21, 0.22, 0.21, C.skin);
  box(0, 1.7, -0.01, 0.26, 0.13, 0.27, C.helmet);
  box(0, 1.64, 0.11, 0.22, 0.04, 0.08, C.helmet);
  box(0, 1.63, -0.12, 0.16, 0.1, 0.05, C.vest);

  // backpack + radio antenna
  box(0, 1.02, -0.2, 0.3, 0.32, 0.14, C.uniformDark);
  box(0.12, 1.42, -0.22, 0.03, 0.28, 0.03, C.metal);

  // rifle held across the body
  box(0.02, 0.92, -0.4, 0.07, 0.09, 0.42, C.metal);
  box(-0.02, 0.96, -0.62, 0.03, 0.03, 0.16, C.metal);
  box(0.02, 0.86, -0.28, 0.05, 0.14, 0.08, C.metal, 0.3);

  return b.build('soldier');
}

function raySphere(origin, dir, center, radius) {
  const ox = origin.x - center.x;
  const oy = origin.y - center.y;
  const oz = origin.z - center.z;
  const b = 2 * (ox * dir.x + oy * dir.y + oz * dir.z);
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  const t1 = (-b - sq) / 2;
  if (t1 > 0.02) return t1;
  const t2 = (-b + sq) / 2;
  return t2 > 0.02 ? t2 : -1;
}

function rayCylinder(origin, dir, cx, cz, radius, y0, y1, maxDist) {
  const ox = origin.x - cx;
  const oz = origin.z - cz;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-7) return -1;
  const b = 2 * (ox * dir.x + oz * dir.z);
  const c = ox * ox + oz * oz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  for (const t of [(-b - sq) / (2 * a), (-b + sq) / (2 * a)]) {
    if (t <= 0.02 || t > maxDist) continue;
    const y = origin.y + dir.y * t;
    if (y >= y0 && y <= y1) return t;
  }
  return -1;
}

let soldierGeo = null;

export class Enemy {
  constructor(game, position, config) {
    this.game = game;
    this.position = position.clone();
    this.position.y = 0;
    this.config = config;
    this.maxHealth = config.health;
    this.health = config.health;
    this.speed = config.speed;
    this.accuracy = config.accuracy;
    this.damage = config.damage;
    this.reaction = config.reaction;
    this.alive = true;
    this.state = 'patrol';
    this.stateTime = 0;
    this.time = 0;
    this.yaw = rand(0, Math.PI * 2);
    this.vy = 0;

    this.path = null;
    this.pathIndex = 0;
    this.pathTimer = 0;
    this.goal = null;
    this.target = null;
    this.lastSeen = new THREE.Vector3();
    this.hasSeen = false;
    this.alertTimer = 0;
    this.reactionTimer = 0;
    this.fireTimer = rand(0.4, 1.6);
    this.burst = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeTimer = 0;
    this.coverPoint = null;
    this.coverTime = 0;
    this.peeking = false;
    this.damageFlash = 0;
    this.deathTime = 0;
    this.seed = rand(0, 100);

    if (!soldierGeo) soldierGeo = soldierGeometry();

    this.material = new THREE.MeshPhongMaterial({
      vertexColors: true,
      shininess: 8,
      specular: new THREE.Color(0x1a1e20),
      emissive: new THREE.Color(0x000000)
    });
    this.mesh = new THREE.Mesh(soldierGeo, this.material);
    this.mesh.frustumCulled = true;
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;
    game.scene.add(this.mesh);

    this.visorMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff3a1a).multiplyScalar(2.2)
    });
    this.visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.02), this.visorMat);
    this.visor.position.set(0, 1.6, 0.115);
    this.mesh.add(this.visor);

    this.pickTarget = true;
  }

  setState(name) {
    if (this.state === name) return;
    this.state = name;
    this.stateTime = 0;
  }

  // ── damage ────────────────────────────────────────────────────

  rayHit(origin, dir, maxDist) {
    if (!this.alive) return null;
    const head = {
      x: this.position.x,
      y: this.position.y + HEAD_H,
      z: this.position.z
    };
    const headT = raySphere(origin, dir, head, 0.17);
    if (headT > 0 && headT < maxDist) {
      return {
        dist: headT,
        head: true,
        enemy: this,
        point: new THREE.Vector3(
          origin.x + dir.x * headT,
          origin.y + dir.y * headT,
          origin.z + dir.z * headT
        )
      };
    }
    const bodyT = rayCylinder(
      origin,
      dir,
      this.position.x,
      this.position.z,
      BODY_R,
      0.15,
      1.52,
      maxDist
    );
    if (bodyT > 0 && bodyT < maxDist) {
      return {
        dist: bodyT,
        head: false,
        enemy: this,
        point: new THREE.Vector3(
          origin.x + dir.x * bodyT,
          origin.y + dir.y * bodyT,
          origin.z + dir.z * bodyT
        )
      };
    }
    // legs
    const legT = rayCylinder(
      origin,
      dir,
      this.position.x,
      this.position.z,
      0.26,
      0.0,
      0.2,
      maxDist
    );
    if (legT > 0 && legT < maxDist) {
      return {
        dist: legT,
        head: false,
        enemy: this,
        point: new THREE.Vector3(
          origin.x + dir.x * legT,
          origin.y + dir.y * legT,
          origin.z + dir.z * legT
        )
      };
    }
    return null;
  }

  takeDamage(amount, hit) {
    if (!this.alive) return false;
    this.health -= amount;
    this.damageFlash = 0.14;
    this.material.emissive.setRGB(0.55, 0.06, 0.04);

    if (hit) this.lastSeen.copy(this.game.player.position);
    this.hasSeen = true;
    this.alertTimer = Math.max(this.alertTimer, 4);
    if (this.state === 'patrol') this.setState('alert');

    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.state = 'dead';
      this.deathTime = 0;
      this.visorMat.color.setRGB(0.1, 0.05, 0.04);
      this.game.onEnemyKilled(this, hit);
      return true;
    }
    return false;
  }

  // ── movement helpers ─────────────────────────────────────────

  setGoal(point) {
    if (!point) return;
    this.goal = point.clone();
    this.pathTimer = 0;
    const path = this.game.nav.findPath(this.position, this.goal);
    this.path = path;
    this.pathIndex = 0;
  }

  moveAlongPath(dt, speedScale = 1) {
    if (!this.path || this.pathIndex >= this.path.length) {
      this.velocity = 0;
      return false;
    }
    const node = this.path[this.pathIndex];
    const dx = node.x - this.position.x;
    const dz = node.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.45) {
      this.pathIndex++;
      return true;
    }
    const speed = this.speed * speedScale;
    const step = Math.min(dist, speed * dt);
    this.position.x += (dx / dist) * step;
    this.position.z += (dz / dist) * step;
    this.faceTowards(node.x, node.z, dt, 7);
    this.game.world.resolveCircle(this.position, 0.4, 0);
    this.velocity = speed;
    return true;
  }

  faceTowards(x, z, dt, rate = 8) {
    const desired = Math.atan2(-(x - this.position.x), -(z - this.position.z));
    this.yaw += shortestAngle(this.yaw, desired) * Math.min(1, rate * dt);
  }

  // ── perception ───────────────────────────────────────────────

  canSeePlayer() {
    const player = this.game.player;
    if (!player.alive) return false;
    const eye = { x: this.position.x, y: EYE_H, z: this.position.z };
    const target = {
      x: player.position.x,
      y: player.position.y + 1.35,
      z: player.position.z
    };
    const dx = target.x - eye.x;
    const dy = target.y - eye.y;
    const dz = target.z - eye.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 30) return false;
    if (!this.game.world.lineOfSight(eye, target)) return false;
    if (dist < 4.5) return true;
    // vision cone of ~110 degrees
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const dot = (dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1);
    return dot > 0.28;
  }

  // ── update ──────────────────────────────────────────────────

  update(dt) {
    this.time += dt;
    this.stateTime += dt;

    if (this.damageFlash > 0) {
      this.damageFlash -= dt;
      if (this.damageFlash <= 0) {
        this.material.emissive.setRGB(0, 0, 0);
      } else {
        this.material.emissive.setRGB(0.55 * (this.damageFlash / 0.14), 0.05, 0.03);
      }
    }

    if (!this.alive) {
      this.deathTime += dt;
      const t = Math.min(1, this.deathTime / 0.7);
      this.mesh.rotation.x = -1.45 * t;
      this.mesh.position.y = -0.1 * t;
      this.material.transparent = true;
      this.material.opacity = this.deathTime > 2 ? Math.max(0, 1 - (this.deathTime - 2) / 1.2) : 1;
      if (this.deathTime > 3.4) this.remove = true;
      return;
    }

    const player = this.game.player;
    const distToPlayer = Math.hypot(
      player.position.x - this.position.x,
      player.position.z - this.position.z
    );

    const visible = this.canSeePlayer();
    if (visible) {
      this.hasSeen = true;
      this.alertTimer = 4.5;
      this.lastSeen.copy(player.position);
      if (this.state === 'patrol') {
        this.setState('alert');
        this.reactionTimer = this.reaction;
      }
    } else {
      this.alertTimer -= dt;
    }

    // collisions with the world while standing still
    this.game.world.resolveCircle(this.position, 0.4, 0);
    const ground = this.game.world.groundHeight(this.position.x, this.position.z, 0);
    this.position.y = damp(this.position.y, ground, 12, dt);

    switch (this.state) {
      case 'patrol':
        this.updatePatrol(dt);
        break;
      case 'alert':
        this.updateAlert(dt, visible, distToPlayer);
        break;
      case 'engage':
        this.updateEngage(dt, visible, distToPlayer);
        break;
      case 'cover':
        this.updateCover(dt, visible, distToPlayer);
        break;
      default:
        break;
    }

    // apply transform
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;
    const bob = Math.sin(this.time * (this.velocity > 2 ? 9 : 5)) * 0.02;
    this.mesh.position.y += bob;
    this.mesh.rotation.z = 0;
  }

  updatePatrol(dt) {
    this.velocity = 0;
    if (!this.path || this.pathIndex >= this.path.length) {
      const node = this.game.world.patrolNodes[randInt(0, this.game.world.patrolNodes.length - 1)];
      this.setGoal(node);
      this.idle = rand(0.4, 2.2);
      this.pathTimer = 0;
    }
    if (this.idle > 0) {
      this.idle -= dt;
      return;
    }
    if (this.moveAlongPath(dt, 0.55)) {
      // arrived
    }
    if (this.stateTime > 16) this.setState('patrol');
  }

  updateAlert(dt, visible, dist) {
    this.reactionTimer -= dt;
    this.velocity = 0;
    this.faceTowards(this.lastSeen.x, this.lastSeen.z, dt, 9);

    if (visible && this.reactionTimer <= 0 && dist < 26) {
      this.setState('engage');
      return;
    }
    // investigate the last known position
    if (this.stateTime > 0.6) {
      if (!this.path || this.pathIndex >= this.path.length) {
        this.setGoal(this.lastSeen);
      }
      this.moveAlongPath(dt, 0.95);
    }
    if (this.alertTimer <= 0) {
      this.hasSeen = false;
      this.setState('patrol');
    }
  }

  updateEngage(dt, visible, dist) {
    const player = this.game.player;
    if (!visible) {
      if (this.alertTimer <= 0) {
        this.setState('patrol');
        return;
      }
      if (this.stateTime > 0.5) {
        if (!this.path || this.pathIndex >= this.path.length) this.setGoal(this.lastSeen);
        this.moveAlongPath(dt, 1);
      }
      return;
    }

    this.faceTowards(player.position.x, player.position.z, dt, 8.5);

    // keep the fight at a comfortable range, strafe while firing
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeTimer = rand(0.9, 2.1);
      this.strafeDir *= Math.random() < 0.35 ? -1 : 1;
    }

    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let mx = 0;
    let mz = 0;
    if (dist > 14) {
      mx += forwardX;
      mz += forwardZ;
    } else if (dist < 5.5) {
      mx -= forwardX;
      mz -= forwardZ;
    }
    mx += rightX * this.strafeDir * 0.85;
    mz += rightZ * this.strafeDir * 0.85;

    const len = Math.hypot(mx, mz) || 1;
    const speed = this.speed * 0.72;
    this.position.x += (mx / len) * speed * dt;
    this.position.z += (mz / len) * speed * dt;
    this.game.world.resolveCircle(this.position, 0.4, 0);
    this.velocity = speed;

    // low health: break contact and use cover
    if (this.health < this.maxHealth * 0.42 && Math.random() < dt * 1.4) {
      const cover = this.game.world.nearestCover(
        this.position.x,
        this.position.z,
        player.position,
        18
      );
      if (cover) {
        this.coverPoint = cover;
        this.setState('cover');
        this.setGoal(cover);
        this.peeking = false;
        return;
      }
    }

    this.updateShooting(dt, dist);
  }

  updateCover(dt, visible, dist) {
    this.velocity = 0;
    if (!this.coverPoint) {
      this.setState('engage');
      return;
    }
    this.coverTime += dt;
    if (!this.path || this.pathIndex >= this.path.length) {
      // crouched behind cover: peek out after a beat
      if (this.coverTime > 1.1) {
        this.peeking = !this.peeking;
        this.coverTime = 0;
        if (this.peeking) {
          this.faceTowards(this.game.player.position.x, this.game.player.position.z, dt, 8);
        }
      }
      if (this.peeking && visible) {
        this.updateShooting(dt, dist, 0.85);
      }
      if (this.health > this.maxHealth * 0.75 || this.stateTime > 9) {
        this.setState('engage');
      }
      return;
    }
    this.moveAlongPath(dt, 1.15);
  }

  updateShooting(dt, dist, accuracyScale = 1) {
    if (!this.game.player.alive) return;
    this.fireTimer -= dt;

    if (this.burst > 0) {
      if (this.fireTimer <= 0) {
        this.burst--;
        this.shoot(dist, accuracyScale);
        this.fireTimer = this.burst > 0 ? 60 / this.config.rpm : rand(0.75, 1.9);
      }
      return;
    }

    if (this.fireTimer <= 0) {
      this.burst = randInt(3, 5);
      this.fireTimer = rand(0.35, 0.95);
    }
  }

  shoot(dist, accuracyScale) {
    const player = this.game.player;
    const muzzle = new THREE.Vector3(
      this.position.x - Math.sin(this.yaw) * 0.55,
      this.position.y + 1.05,
      this.position.z - Math.cos(this.yaw) * 0.55
    );
    const target = new THREE.Vector3(
      player.position.x + rand(-0.25, 0.25),
      player.position.y + 1.25,
      player.position.z
    );

    // accuracy falls off with range; moving targets are harder
    const rangeFactor = clamp(1 - (dist - 4) / 26, 0.15, 1);
    const hitChance =
      this.accuracy * accuracyScale * rangeFactor * (player.sprinting ? 0.72 : 1);
    const willHit = Math.random() < hitChance;

    let end = target;
    if (!willHit) {
      end = target.clone();
      end.x += rand(-2.4, 2.4);
      end.y += rand(-1.2, 1.8);
      end.z += rand(-2.4, 2.4);
    }

    this.game.effects.tracer(muzzle, end, 0xffb060, 0.7);
    this.game.effects.spark(muzzle, new THREE.Vector3(0, 0.3, 0), 0xffc070, 2, 1.2);
    this.game.audio.shoot('enemy', Math.hypot(muzzle.x - player.position.x, muzzle.z - player.position.z));

    if (willHit) {
      const damage = this.damage * rand(0.8, 1.2);
      player.takeDamage(damage, this.position);
    } else {
      // whizz past the player
      const whizz = new THREE.Vector3(
        player.position.x + rand(-0.6, 0.6),
        player.position.y + 1.6,
        player.position.z + rand(-0.6, 0.6)
      );
      this.game.effects.dust(whizz, new THREE.Vector3(0, 0.2, 0), 1);
    }
  }

  dispose() {
    this.game.scene.remove(this.mesh);
    this.material.dispose();
    this.visorMat.dispose();
  }
}

export class EnemyManager {
  constructor(game) {
    this.game = game;
    this.enemies = [];
  }

  get alive() {
    let n = 0;
    for (const e of this.enemies) if (e.alive) n++;
    return n;
  }

  get total() {
    return this.enemies.length;
  }

  spawn(position, config) {
    const enemy = new Enemy(this.game, position, config);
    this.enemies.push(enemy);
    return enemy;
  }

  update(dt) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      enemy.update(dt);
      if (enemy.remove) {
        enemy.dispose();
        this.enemies.splice(i, 1);
      }
    }
  }

  reset() {
    for (const e of this.enemies) e.dispose();
    this.enemies.length = 0;
  }

  clearDead() {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i].alive) {
        this.enemies[i].dispose();
        this.enemies.splice(i, 1);
      }
    }
  }
}

void mulberry32;
