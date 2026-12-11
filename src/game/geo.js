import * as THREE from 'three';

/**
 * Accumulates geometry into big merged batches so the whole compound costs a
 * handful of draw calls. Vertex colours carry the per-object tint, damage,
 * dirt and faked ambient occlusion.
 */
export class GeoBatch {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
  }

  get vertexCount() {
    return this.pos.length / 3;
  }

  /**
   * @param {THREE.BufferGeometry} geo source geometry (indexed or not)
   * @param {THREE.Matrix4} matrix world transform
   * @param {number|THREE.Color} color tint
   */
  addGeometry(geo, matrix, color, opts = {}) {
    const { uvScale = 1, ao = null, jitter = 0, jitterSeed = Math.random } = opts;
    const src = geo.index ? geo.toNonIndexed() : geo;
    const posAttr = src.getAttribute('position');
    const norAttr = src.getAttribute('normal');
    const uvAttr = src.getAttribute('uv');
    if (!posAttr) return;

    const pos = posAttr.array;
    const nor = norAttr ? norAttr.array : null;
    const uvs = uvAttr ? uvAttr.array : null;

    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const tint = color instanceof THREE.Color ? color : new THREE.Color(color);
    const tr = tint.r;
    const tg = tint.g;
    const tb = tint.b;

    let faceJitter = 1;
    for (let i = 0, vi = 0; i < pos.length; i += 3, vi++) {
      if (vi % 6 === 0 && jitter > 0) faceJitter = 1 + (jitterSeed() - 0.5) * jitter;

      p.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(matrix);
      this.pos.push(p.x, p.y, p.z);

      if (nor) {
        n.set(nor[i], nor[i + 1], nor[i + 2]).applyMatrix3(nm).normalize();
        this.nor.push(n.x, n.y, n.z);
      } else {
        this.nor.push(0, 1, 0);
      }

      if (uvs) {
        this.uv.push(uvs[vi * 2] * uvScale, uvs[vi * 2 + 1] * uvScale);
      } else {
        this.uv.push(p.x * 0.25, p.z * 0.25);
      }

      const shade = (ao ? ao(p.x, p.y, p.z) : 1) * faceJitter;
      this.col.push(tr * shade, tg * shade, tb * shade);
    }

    if (src !== geo) src.dispose();
  }

  box(x, y, z, sx, sy, sz, color, opts = {}) {
    const { rotY = 0, uvScale = Math.max(0.5, (sx + sz) * 0.22), ...rest } = opts;
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    const m = new THREE.Matrix4();
    if (rotY) m.makeRotationY(rotY);
    m.setPosition(x, y + sy / 2, z);
    this.addGeometry(geo, m, color, { uvScale, ...rest });
    geo.dispose();
    return this;
  }

  cyl(x, y, z, radius, height, color, opts = {}) {
    const { segs = 10, rotY = 0, uvScale = 1.6, ...rest } = opts;
    const geo = new THREE.CylinderGeometry(radius, radius, height, segs, 1, false);
    const m = new THREE.Matrix4();
    if (rotY) m.makeRotationY(rotY);
    m.setPosition(x, y + height / 2, z);
    this.addGeometry(geo, m, color, { uvScale, ...rest });
    geo.dispose();
    return this;
  }

  /** Flat, upward facing quad (light pools, puddles, decals, paint). */
  ground(x, y, z, w, d, color, opts = {}) {
    const { rotY = 0, uvScale = 1, ...rest } = opts;
    const geo = new THREE.PlaneGeometry(w, d);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, rotY, 'YXZ'));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    this.addGeometry(geo, m, color, { uvScale, ...rest });
    geo.dispose();
    return this;
  }

  build(name = 'batch') {
    const geo = new THREE.BufferGeometry();
    geo.name = name;
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
    return geo;
  }
}

/** Fake ambient occlusion: darker near the ground and in corners. */
export function heightAo(x, y, z) {
  const h = Math.min(1, Math.max(0, y / 2.8));
  const base = 0.5 + 0.5 * h;
  const edge = 0.82 + 0.18 * Math.min(1, Math.abs(x) / 26 + Math.abs(z) / 26);
  return base * edge;
}

/** A cheap procedural grain used for vertex-colour dirt variation. */
export function dirtAo(seed = 1) {
  let s = seed * 9301 + 49297;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  return (x, y, z) => {
    const v = 0.86 + 0.14 * Math.sin(x * 1.7 + z * 2.3 + y * 0.9);
    return v * (0.94 + rnd() * 0.1) * heightAo(x, y, z);
  };
}

/** Bake a directional "sun" term into vertex colours for instant depth. */
export function bakedLight(lightDir) {
  const l = lightDir.clone().normalize();
  return (x, y, z) => 0.55 + 0.45 * Math.min(1, Math.max(0, y * 0.12));
}
