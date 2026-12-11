import * as THREE from 'three';
import { GeoBatch, heightAo } from './geo.js';
import { clamp, mulberry32, rand } from '../core/math.js';

const C = {
  concrete: 0x9aa2a2,
  concreteDark: 0x6f7676,
  concreteWarm: 0xa19c88,
  metal: 0x8b949c,
  metalDark: 0x5a636b,
  rust: 0x8a5a34,
  tealBox: 0x337f79,
  orangeBox: 0x9c5a26,
  oliveBox: 0x606a4c,
  greyBox: 0x707980,
  sandbag: 0x9d9169,
  hazard: 0xc9a227,
  teal: 0x1ce2cf,
  orange: 0xff7a1a,
  red: 0xff2a1a,
  black: 0x1a1e20
};

const BOUND = 22;

function mat(tex, opts = {}) {
  return new THREE.MeshPhongMaterial({
    map: tex,
    vertexColors: true,
    shininess: 6,
    specular: new THREE.Color(0x191c1e),
    ...opts
  });
}

/**
 * The whole compound: perimeter, two buildings, a courtyard of containers, cover,
 * floodlights, fences, decals and the sky. Static geometry is merged into a few
 * batches, and every solid also lands in `obstacles` for collision, bullets and AI.
 */
export class World {
  constructor(scene, tex) {
    this.scene = scene;
    this.tex = tex;
    this.obstacles = [];
    this.patrolNodes = [];
    this.coverPoints = [];
    this.spawnPoints = [];
    this.pickupSpots = [];
    this.pointLights = [];
    this.time = 0;
    this.enemySpawns = [];

    this.b = {
      concrete: new GeoBatch(),
      concreteDark: new GeoBatch(),
      metal: new GeoBatch(),
      sandbag: new GeoBatch(),
      ground: new GeoBatch(),
      hazard: new GeoBatch(),
      emissive: new GeoBatch(),
      pool: new GeoBatch(),
      shaft: new GeoBatch(),
      fence: new GeoBatch(),
      puddle: new GeoBatch(),
      decal: new GeoBatch()
    };

    this.rnd = mulberry32(1337);
    this.materials = null;
    this.meshes = [];
  }

  // ── collision & query primitives ────────────────────────────────

  addSolid(x0, z0, x1, z1, top) {
    const box = {
      x0: Math.min(x0, x1),
      x1: Math.max(x0, x1),
      z0: Math.min(z0, z1),
      z1: Math.max(z0, z1),
      top
    };
    this.obstacles.push(box);
    return box;
  }

  /** Box that is drawn but never blocks (roofs, overhead pipes, catwalks). */
  box(batch, x, y, z, sx, sy, sz, color, opts = {}) {
    this.b[batch].box(x, y, z, sx, sy, sz, color, {
      ao: heightAo,
      jitter: 0.07,
      ...opts
    });
  }

  solidBox(batch, x, z, sx, sz, h, color, opts = {}) {
    this.box(batch, x, 0, z, sx, h, sz, color, opts);
    return this.addSolid(x - sx / 2, z - sz / 2, x + sx / 2, z + sz / 2, h);
  }

  /**
   * Wall between two points on one axis. `thick` is the wall thickness.
   */
  wall(x0, z0, x1, z1, h, thick, batch, color, opts = {}) {
    if (Math.abs(z1 - z0) < 0.01) {
      return this.solidBox(batch, (x0 + x1) / 2, z0, Math.abs(x1 - x0), thick, h, color, opts);
    }
    return this.solidBox(batch, x0, (z0 + z1) / 2, thick, Math.abs(z1 - z0), h, color, opts);
  }

  resolveCircle(pos, radius, feetY) {
    let hit = null;
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < this.obstacles.length; i++) {
        const b = this.obstacles[i];
        if (b.top <= feetY + 0.36) continue;
        if (pos.x < b.x0 - radius || pos.x > b.x1 + radius) continue;
        if (pos.z < b.z0 - radius || pos.z > b.z1 + radius) continue;

        const cx = clamp(pos.x, b.x0, b.x1);
        const cz = clamp(pos.z, b.z0, b.z1);
        let dx = pos.x - cx;
        let dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;

        if (d2 > 1e-8) {
          const d = Math.sqrt(d2) || 0.0001;
          const push = radius - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          const left = pos.x - b.x0;
          const right = b.x1 - pos.x;
          const front = pos.z - b.z0;
          const back = b.z1 - pos.z;
          const m = Math.min(left, right, front, back);
          if (m === left) pos.x = b.x0 - radius;
          else if (m === right) pos.x = b.x1 + radius;
          else if (m === front) pos.z = b.z0 - radius;
          else pos.z = b.z1 + radius;
        }
        hit = b;
      }
    }
    pos.x = clamp(pos.x, -BOUND + 0.5, BOUND - 0.5);
    pos.z = clamp(pos.z, -BOUND + 0.5, BOUND - 0.5);
    return hit;
  }

  groundHeight(x, z, feetY) {
    let h = 0;
    for (let i = 0; i < this.obstacles.length; i++) {
      const b = this.obstacles[i];
      if (x < b.x0 - 0.15 || x > b.x1 + 0.15 || z < b.z0 - 0.15 || z > b.z1 + 0.15) continue;
      if (b.top <= feetY + 0.42 && b.top > h) h = b.top;
    }
    return h;
  }

  /** Nearest hit for a ray, in distance units, with the face normal. */
  raycast(origin, dir, maxDist) {
    let bestT = maxDist;
    let bestBox = null;
    for (let i = 0; i < this.obstacles.length; i++) {
      const b = this.obstacles[i];
      const t = this._rayBox(origin, dir, b, bestT);
      if (t >= 0 && t < bestT) {
        bestT = t;
        bestBox = b;
      }
    }
    if (!bestBox) return { dist: maxDist, hit: false, normal: null };
    const px = origin.x + dir.x * bestT;
    const py = origin.y + dir.y * bestT;
    const pz = origin.z + dir.z * bestT;
    const n = new THREE.Vector3();
    const e = 0.02;
    if (Math.abs(px - bestBox.x0) < e) n.set(-1, 0, 0);
    else if (Math.abs(px - bestBox.x1) < e) n.set(1, 0, 0);
    else if (Math.abs(pz - bestBox.z0) < e) n.set(0, 0, -1);
    else if (Math.abs(pz - bestBox.z1) < e) n.set(0, 0, 1);
    else n.set(0, 1, 0);
    return { dist: bestT, hit: true, normal: n };
  }

  _rayBox(o, d, b, maxT) {
    let t0 = 0;
    let t1 = maxT;

    // X slab
    if (Math.abs(d.x) < 1e-7) {
      if (o.x < b.x0 || o.x > b.x1) return -1;
    } else {
      const inv = 1 / d.x;
      let ta = (b.x0 - o.x) * inv;
      let tb = (b.x1 - o.x) * inv;
      if (ta > tb) {
        const tmp = ta;
        ta = tb;
        tb = tmp;
      }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }

    // Z slab
    if (Math.abs(d.z) < 1e-7) {
      if (o.z < b.z0 || o.z > b.z1) return -1;
    } else {
      const inv = 1 / d.z;
      let ta = (b.z0 - o.z) * inv;
      let tb = (b.z1 - o.z) * inv;
      if (ta > tb) {
        const tmp = ta;
        ta = tb;
        tb = tmp;
      }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }

    // Y slab (0 .. top)
    if (Math.abs(d.y) < 1e-7) {
      if (o.y < 0 || o.y > b.top) return -1;
    } else {
      const inv = 1 / d.y;
      let ta = (0 - o.y) * inv;
      let tb = (b.top - o.y) * inv;
      if (ta > tb) {
        const tmp = ta;
        ta = tb;
        tb = tmp;
      }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }

    return t0 > 0.001 ? t0 : -1;
  }

  lineOfSight(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < 0.2) return true;
    const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
    const hit = this.raycast(a, dir, dist - 0.35);
    return !hit.hit;
  }

  isFree(x, z, radius) {
    for (let i = 0; i < this.obstacles.length; i++) {
      const b = this.obstacles[i];
      const cx = clamp(x, b.x0, b.x1);
      const cz = clamp(z, b.z0, b.z1);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < radius * radius) return false;
    }
    return Math.abs(x) < BOUND - 1 && Math.abs(z) < BOUND - 1;
  }

  randomSpawnAwayFrom(pos, minDist = 14) {
    const candidates = this.enemySpawns.filter((p) => {
      const dx = p.x - pos.x;
      const dz = p.z - pos.z;
      return dx * dx + dz * dz > minDist * minDist;
    });
    const list = candidates.length ? candidates : this.enemySpawns;
    return list[(Math.random() * list.length) | 0].clone();
  }

  nearestCover(x, z, threat, maxDist = 18) {
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < this.coverPoints.length; i++) {
      const p = this.coverPoints[i];
      const dx = p.x - x;
      const dz = p.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxDist * maxDist) continue;
      // prefer cover that is close, but stay in front of the threat
      const eye = { x: threat.x, y: 1.6, z: threat.z };
      const target = { x: p.x, y: 1.1, z: p.z };
      const hidden = !this.lineOfSight(eye, target);
      const score = d2 * (hidden ? 0.55 : 1.6) + (p.used ? 12 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (best) best.used = (best.used || 0) + 1;
    return best;
  }

  // ── build ─────────────────────────────────────────────────────

  build() {
    this.buildSky();
    this.buildGround();
    this.buildPerimeter();
    this.buildHangar();
    this.buildBarracks();
    this.buildCourtyard();
    this.buildTowers();
    this.buildFences();
    this.buildLighting();
    this.buildPoints();
    this.finalize();
    return this;
  }

  buildSky() {
    const skyGeo = new THREE.SphereGeometry(118, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.tex.sky,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.scene.add(sky);

    const starCount = 420;
    const positions = new Float32Array(starCount * 3);
    const rnd = mulberry32(77);
    for (let i = 0; i < starCount; i++) {
      const a = rnd() * Math.PI * 2;
      const el = (0.12 + rnd() * 0.86) * (Math.PI / 2);
      const r = 104;
      positions[i * 3] = Math.cos(a) * Math.cos(el) * r;
      positions[i * 3 + 1] = Math.sin(el) * r;
      positions[i * 3 + 2] = Math.sin(a) * Math.cos(el) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.85,
      color: 0xbcd2e6,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
      fog: false,
      depthWrite: false
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    this.scene.add(stars);
    this.stars = stars;

    const moon = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.tex.glow,
        color: 0xd7e8ff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        fog: false,
        depthWrite: false
      })
    );
    moon.position.set(-44, 52, -86);
    moon.scale.setScalar(26);
    this.scene.add(moon);

    this.scene.fog = new THREE.FogExp2(0x0a1218, 0.023);
    this.scene.background = new THREE.Color(0x05080b);
  }

  buildGround() {
    this.b.ground.ground(0, 0, 0, 120, 120, 0x8d949a, { uvScale: 26 });
    // courtyard slab, faded warmer concrete
    this.b.ground.ground(0, 0.02, 0, 44, 44, 0x9aa0a0, { uvScale: 12 });
    // worn lanes
    this.b.ground.ground(-14, 0.03, -6, 9, 20, 0x7b8288, { uvScale: 8 });
    this.b.ground.ground(13, 0.031, -11, 8, 12, 0x7b8288, { uvScale: 8 });
    this.b.ground.ground(0, 0.033, 8, 40, 7, 0x848a90, { uvScale: 10 });

    // puddles catch the floodlights — separate glossy mesh
    const puddles = [
      [-6, 12, 5, 3],
      [3, 4.5, 4, 2.4],
      [-13, 1, 3.4, 2.2],
      [8.5, -8, 4.5, 2.8],
      [16, 8, 3, 2],
      [-4, -6, 3.2, 2.6],
      [11, 16, 4, 2.2]
    ];
    for (const [x, z, w, d] of puddles) {
      this.b.puddle.ground(x, 0.045, z, w, d, 0x1a2a33, { uvScale: 1, rotY: rand(0, 3) });
    }

    // hazard paint at the doorways
    this.b.hazard.ground(-9.2, 0.05, -1, 0.5, 3.4, 0xffffff, { uvScale: 2.2 });
    this.b.hazard.ground(9.2, 0.05, -11, 0.5, 3.4, 0xffffff, { uvScale: 2.2 });
    this.b.hazard.ground(0, 0.05, -21.2, 8, 0.7, 0xffffff, { uvScale: 3 });
  }

  buildPerimeter() {
    const h = 3.6;
    const t = 0.8;
    // north wall with a gate opening
    this.wall(-22, -22, -3.2, -22, h, t, 'concrete', C.concrete);
    this.wall(3.2, -22, 22, -22, h, t, 'concrete', C.concrete);
    this.wall(-22, 22, 22, 22, 3.2, t, 'concreteDark', C.concreteDark);
    this.wall(-22, -22, -22, 22, 3.4, t, 'concrete', C.concrete);
    this.wall(22, -22, 22, 22, 3.4, t, 'concrete', C.concrete);

    // gate: steel frame + plate barrier
    this.solidBox('metal', 0, -22, 6.6, 0.4, 2.8, C.metalDark);
    for (let i = -2; i <= 2; i++) {
      this.box('metal', i * 1.3, 2.9, -22, 0.14, 0.2, 0.44, C.metal);
    }
    this.box('emissive', -3.1, 3.1, -21.55, 0.5, 0.22, 0.1, 0x1ce2cf, { jitter: 0 });
    this.box('emissive', 3.1, 3.1, -21.55, 0.5, 0.22, 0.1, 0xff7a1a, { jitter: 0 });

    // coping on top of every wall + pillars
    const coping = 0.28;
    for (let x = -22; x <= 22; x += 4.4) {
      if (Math.abs(x) < 4) continue;
      this.box('concreteDark', x, h, -22, 0.9, coping, 1.1, C.concreteDark);
    }
    for (let x = -22; x <= 22; x += 4.6) {
      this.box('concreteDark', x, 3.2, 22, 0.9, coping, 1.1, C.concreteDark);
    }
    for (let z = -22; z <= 22; z += 4.6) {
      this.box('concreteDark', -22, 3.4, z, 1.1, coping, 0.9, C.concreteDark);
      this.box('concreteDark', 22, 3.4, z, 1.1, coping, 0.9, C.concreteDark);
    }

    // buttresses and grime band along the inside
    for (let z = -19; z <= 19; z += 6) {
      this.solidBox('concreteDark', -21.2, z, 0.7, 1.2, 3.4, C.concreteDark);
      this.solidBox('concreteDark', 21.2, z, 0.7, 1.2, 3.4, C.concreteDark);
    }
    for (let x = -19; x <= 19; x += 6) {
      this.solidBox('concreteDark', x, -21.2, 1.2, 0.7, 3.4, C.concreteDark);
    }

    // teal guide strip just above head height, north + south
    this.box('emissive', 0, 2.9, -21.5, 44, 0.08, 0.06, 0x1ce2cf, { jitter: 0 });
    this.box('emissive', 0, 2.6, 21.5, 44, 0.06, 0.06, 0x1ce2cf, { jitter: 0 });

    // stencil sign on the north wall
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 1.7),
      new THREE.MeshBasicMaterial({
        map: this.tex.stencil,
        transparent: true,
        depthWrite: false,
        opacity: 0.8
      })
    );
    sign.position.set(7.5, 1.9, -21.55);
    this.scene.add(sign);

    // barbed wire coils on the perimeter (visual only)
    for (let i = 0; i < 16; i++) {
      const x = -21 + i * 2.8;
      this.box('metalDark', x, 3.55, -22, 2.6, 0.06, 0.06, C.metalDark);
      this.box('metalDark', x, 3.75, -22, 2.6, 0.04, 0.04, C.metalDark);
    }
    void mulberry32;
  }

  buildHangar() {
    const h = 5.4;
    const t = 0.5;
    // shell: north, south, west walls solid; east wall with a 4m doorway
    this.wall(-19, -14, -9, -14, h, t, 'concrete', C.concrete);
    this.wall(-19, 2, -9, 2, h, t, 'concrete', C.concrete);
    this.wall(-19, -14, -19, 2, h, t, 'concrete', C.concrete);
    this.wall(-9, -14, -9, -3, h, t, 'concrete', C.concrete);
    this.wall(-9, 1, -9, 2, h, t, 'concrete', C.concrete);

    // roof beams + roof (visual)
    for (let z = -13; z <= 1.5; z += 2.4) {
      this.box('metalDark', -14, h, z, 10.4, 0.28, 0.3, C.metalDark);
    }
    for (let z = -13; z <= 1; z += 2.2) {
      this.box('metalDark', -14, h + 0.28, z, 10.6, 0.08, 2.2, 0x2b3238);
    }
    // door frame + hazard lintel
    this.solidBox('metal', -9, -3.05, 0.7, 0.5, h, C.metalDark);
    this.solidBox('metal', -9, 1.05, 0.7, 0.5, h, C.metalDark);
    this.box('emissive', -8.85, 2.7, -1, 0.1, 0.12, 3.8, 0xff7a1a, { jitter: 0 });

    // interior partition
    this.wall(-14, -8, -14, -2, 3.2, 0.4, 'concreteDark', C.concreteDark);
    this.solidBox('concreteDark', -15.6, -8, 1.4, 0.4, 3.2, C.concreteDark);
    this.solidBox('concreteDark', -12.4, -8, 1.4, 0.4, 3.2, C.concreteDark);

    // floor grime + interior lights
    this.b.ground.ground(-14, 0.04, -6, 9.4, 15.4, 0x7e858a, { uvScale: 6 });
    this.box('emissive', -14, h - 0.6, -6, 3.2, 0.06, 0.12, 0x2fd8d0, { jitter: 0 });

    // crates inside as cover
    this.solidBox('metal', -17, -11, 2.0, 2.0, 1.5, C.metalDark);
    this.solidBox('metal', -16.6, -4.4, 1.7, 1.7, 1.2, C.oliveBox);
    this.solidBox('metal', -11.4, -10.2, 1.6, 1.6, 1.0, C.orangeBox);

    // a lamp under the roof beam
    this.floodLight(-12.5, h - 0.9, -6, 0xffa050, 26, 0.9, true);
  }

  buildBarracks() {
    const h = 4.2;
    const t = 0.45;
    this.wall(9, -16, 18, -16, h, t, 'concreteDark', C.concreteDark);
    this.wall(9, -6, 18, -6, h, t, 'concreteDark', C.concreteDark);
    this.wall(9, -16, 9, -12.5, h, t, 'concrete', C.concrete);
    this.wall(9, -9.5, 9, -6, h, t, 'concrete', C.concrete);
    this.wall(18, -16, 18, -6, h, t, 'concrete', C.concrete);

    // roof + interior partition with door
    this.box('metalDark', 13.5, h, -11, 9.4, 0.22, 10.4, 0x2e353b);
    this.wall(9.2, -11, 12, -11, 3.0, 0.35, 'concreteDark', C.concreteWarm);
    this.wall(14.4, -11, 18, -11, 3.0, 0.35, 'concreteDark', C.concreteWarm);

    // window slits
    for (const x of [10.6, 15.4]) {
      this.box('emissive', x, 2.2, -15.7, 1.5, 0.5, 0.1, 0xffa860, { jitter: 0 });
    }
    // door frame
    this.solidBox('metal', 9, -12.5, 0.6, 0.4, h, C.metalDark);
    this.solidBox('metal', 9, -9.5, 0.6, 0.4, h, C.metalDark);
    this.box('emissive', 9.1, 2.5, -11, 0.08, 0.1, 3, 0x1ce2cf, { jitter: 0 });

    // interior detail: bunks and desks (cover)
    for (let i = 0; i < 3; i++) {
      const z = -14 + i * 2.6;
      this.solidBox('metal', 16.5, z, 2.4, 1.0, 0.65, C.metalDark);
      this.box('metal', 16.5, 0.65, z, 2.3, 0.08, 0.92, 0x4a5258);
    }
    this.solidBox('metal', 11, -13.6, 1.8, 0.9, 0.85, C.metalDark);
    this.solidBox('metal', 11, -8, 1.6, 1.6, 1.1, C.oliveBox);

    // interior strip light (emissive, to stay inside the mobile light budget)
    this.box('emissive', 13.5, h - 0.62, -11.5, 4.2, 0.06, 0.14, 0x2fd8d0, { jitter: 0 });
  }

  container(x, z, along, color) {
    const w = along === 'x' ? 6.1 : 2.45;
    const d = along === 'x' ? 2.45 : 6.1;
    const h = 2.55;
    this.solidBox('metal', x, z, w, d, h, color);

    // ribs
    const ribs = 7;
    for (let i = 0; i < ribs; i++) {
      const t = (i + 0.5) / ribs - 0.5;
      if (along === 'x') {
        this.box('metalDark', x + t * w * 0.98, 0.1, z - d / 2 - 0.03, 0.16, h - 0.2, 0.1, C.metalDark, { jitter: 0 });
        this.box('metalDark', x + t * w * 0.98, 0.1, z + d / 2 + 0.03, 0.16, h - 0.2, 0.1, C.metalDark, { jitter: 0 });
      } else {
        this.box('metalDark', x - w / 2 - 0.03, 0.1, z + t * d * 0.98, 0.1, h - 0.2, 0.16, C.metalDark, { jitter: 0 });
        this.box('metalDark', x + w / 2 + 0.03, 0.1, z + t * d * 0.98, 0.1, h - 0.2, 0.16, C.metalDark, { jitter: 0 });
      }
    }
    // frame rails top and bottom
    this.box('metalDark', x, h - 0.12, z, w + 0.1, 0.12, d + 0.1, C.metalDark);
    this.box('metalDark', x, 0.04, z, w + 0.1, 0.1, d + 0.1, C.metalDark);
    // door bars on one end
    if (along === 'x') {
      this.box('metal', x - w / 2 - 0.06, 0.2, z, 0.08, h - 0.5, d * 0.7, C.metal);
    } else {
      this.box('metal', x, 0.2, z - d / 2 - 0.06, w * 0.7, h - 0.5, 0.08, C.metal);
    }
    // accent strip of light over the top rail
    this.box('emissive', x, h + 0.02, z, w * 0.8, 0.05, 0.06, 0x1ce2cf, { jitter: 0 });
  }

  buildCourtyard() {
    // containers making lanes and cover
    this.container(-6.5, 1.0, 'x', C.tealBox);
    this.container(7.0, 5.0, 'z', C.orangeBox);
    this.container(0.0, 9.5, 'x', C.oliveBox);
    this.container(-11.5, 8.5, 'z', C.greyBox);
    this.container(10.5, -3.5, 'x', C.orangeBox);
    this.container(14.0, 6.5, 'x', C.tealBox);

    // stacked container (drawn above, collision already covered below)
    this.box('metal', -6.5, 2.55, 1.0, 6.1, 2.55, 2.45, C.oliveBox);
    this.box('metalDark', -6.5, 5.05, 1.0, 6.2, 0.12, 2.55, C.metalDark);
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7 - 0.5;
      this.box('metalDark', -6.5 + t * 6, 2.65, 1.0 - 1.26, 0.16, 2.3, 0.1, C.metalDark, { jitter: 0 });
      this.box('metalDark', -6.5 + t * 6, 2.65, 1.0 + 1.26, 0.16, 2.3, 0.1, C.metalDark, { jitter: 0 });
    }

    // low sandbag emplacements (auto-jump targets)
    const bags = [
      [-3.5, 13.4, 4.2, 0.7],
      [3.4, 13.4, 3.4, 0.7],
      [-14.5, -4.0, 0.7, 4.0],
      [12.6, 11.4, 3.4, 0.7],
      [-8.2, -9.0, 3.0, 0.7]
    ];
    for (const [x, z, w, d] of bags) {
      this.solidBox('sandbag', x, z, w, d, 1.02, C.sandbag, { uvScale: 2.2 });
      // second course offset
      this.box('sandbag', x, 1.02, z, w * 0.96, 0.28, d * 0.9, 0xb0a276, { uvScale: 2.2 });
    }

    // jersey barriers
    const barrier = (x, z, along) => {
      const w = along === 'x' ? 2.4 : 0.7;
      const d = along === 'x' ? 0.7 : 2.4;
      this.solidBox('concreteWarm', x, z, w, d, 0.92, C.concreteWarm);
      this.box('hazard', x, 0.92, z, w * 0.98, 0.14, d * 0.86, 0xffffff, { uvScale: 1.6 });
    };
    barrier(-1.5, -6.5, 'x');
    barrier(2.0, -6.5, 'x');
    barrier(-2.0, 16.5, 'x');
    barrier(5.5, 16.5, 'x');
    barrier(-17.5, 11.5, 'z');
    barrier(17.5, 1.5, 'z');

    // crates (0.9 high, jumpable)
    const crates = [
      [-4.2, -10.5, C.orangeBox],
      [4.6, -10.0, C.oliveBox],
      [6.4, 12.8, C.metalDark],
      [-10.4, 3.4, C.metalDark],
      [13.6, 12.2, C.oliveBox],
      [-16.5, 4.8, C.metalDark],
      [1.8, 3.0, C.orangeBox],
      [-7.8, 16.2, C.oliveBox]
    ];
    for (const [x, z, color] of crates) {
      this.solidBox('metal', x, z, 1.15, 1.15, 0.9, color);
      this.box('metalDark', x, 0.9, z, 1.2, 0.08, 1.2, C.metalDark);
      this.box('metalDark', x, 0.62, z, 1.2, 0.06, 0.06, C.metalDark, { jitter: 0 });
    }

    // truck as hard cover
    this.solidBox('metal', -4.5, 18.0, 5.6, 2.2, 1.35, C.oliveBox);
    this.box('metal', -6.2, 1.35, 18.0, 2.2, 1.2, 2.1, C.metalDark);
    this.box('emissive', -4.5, 1.15, 16.9, 0.4, 0.18, 0.1, 0xff7a1a, { jitter: 0 });
    for (const wx of [-6.6, -2.4]) {
      this.box('metalDark', wx, 0.1, 17.0, 1.0, 0.9, 1.0, C.black);
      this.box('metalDark', wx, 0.1, 19.0, 1.0, 0.9, 1.0, C.black);
    }

    // generator + fuel tanks
    this.solidBox('metal', 12.5, 15.5, 2.4, 1.6, 1.5, C.metalDark);
    this.box('emissive', 13.6, 0.9, 15.5, 0.1, 0.4, 1.2, 0xff7a1a, { jitter: 0 });
    for (const z of [11.0, 14.4]) {
      this.solidBox('metal', 18.6, z, 2.9, 2.9, 3.4, C.rust);
      this.box('metalDark', 18.6, 3.4, z, 3.1, 0.2, 3.1, C.metalDark);
      this.box('metalDark', 18.6, 3.0, z, 3.0, 0.1, 3.0, C.metalDark);
    }

    // pipes along the barrack wall
    for (let i = 0; i < 3; i++) {
      this.box('metalDark', 9.4, 1.2 + i * 0.55, -4.6, 0.22, 0.22, 12, 0x6d7680);
    }
    this.box('metalDark', 9.45, 2.4, -9.5, 0.6, 0.6, 0.6, 0x7d868f);

    // catwalk detail on the west wall (overhead, not a collider)
    this.box('metalDark', -20.8, 1.2, 6, 1.2, 0.12, 12, C.metalDark);
    this.box('metalDark', -20.2, 1.2, 6, 0.1, 0.9, 12, C.metalDark);
  }

  buildTowers() {
    const tower = (cx, cz, h) => {
      const s = 4.6;
      this.solidBox('concrete', cx - s / 2, cz - s / 2, 0.6, s, h, C.concrete);
      this.solidBox('concrete', cx + s / 2, cz - s / 2, 0.6, s, h, C.concrete);
      this.solidBox('concrete', cx - s / 2, cz + s / 2, s, 0.6, h, C.concrete);
      this.solidBox('concrete', cx + s / 2, cz + s / 2, s, 0.6, h, C.concrete);
      this.box('metalDark', cx, h, cz, s + 0.4, 0.2, s + 0.4, C.metalDark);
      this.box('emissive', cx, h - 0.35, cz - s / 2 - 0.05, s * 0.7, 0.12, 0.08, 0x1ce2cf, { jitter: 0 });
    };
    tower(-19.2, 18.6, 4.8);
    tower(19.2, -18.6, 5.4);
    // red beacon on the tall tower
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a1a).multiplyScalar(3) })
    );
    beacon.position.set(19.2, 5.8, -18.6);
    this.scene.add(beacon);
    this.beacon = beacon;

    const lamp = new THREE.PointLight(0xff2a1a, 16, 16, 2);
    lamp.position.set(19.2, 5.6, -18.6);
    this.scene.add(lamp);
    this.pointLights.push({ light: lamp, base: 16, flicker: 0.5 });
  }

  buildFences() {
    const panel = (x, z, along, len) => {
      const w = along === 'x' ? len : 0.1;
      const d = along === 'x' ? 0.1 : len;
      this.addSolid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 2.6);
      const geo = new THREE.PlaneGeometry(along === 'x' ? len : 0.02, 2.4);
      const m = new THREE.Matrix4();
      m.makeRotationY(along === 'x' ? 0 : Math.PI / 2);
      m.setPosition(x, 1.3, z);
      this.b.fence.addGeometry(geo, m, 0x8b949c, { uvScale: len / 2.2 });
      geo.dispose();
      // posts
      const px = along === 'x' ? x - len / 2 : x;
      const pz = along === 'x' ? z : z - len / 2;
      this.solidBox('metalDark', px, pz, 0.14, 0.14, 2.7, C.metalDark);
    };
    panel(-15, -17.5, 'x', 5);
    panel(-5, -17.5, 'x', 5);
    panel(5, -17.5, 'x', 5);
    panel(15, -17.5, 'x', 5);
  }

  floodLight(x, y, z, color, intensity, size = 1, indoor = false) {
    const light = new THREE.PointLight(color, intensity, indoor ? 18 : 30, 2);
    light.position.set(x, y, z);
    this.scene.add(light);
    this.pointLights.push({ light, base: intensity, flicker: rand(0, 1) > 0.75 ? 1 : 0 });

    // glow pool on the ground
    const gx = x;
    const gz = z;
    const poolSize = indoor ? 6 : 11;
    this.b.pool.ground(gx, 0.06, gz, poolSize * size, poolSize * size, color, {
      uvScale: 1,
      ao: () => 1
    });

    // volumetric shaft
    const h = Math.max(1.2, y);
    const shaftGeo = new THREE.CylinderGeometry(0.22 * size, (indoor ? 2.2 : 3.4) * size, h, 10, 1, true);
    const m = new THREE.Matrix4();
    m.setPosition(x, y - h / 2, z);
    this.b.shaft.addGeometry(shaftGeo, m, color, { uvScale: 1, ao: () => 0.32 });
    shaftGeo.dispose();
  }

  buildLighting() {
    const hemi = new THREE.HemisphereLight(0x2b3f52, 0x090b0d, 0.85);
    this.scene.add(hemi);

    const moon = new THREE.DirectionalLight(0xa8c8e2, 0.95);
    moon.position.set(-30, 42, -26);
    this.scene.add(moon);

    const fill = new THREE.DirectionalLight(0x2b4a5a, 0.35);
    fill.position.set(24, 18, 30);
    this.scene.add(fill);

    // four floodlights around the compound
    this.floodLight(-16.5, 6.4, 12.0, 0xffa050, 60, 1.15);
    this.floodLight(15.0, 6.4, 12.5, 0xff9a48, 55, 1.05);
    this.floodLight(-11.5, 6.6, -18.0, 0xffb060, 55, 1.0);
    this.floodLight(16.5, 6.6, -14.0, 0xff8c40, 50, 1.0);

    // lamp posts (geometry for the floods above)
    const pole = (x, z, h) => {
      this.solidBox('metalDark', x, z, 0.34, 0.34, h, C.metalDark);
      this.box('metalDark', x, h - 0.2, z, 1.6, 0.24, 0.3, C.metalDark);
      this.box('metal', x + (x < 0 ? 0.7 : -0.7), h - 0.28, z, 0.7, 0.22, 0.5, C.metal);
      this.box('emissive', x + (x < 0 ? 0.7 : -0.7), h - 0.32, z, 0.62, 0.06, 0.42, 0xffb070, { jitter: 0 });
    };
    pole(-16.5, 12.0, 6.8);
    pole(15.0, 12.5, 6.8);
    pole(-11.5, -18.0, 7.0);
    pole(16.5, -14.0, 7.0);

    // teal strip lights inside the courtyard
    this.box('emissive', -13.6, 0.3, -6.5, 0.1, 0.1, 12, 0x1ce2cf, { jitter: 0 });
    this.box('emissive', 12.9, 0.35, -3.5, 0.1, 0.1, 9, 0x1ce2cf, { jitter: 0 });

    // dust motes drifting in the light
    const count = 260;
    const positions = new Float32Array(count * 3);
    const rnd = mulberry32(9);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rnd() - 0.5) * 44;
      positions[i * 3 + 1] = rnd() * 6 + 0.3;
      positions[i * 3 + 2] = (rnd() - 0.5) * 44;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dust = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        size: 0.06,
        color: 0xd8c8b0,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        sizeAttenuation: true,
        blending: THREE.AdditiveBlending
      })
    );
    this.scene.add(dust);
    this.dust = dust;
  }

  buildPoints() {
    this.enemySpawns = [
      new THREE.Vector3(-19, 0, 18),
      new THREE.Vector3(19, 0, 18),
      new THREE.Vector3(-19, 0, -18),
      new THREE.Vector3(19, 0, -18),
      new THREE.Vector3(0, 0, -18.5),
      new THREE.Vector3(-18.5, 0, 2),
      new THREE.Vector3(18.5, 0, -2),
      new THREE.Vector3(0, 0, 19.5),
      new THREE.Vector3(-14, 0, -12),
      new THREE.Vector3(15, 0, 14)
    ];
    this.spawnPoints = this.enemySpawns;

    this.patrolNodes = [
      new THREE.Vector3(0, 0, -8),
      new THREE.Vector3(-12, 0, 10),
      new THREE.Vector3(12, 0, 10),
      new THREE.Vector3(-16, 0, -2),
      new THREE.Vector3(14, 0, -1),
      new THREE.Vector3(0, 0, 4),
      new THREE.Vector3(-6, 0, -12),
      new THREE.Vector3(8, 0, -12),
      new THREE.Vector3(16, 0, 6),
      new THREE.Vector3(-14, 0, 14),
      new THREE.Vector3(6, 0, -4),
      new THREE.Vector3(-2, 0, -16),
      new THREE.Vector3(4, 0, 0),
      new THREE.Vector3(-9, 0, -4)
    ];

    this.pickupSpots = [
      new THREE.Vector3(-4, 0, 12.2),
      new THREE.Vector3(5, 0, 8.6),
      new THREE.Vector3(-15, 0, -6.5),
      new THREE.Vector3(13.2, 0, -7.5),
      new THREE.Vector3(0, 0, -2.5),
      new THREE.Vector3(-8, 0, 5.5),
      new THREE.Vector3(9, 0, 3.0)
    ];

    this.sampleCoverPoints();
  }

  /** Sample standable cover beside every solid — run again once props land. */
  sampleCoverPoints() {
    const rnd = mulberry32(555 + this.obstacles.length);
    for (const b of this.obstacles) {
      if (b.top < 0.7) continue;
      const offsets = [
        [b.x0 - 0.9, (b.z0 + b.z1) / 2],
        [b.x1 + 0.9, (b.z0 + b.z1) / 2],
        [(b.x0 + b.x1) / 2, b.z0 - 0.9],
        [(b.x0 + b.x1) / 2, b.z1 + 0.9]
      ];
      for (const [x, z] of offsets) {
        if (Math.abs(x) > BOUND - 1.5 || Math.abs(z) > BOUND - 1.5) continue;
        if (!this.isFree(x, z, 0.45)) continue;
        if (rnd() < 0.55) continue;
        this.coverPoints.push(new THREE.Vector3(x, 0, z));
      }
    }
    if (this.coverPoints.length > 240) this.coverPoints.length = 240;
  }

  finalize() {
    const t = this.tex;
    this.materials = {
      concrete: mat(t.concrete, { normalMap: t.concreteN, shininess: 8, specular: new THREE.Color(0x202426) }),
      concreteDark: mat(t.concreteDark, { normalMap: t.concreteDarkN, shininess: 6 }),
      concreteWarm: mat(t.concreteWarm, { normalMap: t.concreteN, shininess: 7 }),
      metal: mat(t.metal, { normalMap: t.metalN, shininess: 42, specular: new THREE.Color(0x5c6870) }),
      metalDark: mat(t.metalDark, { normalMap: t.metalN, shininess: 55, specular: new THREE.Color(0x6e7a84) }),
      sandbag: mat(t.sandbag, { normalMap: t.sandbagN, shininess: 3, specular: new THREE.Color(0x141412) }),
      ground: mat(t.ground, { normalMap: t.groundN, shininess: 14, specular: new THREE.Color(0x2a3844) }),
      hazard: mat(t.hazard, { normalMap: t.hazardN, shininess: 20, specular: new THREE.Color(0x333333) }),
      emissive: new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }),
      pool: new THREE.MeshBasicMaterial({
        map: t.lightPool,
        vertexColors: true,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: true
      }),
      shaft: new THREE.MeshBasicMaterial({
        map: t.glow,
        vertexColors: true,
        transparent: true,
        opacity: 0.1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true
      }),
      fence: new THREE.MeshBasicMaterial({
        map: t.chain,
        color: 0x8b949c,
        transparent: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        depthWrite: true,
        fog: true
      }),
      puddle: new THREE.MeshPhongMaterial({
        color: 0x0e1a22,
        vertexColors: true,
        shininess: 120,
        specular: new THREE.Color(0x9fc0dc),
        transparent: true,
        opacity: 0.85,
        depthWrite: false
      })
    };

    // vertex colours on the pools/shafts need HDR-ish values: brighten them
    this._boostBatch(this.b.pool, 1.35);
    this._boostBatch(this.b.shaft, 1.0);

    const add = (batch, material, name, order = 0) => {
      if (batch.vertexCount === 0) return;
      const geo = batch.build(name);
      const mesh = new THREE.Mesh(geo, material);
      mesh.name = name;
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      this.meshes.push(mesh);
    };

    add(this.b.ground, this.materials.ground, 'ground', -2);
    add(this.b.puddle, this.materials.puddle, 'puddles', -1);
    add(this.b.concrete, this.materials.concrete, 'concrete');
    add(this.b.concreteDark, this.materials.concreteDark, 'concreteDark');
    add(this.b.concreteWarm, this.materials.concreteWarm, 'concreteWarm');
    add(this.b.metal, this.materials.metal, 'metal');
    add(this.b.sandbag, this.materials.sandbag, 'sandbag');
    add(this.b.hazard, this.materials.hazard, 'hazard');
    add(this.b.emissive, this.materials.emissive, 'emissive', 1);
    add(this.b.pool, this.materials.pool, 'lightPools', 2);
    add(this.b.shaft, this.materials.shaft, 'lightShafts', 3);
    add(this.b.fence, this.materials.fence, 'fences', 0);
    add(this.b.decal, this.materials.emissive, 'decals', 1);
  }

  _boostBatch(batch, mul) {
    for (let i = 0; i < batch.col.length; i++) batch.col[i] *= mul;
  }

  update(dt) {
    this.time += dt;
    for (const entry of this.pointLights) {
      if (!entry.flicker) continue;
      const f = 0.82 + 0.18 * Math.sin(this.time * 11 + entry.flicker * 12) * Math.sin(this.time * 3.7);
      entry.light.intensity = entry.base * f;
    }
    if (this.stars) this.stars.rotation.y += dt * 0.004;
    if (this.dust) {
      this.dust.rotation.y += dt * 0.012;
      this.dust.position.y = Math.sin(this.time * 0.4) * 0.2;
    }
    if (this.beacon) {
      const p = (Math.sin(this.time * 2.2) + 1) * 0.5;
      this.beacon.scale.setScalar(0.8 + p * 0.5);
    }
  }
}
