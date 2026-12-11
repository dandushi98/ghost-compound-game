import * as THREE from 'three';
import { GeoBatch, heightAo } from './geo.js';
import { mulberry32 } from '../core/math.js';

const TINY = [
  'shell_0', 'shell_1', 'shell_2', 'mag_0', 'mag_1', 'grenade_0', 'grenade_1',
  'canteen_0', 'canteen_1', 'belt_0'
];

/**
 * Scatters the Sculta-modelled props across the compound: crates and drums for
 * cover, lockers and bunks in the barracks, pallets and pipes along the walls,
 * lamps, vents and antennas for detail. Everything merges into two draw calls and
 * the solid props register collision boxes so they work as real cover.
 */
export class PropSystem {
  constructor(scene, world, library) {
    this.scene = scene;
    this.world = world;
    this.library = library;
    this.batch = new GeoBatch();
    this.glowBatch = new GeoBatch();
    this.placed = [];
    this.count = 0;
    this.matrix = new THREE.Matrix4();
    this.quat = new THREE.Quaternion();
    this.euler = new THREE.Euler();
    this.scaleVec = new THREE.Vector3();
    this.posVec = new THREE.Vector3();
  }

  build() {
    const rnd = mulberry32(90210);
    this.rnd = rnd;

    const keys = (family, n) => {
      const out = [];
      for (let i = 0; i < n; i++) out.push(`${family}_${i % 3}`);
      return out;
    };

    // Crates + drums + barrels for cover throughout.
    this.cluster(-14.0, -5.0, 5.2, ['crate_0', 'crate_2', 'crate_4', 'barrel_1', 'ammo_can_0', 'toolbox_1'], 11, { min: 0.45 });
    this.cluster(-16.6, -6.6, 2.2, ['locker_0', 'desk_0', 'chair_1', 'crate_5'], 5, { min: 0.15 });
    this.cluster(13.4, -13.6, 2.8, ['bunk_0', 'bunk_1', 'locker_1', 'crate_1'], 6, { min: 0.4 });
    this.cluster(13.4, -8.6, 2.4, ['desk_1', 'chair_0', 'terminal_0', 'locker_2'], 5, { min: 0.3 });
    this.cluster(0.0, 18.2, 6.0, ['drum_0', 'drum_2', 'pallet_0', 'ammo_can_1', 'tire_0', 'crate_3'], 12, { min: 0.9 });
    this.cluster(-19.0, 5.0, 5.4, ['sandbag_0', 'bollard_0', 'pipe_1', 'crate_4'], 9, { min: 0.5 });
    this.cluster(19.0, 2.0, 5.0, ['gas_cyl_0', 'drum_1', 'sandbag_1', 'jerry_can_0'], 8, { min: 0.55 });
    this.cluster(0.0, -18.2, 5.0, ['sandbag_2', 'bollard_1', 'drum_3', 'crate_0'], 8, { min: 0.5 });
    this.cluster(16.0, 12.0, 3.4, ['gas_cyl_1', 'pipe_2', 'valve_0', 'jerry_can_1'], 6, { min: 0.45 });
    this.cluster(12.4, 15.0, 1.6, ['toolbox_0', 'pipe_0', 'drum_0'], 4, { min: 0.2 });
    this.cluster(-6.0, 9.6, 2.0, ['crate_2', 'pallet_1', 'medkit_0'], 4, { min: 0.2 });
    this.cluster(10.6, -3.4, 2.4, ['crate_5', 'ammo_can_2', 'tire_1'], 4, { min: 0.2 });
    this.cluster(7.0, 5.2, 2.4, ['crate_1', 'pallet_2', 'toolbox_2'], 4, { min: 0.2 });

    // Wall dressing: lamps, vents, signs and antennas sitting on the structures.
    const dressing = [
      ['lamp_0', -8.9, 3.0, Math.PI / 2, 1.2, 2.5],
      ['lamp_1', 9.1, 3.0, -Math.PI / 2, 1.0, 2.5],
      ['lamp_2', -9.0, -4.0, Math.PI / 2, 1.1, 2.3],
      ['lamp_3', 12.0, -6.1, Math.PI, 0.9, 2.6],
      ['vent_0', -12.0, 2.2, 0, 1.0, 2.2],
      ['vent_1', 9.2, -14.0, -Math.PI / 2, 1.1, 2.8],
      ['vent_2', -19.0, -9.0, Math.PI / 2, 0.9, 2.0],
      ['antenna_0', 17.4, -15.6, 0, 1.0, 4.4],
      ['antenna_1', -20.6, 20.4, 0, 1.1, 5.2],
      ['antenna_2', 6.0, 21.4, 0, 0.9, 3.2],
      ['dish_0', 18.8, -20.8, 0.6, 1.0, 5.6],
      ['dish_1', -11.6, -18.4, -0.4, 0.9, 7.0],
      ['sign_0', 4.0, 21.0, Math.PI, 1.0, 0],
      ['sign_1', -20.8, -14.0, Math.PI / 2, 1.0, 0],
      ['sign_2', 20.8, 10.0, -Math.PI / 2, 0.9, 0],
      ['terminal_1', -13.0, -8.4, 0.2, 1.0, 0],
      ['terminal_2', 15.6, -7.2, Math.PI, 0.9, 0],
      ['medkit_1', -9.6, -12.2, 0, 0.8, 1.3],
      ['medkit_2', 9.4, -7.0, Math.PI, 0.8, 1.3],
      ['toolbox_1', 18.0, 16.4, 0.4, 1.0, 0],
      ['canteen_2', -12.4, -6.8, 0, 1.0, 0],
      ['bunk_2', 10.4, -14.6, Math.PI / 2, 1.0, 0]
    ];
    for (const [key, x, z, rot, s, y] of dressing) {
      this.place(key, x, z, rot, s, y);
    }

    // Scatter the tiny stuff — casings, mags, belts, grenades — where it reads.
    this.scatter(TINY, 46, { min: 0.12 });

    this.finalise();
    return this;
  }

  cluster(cx, cz, radius, keys, count, opts = {}) {
    const rnd = this.rnd;
    const minGap = opts.min !== undefined ? opts.min : 0.5;
    let placed = 0;
    for (let attempt = 0; attempt < count * 8 && placed < count; attempt++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * radius;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (Math.abs(x) > 21 || Math.abs(z) > 21) continue;
      if (!this.world.isFree(x, z, 0.42)) continue;
      if (!this.hasGap(x, z, minGap)) continue;
      const key = keys[(rnd() * keys.length) | 0];
      if (!this.library.get(key)) continue;
      this.place(key, x, z, rnd() * Math.PI * 2, 0.92 + rnd() * 0.22);
      placed++;
    }
  }

  scatter(keys, count, opts = {}) {
    const rnd = this.rnd;
    const minGap = opts.min !== undefined ? opts.min : 0.2;
    let placed = 0;
    for (let attempt = 0; attempt < count * 10 && placed < count; attempt++) {
      const x = (rnd() - 0.5) * 42;
      const z = (rnd() - 0.5) * 42;
      if (!this.world.isFree(x, z, 0.2)) continue;
      if (!this.hasGap(x, z, minGap)) continue;
      const key = keys[(rnd() * keys.length) | 0];
      if (!this.library.get(key)) continue;
      this.place(key, x, z, rnd() * Math.PI * 2, 0.9 + rnd() * 0.3);
      placed++;
    }
  }

  hasGap(x, z, gap) {
    for (let i = 0; i < this.placed.length; i++) {
      const p = this.placed[i];
      const dx = p.x - x;
      const dz = p.z - z;
      if (dx * dx + dz * dz < gap * gap) return false;
    }
    return true;
  }

  place(key, x, z, rot, scale = 1, y = 0) {
    const asset = this.library.get(key);
    if (!asset || !asset.geometry) return false;
    // never drop a prop on the player's spawn point
    if (Math.hypot(x - 0, z - 16.5) < 2.6) return false;

    this.euler.set(0, rot, 0);
    this.quat.setFromEuler(this.euler);
    this.posVec.set(x, y, z);
    this.scaleVec.set(scale, scale, scale);
    this.matrix.compose(this.posVec, this.quat, this.scaleVec);

    this.batch.addGeometry(asset.geometry, this.matrix, asset.color, {
      ao: heightAo,
      jitter: 0.05,
      uvScale: 1
    });
    if (asset.glow) {
      this.glowBatch.addGeometry(asset.glow.geometry, this.matrix, asset.glow.color, {
        ao: () => 1,
        jitter: 0
      });
    }

    const h = (asset.size ? asset.size.y : 0) * scale;
    const w = (asset.size ? asset.size.x : 0) * scale;
    const d = (asset.size ? asset.size.z : 0) * scale;
    const quarterTurn = Math.abs(Math.round(rot / (Math.PI / 2))) % 2 === 1;
    const fw = quarterTurn ? d : w;
    const fd = quarterTurn ? w : d;

    if (asset.solid && h > 0.3 && fw > 0.18 && fd > 0.18) {
      this.world.addSolid(x - fw / 2, z - fd / 2, x + fw / 2, z + fd / 2, y + h);
    }

    this.placed.push({ x, z, key });
    this.count++;
    return true;
  }

  finalise() {
    if (this.batch.vertexCount > 0) {
      const geo = this.batch.build('props');
      const mesh = new THREE.Mesh(geo, this.world.materials.metal);
      mesh.name = 'props';
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      this.mesh = mesh;
    }
    if (this.glowBatch.vertexCount > 0) {
      const geo = this.glowBatch.build('propGlow');
      const mesh = new THREE.Mesh(geo, this.world.materials.emissive);
      mesh.name = 'propGlow';
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      this.meshGlow = mesh;
    }
  }
}
