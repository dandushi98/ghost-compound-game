import * as THREE from 'three';
import { clamp, rand } from '../core/math.js';

/**
 * Pooled visual effects: tracers, sparks, dust hits, blood mist, muzzle light and
 * bullet-hole decals. Everything is allocated once so combat never triggers a
 * garbage collection mid-firefight.
 */
export class Effects {
  constructor(scene, tex) {
    this.scene = scene;
    this.tex = tex;
    this.time = 0;

    // ── tracers ─────────────────────────────────────────────────
    this.tracers = [];
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xbfe6ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 5, 1, true);
    for (let i = 0; i < 22; i++) {
      const mesh = new THREE.Mesh(tracerGeo, tracerMat.clone());
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.tracers.push({ mesh, life: 0, max: 0.08 });
    }

    // ── sparks ──────────────────────────────────────────────────
    this.sparkCount = 180;
    const sparkPos = new Float32Array(this.sparkCount * 3);
    const sparkCol = new Float32Array(this.sparkCount * 3);
    for (let i = 0; i < this.sparkCount; i++) {
      sparkPos[i * 3 + 1] = -100;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
    this.sparks = new THREE.Points(
      sparkGeo,
      new THREE.PointsMaterial({
        size: 0.09,
        map: tex.glow,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        fog: false
      })
    );
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);
    this.sparkState = [];
    for (let i = 0; i < this.sparkCount; i++) {
      this.sparkState.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, gravity: 1 });
    }
    this.sparkCursor = 0;

    // ── puffs (smoke, dust, blood) ──────────────────────────────
    this.puffs = [];
    for (let i = 0; i < 22; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex.smoke,
          color: 0x9aa4a8,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.NormalBlending,
          fog: true
        })
      );
      sprite.visible = false;
      sprite.frustumCulled = false;
      scene.add(sprite);
      this.puffs.push({ sprite, life: 0, max: 1, vy: 0, scale: 1 });
    }
    this.puffCursor = 0;

    // ── decals ──────────────────────────────────────────────────
    this.decals = [];
    const decalGeo = new THREE.PlaneGeometry(0.14, 0.14);
    for (let i = 0; i < 34; i++) {
      const mesh = new THREE.Mesh(
        decalGeo,
        new THREE.MeshBasicMaterial({
          map: tex.hole,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -6,
          polygonOffsetUnits: -6,
          fog: true
        })
      );
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.decals.push({ mesh, life: 0, max: 26 });
    }
    this.decalCursor = 0;

    // ── muzzle light ────────────────────────────────────────────
    this.muzzleLight = new THREE.PointLight(0xffb060, 0, 16, 2);
    this.muzzleLight.position.set(0, 0, 0);
    scene.add(this.muzzleLight);

    this.tmpColor = new THREE.Color();
    this.tmpVec = new THREE.Vector3();
    this.tmpDir = new THREE.Vector3();
  }

  tracer(from, to, color = 0xbfe6ff, width = 1) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.05) return;
    let id = 0;
    let oldest = Infinity;
    for (let i = 0; i < this.tracers.length; i++) {
      if (!this.tracers[i].mesh.visible) {
        id = i;
        break;
      }
      if (this.tracers[i].life < oldest) {
        oldest = this.tracers[i].life;
        id = i;
      }
    }
    const t = this.tracers[id];
    t.mesh.visible = true;
    t.mesh.position.set(from.x + dx / 2, from.y + dy / 2, from.z + dz / 2);
    t.mesh.lookAt(to);
    t.mesh.rotateX(Math.PI / 2);
    t.mesh.scale.set(width, len, width);
    t.mesh.material.color.setHex(color);
    t.mesh.material.opacity = 0.85;
    t.life = 0.075;
  }

  spark(point, normal, color = 0xffc070, count = 6, speed = 3.4) {
    this.tmpColor.setHex(color);
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkCount;
      const s = this.sparkState[idx];
      s.life = rand(0.18, 0.42);
      s.max = s.life;
      s.vx = normal.x * speed * rand(0.4, 1) + rand(-1.6, 1.6);
      s.vy = normal.y * speed * rand(0.4, 1) + rand(0.4, 2.4);
      s.vz = normal.z * speed * rand(0.4, 1) + rand(-1.6, 1.6);
      s.gravity = 8;
      const pos = this.sparks.geometry.getAttribute('position');
      pos.setXYZ(idx, point.x, point.y, point.z);
      const col = this.sparks.geometry.getAttribute('color');
      col.setXYZ(idx, this.tmpColor.r, this.tmpColor.g, this.tmpColor.b);
    }
    this.sparks.geometry.getAttribute('position').needsUpdate = true;
    this.sparks.geometry.getAttribute('color').needsUpdate = true;
  }

  dust(point, normal, count = 1) {
    for (let i = 0; i < count; i++) {
      const p = this.puffs[this.puffCursor];
      this.puffCursor = (this.puffCursor + 1) % this.puffs.length;
      p.sprite.visible = true;
      p.sprite.position.set(
        point.x + normal.x * 0.08 + rand(-0.05, 0.05),
        point.y + normal.y * 0.08 + rand(-0.05, 0.05),
        point.z + normal.z * 0.08 + rand(-0.05, 0.05)
      );
      p.sprite.material.color.setHex(0x9aa4a8);
      p.sprite.material.opacity = 0.42;
      p.life = 0.55;
      p.max = 0.55;
      p.vy = 0.35;
      p.scale = rand(0.14, 0.26);
      p.sprite.scale.setScalar(p.scale);
    }
  }

  blood(point, dir) {
    for (let i = 0; i < 3; i++) {
      const p = this.puffs[this.puffCursor];
      this.puffCursor = (this.puffCursor + 1) % this.puffs.length;
      p.sprite.visible = true;
      p.sprite.position.set(
        point.x + rand(-0.06, 0.06),
        point.y + rand(-0.06, 0.06),
        point.z + rand(-0.06, 0.06)
      );
      p.sprite.material.color.setHex(0x6a1410);
      p.sprite.material.opacity = 0.6;
      p.life = 0.4;
      p.max = 0.4;
      p.vy = 0.2;
      p.scale = rand(0.1, 0.2);
      p.sprite.scale.setScalar(p.scale);
      void dir;
    }
  }

  decal(point, normal) {
    const d = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    const mesh = d.mesh;
    mesh.visible = true;
    mesh.position.set(
      point.x + normal.x * 0.025,
      point.y + normal.y * 0.025,
      point.z + normal.z * 0.025
    );
    this.tmpVec.copy(point).add(normal);
    mesh.lookAt(this.tmpVec);
    mesh.rotateZ(rand(0, Math.PI * 2));
    const s = rand(0.75, 1.35);
    mesh.scale.set(s, s, 1);
    d.life = d.max;
  }

  muzzle(point) {
    this.muzzleLight.position.copy(point);
    this.muzzleLight.intensity = 14;
  }

  update(dt) {
    this.time += dt;

    for (const t of this.tracers) {
      if (!t.mesh.visible) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.mesh.visible = false;
        continue;
      }
      t.mesh.material.opacity = clamp(t.life / 0.075, 0, 1) * 0.85;
    }

    const pos = this.sparks.geometry.getAttribute('position');
    let dirty = false;
    for (let i = 0; i < this.sparkCount; i++) {
      const s = this.sparkState[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      const px = pos.getX(i) + s.vx * dt;
      const py = pos.getY(i) + s.vy * dt;
      const pz = pos.getZ(i) + s.vz * dt;
      s.vy -= s.gravity * dt;
      if (s.life <= 0 || py < -0.2) {
        pos.setXYZ(i, 0, -100, 0);
      } else {
        pos.setXYZ(i, px, py, pz);
      }
      dirty = true;
    }
    if (dirty) pos.needsUpdate = true;

    for (const p of this.puffs) {
      if (!p.sprite.visible) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      p.sprite.position.y += p.vy * dt;
      const t = 1 - p.life / p.max;
      p.sprite.material.opacity = (1 - t) * 0.55;
      p.sprite.scale.setScalar(p.scale * (1 + t * 1.9));
    }

    for (const d of this.decals) {
      if (!d.mesh.visible) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.mesh.visible = false;
      } else if (d.life < 3) {
        d.mesh.material.opacity = d.life / 3;
      }
    }

    if (this.muzzleLight.intensity > 0) {
      this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 160);
    }
  }

  reset() {
    for (const t of this.tracers) {
      t.mesh.visible = false;
      t.life = 0;
    }
    for (const d of this.decals) {
      d.mesh.visible = false;
      d.life = 0;
    }
    for (const p of this.puffs) {
      p.sprite.visible = false;
      p.life = 0;
    }
    const pos = this.sparks.geometry.getAttribute('position');
    for (let i = 0; i < this.sparkCount; i++) pos.setXYZ(i, 0, -100, 0);
    pos.needsUpdate = true;
    this.muzzleLight.intensity = 0;
  }
}
