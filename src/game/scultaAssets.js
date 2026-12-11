import * as THREE from 'three';
import { loadSculta } from 'sculta-3d/edge';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mulberry32 } from '../core/math.js';

/**
 * Asset factory.
 *
 * Every prop in the compound is modelled by Sculta — a pure-Rust headless
 * modelling engine compiled to WebAssembly — from a short parametric pipe
 * script. Each family is generated in several variants, so one boot produces
 * well over a hundred distinct watertight meshes: crates, barrels, pallets,
 * lockers, bunks, pipes, valves, lamps, antennas, terminals, med kits and more.
 *
 * If the WASM kernel cannot load (an older device, a blocked fetch), the game
 * still runs — `props.js` falls back to plain blockouts.
 */

const C = (r, g, b) => `${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)}`;

function color(c) {
  return C(c[0], c[1], c[2]);
}

const CRATE_COLORS = [
  [0.30, 0.33, 0.22],
  [0.36, 0.30, 0.18],
  [0.26, 0.30, 0.28],
  [0.34, 0.24, 0.14],
  [0.22, 0.28, 0.26],
  [0.31, 0.31, 0.26]
];

const METAL_COLORS = [
  [0.32, 0.36, 0.38],
  [0.28, 0.31, 0.30],
  [0.36, 0.33, 0.26],
  [0.24, 0.27, 0.28]
];

function crate(i) {
  const w = 0.72 + i * 0.07;
  const d = 0.64 + i * 0.05;
  const h = 0.54 + i * 0.08;
  return `asset_${i} = box(${w.toFixed(2)}, ${d.toFixed(2)}, ${h.toFixed(2)}, z0=0)
  | bevel(vertical, 0.03, segs=2)
  | cut(box(${(w * 0.58).toFixed(2)}, ${(d * 1.6).toFixed(2)}, ${(h * 0.24).toFixed(2)}), at=(0, 0, ${(h * 0.68).toFixed(2)}))
  | cut(box(${(w * 1.6).toFixed(2)}, ${(d * 0.42).toFixed(2)}, ${(h * 0.16).toFixed(2)}), at=(0, 0, ${(h * 0.32).toFixed(2)}))
  | mat("crate", color=(${color(CRATE_COLORS[i % CRATE_COLORS.length])}), metallic=0.35, roughness=0.62)`;
}

function ammoCan(i) {
  const c = METAL_COLORS[i % METAL_COLORS.length];
  return `asset_${i} = box(${(0.5 + i * 0.04).toFixed(2)}, 0.34, 0.24, z0=0)
  | bevel(vertical, 0.02, segs=2)
  | add(box(${(0.46 + i * 0.04).toFixed(2)}, 0.3, 0.05, at=(0, 0, 0.26)))
  | cut(box(0.26, 0.05, 0.03, at=(0, 0.14, 0.29)))
  | mat("ammo", color=(${color(c)}), metallic=0.55, roughness=0.45)`;
}

function barrel(i) {
  const r = 0.29 + i * 0.012;
  const c = METAL_COLORS[(i + 1) % METAL_COLORS.length];
  return `asset_${i} = pipe(${r.toFixed(2)}, ${(r - 0.03).toFixed(2)}, 0.88, segs=16, z0=0)
  | add(torus(${(r + 0.008).toFixed(2)}, 0.022, segs=14, rings=6, at=(0, 0, 0.2)))
  | add(torus(${(r + 0.008).toFixed(2)}, 0.022, segs=14, rings=6, at=(0, 0, 0.68)))
  | add(cyl(${(r + 0.005).toFixed(2)}, 0.03, segs=16, at=(0, 0, 0.87)))
  | mat("barrel", color=(${color(c)}), metallic=0.5, roughness=0.5)`;
}

function drum(i) {
  return `asset_${i} = cyl(${(0.36 + i * 0.02).toFixed(2)}, 0.9, segs=16, z0=0)
  | add(torus(${(0.37 + i * 0.02).toFixed(2)}, 0.028, segs=16, rings=6, at=(0, 0, 0.24)))
  | add(torus(${(0.37 + i * 0.02).toFixed(2)}, 0.028, segs=16, rings=6, at=(0, 0, 0.66)))
  | cut(cyl(0.055, 1.4, segs=8, at=(0.18, 0.0, 0.45)))
  | mat("drum", color=(${color([0.34, 0.22, 0.14])}), metallic=0.4, roughness=0.7)`;
}

function sandbag(i) {
  const w = 1.2 + i * 0.1;
  return `asset_${i} = sphere(0.5, segs=10, rings=6)
  | scale(${w.toFixed(2)}, 0.82, 0.46)
  | move(0, 0, 0.23)
  | mat("bag", color=(${color([0.44, 0.4, 0.27])}), metallic=0.0, roughness=0.9)`;
}

function jerryCan(i) {
  return `asset_${i} = box(0.32, 0.18, 0.44, z0=0)
  | bevel(vertical, 0.018, segs=2)
  | add(box(0.26, 0.05, 0.04, at=(0, 0, 0.46)))
  | add(box(0.05, 0.04, 0.08, at=(0.09, 0, 0.41)))
  | cut(box(0.02, 0.2, 0.26, at=(0.0, 0, 0.2)))
  | mat("jerry", color=(${color([0.28 + i * 0.02, 0.3, 0.22])}), metallic=0.3, roughness=0.65)`;
}

function pallet(i) {
  return `asset_${i} = box(1.05, 0.9, 0.15, z0=0)
  | cut(box(0.82, 0.075, 0.3), at=[(0, y, ${0.075 + i * 0.004}) for y in (-0.3, -0.15, 0, 0.15, 0.3)])
  | mat("wood", color=(${color([0.38, 0.3, 0.19])}), metallic=0.0, roughness=0.8)`;
}

function locker(i) {
  return `asset_${i} = box(0.78, 0.44, ${1.75 + i * 0.06}, z0=0)
  | bevel(vertical, 0.018, segs=1)
  | cut(box(0.66, 0.6, 0.02, at=(0, 0, ${1.3 + i * 0.05})))
  | add(box(0.07, 0.05, 0.32, at=(0.24, 0.22, 1.1)))
  | add(box(0.8, 0.46, 0.04, at=(0, 0, ${1.75 + i * 0.06})))
  | mat("locker", color=(${color([0.27, 0.31, 0.28])}), metallic=0.45, roughness=0.55)`;
}

function desk(i) {
  return `asset_${i} = box(${1.2 + i * 0.1}, 0.66, 0.06, at=(0, 0, 0.74))
  | add(box(0.07, 0.07, 0.76, at=(-0.5, -0.26, 0.37)))
  | add(box(0.07, 0.07, 0.76, at=(0.5, -0.26, 0.37)))
  | add(box(0.07, 0.07, 0.76, at=(-0.5, 0.26, 0.37)))
  | add(box(0.07, 0.07, 0.76, at=(0.5, 0.26, 0.37)))
  | add(box(0.95, 0.5, 0.05, at=(0, 0, 0.4)))
  | mat("desk", color=(${color([0.3, 0.28, 0.24])}), metallic=0.3, roughness=0.6)`;
}

function chair(i) {
  return `asset_${i} = box(0.42, 0.42, 0.05, at=(0, 0, 0.44))
  | add(box(0.42, 0.05, 0.38, at=(0, -0.19, 0.62)))
  | add(box(0.045, 0.045, 0.44, at=(-0.17, -0.17, 0.22)))
  | add(box(0.045, 0.045, 0.44, at=(0.17, -0.17, 0.22)))
  | add(box(0.045, 0.045, 0.44, at=(-0.17, 0.17, 0.22)))
  | add(box(0.045, 0.045, 0.44, at=(0.17, 0.17, 0.22)))
  | mat("chair", color=(${color([0.24 + i * 0.02, 0.26, 0.24])}), metallic=0.4, roughness=0.5)`;
}

function bunk(i) {
  return `asset_${i} = box(1.7, 0.74, 0.1, at=(0, 0, 0.48))
  | add(box(1.6, 0.66, 0.12, at=(0, 0, 0.58)))
  | add(box(0.06, 0.06, 1.1, at=(-0.8, -0.33, 0.55)))
  | add(box(0.06, 0.06, 1.1, at=(0.8, -0.33, 0.55)))
  | add(box(0.06, 0.06, 1.1, at=(-0.8, 0.33, 0.55)))
  | add(box(0.06, 0.06, 1.1, at=(0.8, 0.33, 0.55)))
  | add(box(0.06, 0.74, 0.06, at=(0.86, 0, 1.1)))
  | mat("bunk", color=(${color([0.3, 0.33, 0.3])}), metallic=0.4, roughness=0.6)`;
}

function pipeSegment(i) {
  const r = 0.1 + i * 0.015;
  const len = 1.4 + i * 0.3;
  return `asset_${i} = pipe(${r.toFixed(2)}, ${(r - 0.025).toFixed(2)}, ${len.toFixed(2)}, segs=12)
  | add(cyl(${(r + 0.02).toFixed(2)}, 0.06, segs=12, at=(0, 0, 0.03)))
  | add(cyl(${(r + 0.02).toFixed(2)}, 0.06, segs=12, at=(0, 0, ${(len - 0.03).toFixed(2)})))
  | rot(0, 90, 0)
  | mat("pipe", color=(${color([0.33, 0.36, 0.34])}), metallic=0.65, roughness=0.4)`;
}

function valve(i) {
  return `asset_${i} = torus(${0.16 + i * 0.015}, 0.026, segs=16, rings=6, at=(0, 0, 0.06))
  | add(cyl(0.05, 0.14, segs=8, at=(0, 0, 0.03)))
  | add(box(${0.32 + i * 0.03}, 0.028, 0.028, at=(0, 0, 0.06)))
  | add(box(0.028, ${0.32 + i * 0.03}, 0.028, at=(0, 0, 0.06)))
  | mat("valve", color=(${color([0.45, 0.25, 0.16])}), metallic=0.5, roughness=0.5)`;
}

function vent(i) {
  return `asset_${i} = box(${0.62 + i * 0.05}, 0.46, 0.07, z0=0)
  | cut(box(0.05, 0.34, 0.24), at=[(x, 0, 0.035) for x in (-0.22, -0.11, 0.0, 0.11, 0.22)])
  | mat("vent", color=(${color([0.32, 0.34, 0.35])}), metallic=0.6, roughness=0.45)`;
}

function lamp(i) {
  return `asset_${i} = box(0.4, 0.28, 0.13, z0=0)
  | add(cone(0.4, 0.24, 0.2) | align_z0(0.13))
  | add(box(0.28, 0.2, 0.03, at=(0, 0, 0.24)))
  | mat("lamp", color=(${color(METAL_COLORS[i % METAL_COLORS.length])}), metallic=0.6, roughness=0.4)
asset_${i}_glow = box(0.3, 0.22, 0.02, at=(0, 0, 0.05))
  | mat("lens", color=(1.0, 0.85, 0.62), emissive=(1.0, 0.78, 0.45), emissive_strength=2.4)`;
}

function antenna(i) {
  const h = 1.8 + i * 0.35;
  return `asset_${i} = box(0.3, 0.3, 0.06, z0=0)
  | add(cyl(0.028, ${h.toFixed(2)}, segs=6, at=(0, 0, ${(h / 2).toFixed(2)})))
  | add(arc_tube(center=(0, 0, ${(h * 0.62).toFixed(2)}), rx=0.16, rz=0.16, start=0, end=180, r=0.014))
  | add(box(0.035, 0.035, 0.3, at=(0, 0, ${(h - 0.1).toFixed(2)})))
  | mat("antenna", color=(${color([0.4, 0.42, 0.4])}), metallic=0.7, roughness=0.35)`;
}

function dish(i) {
  return `asset_${i} = cyl(0.45, 0.08, segs=16, at=(0, 0, 0.04))
  | add(cone(0.46, 0.1, 0.16) | align_z0(0.08))
  | add(cyl(0.035, 0.22, segs=8, at=(0, 0, 0.24)))
  | add(box(0.04, 0.04, ${0.3 + i * 0.06}, at=(0, -0.2, 0.06)))
  | mat("dish", color=(${color([0.44, 0.46, 0.44])}), metallic=0.55, roughness=0.45)`;
}

function terminal(i) {
  return `asset_${i} = box(0.46, 0.32, 0.3, z0=0)
  | bevel(vertical, 0.015, segs=1)
  | add(box(0.46, 0.06, 0.34, at=(0, -0.09, 0.36)))
  | add(box(0.1, 0.2, 0.06, at=(0, 0.1, 0.6)))
  | mat("term", color=(${color([0.2, 0.23, 0.24])}), metallic=0.4, roughness=0.55)
asset_${i}_glow = box(0.4, 0.02, 0.28, at=(0, -0.115, 0.38))
  | rot(-12, 0, 0)
  | mat("screen", color=(0.1, 0.85, 0.8), emissive=(0.08, 0.9, 0.82), emissive_strength=2.2)`;
}

function toolbox(i) {
  return `asset_${i} = box(${0.44 + i * 0.04}, 0.22, 0.2, z0=0)
  | bevel(vertical, 0.015, segs=1)
  | add(arc_tube(center=(0, 0, 0.2), rx=0.12, rz=0.07, start=0, end=180, r=0.012))
  | mat("tool", color=(${color([0.42, 0.28, 0.14])}), metallic=0.5, roughness=0.5)`;
}

function medkit(i) {
  return `asset_${i} = box(0.4, 0.26, 0.16, z0=0)
  | bevel(vertical, 0.015, segs=1)
  | add(arc_tube(center=(0, 0, 0.16), rx=0.11, rz=0.06, start=0, end=180, r=0.012))
  | mat("med", color=(${color([0.62, 0.62, 0.58])}), metallic=0.2, roughness=0.6)
asset_${i}_glow = box(0.16, 0.02, 0.05, at=(0, -0.132, 0.08))
  | add(box(0.05, 0.02, 0.16, at=(0, -0.132, 0.08)))
  | mat("cross", color=(0.9, 0.15, 0.12), emissive=(0.9, 0.12, 0.1), emissive_strength=1.6)`;
}

function tire(i) {
  return `asset_${i} = torus(${0.26 + i * 0.02}, ${0.09 + i * 0.008}, segs=16, rings=8, at=(0, 0, ${0.1 + i * 0.008}))
  | mat("rubber", color=(${color([0.1, 0.1, 0.11])}), metallic=0.0, roughness=0.95)`;
}

function magazine(i) {
  return `asset_${i} = extrude2d([(0, 0), (0.07, 0), (0.085, 0.03), (0.08, ${0.2 + i * 0.02}), (0, ${0.22 + i * 0.02})], 0, 0.05)
  | rot(90, 0, 0)
  | move(0, 0.025, 0)
  | mat("mag", color=(${color([0.18, 0.19, 0.2])}), metallic=0.5, roughness=0.45)`;
}

function grenade(i) {
  return `asset_${i} = sphere(0.07, segs=12, rings=8)
  | scale(1, 1, 1.25)
  | add(cyl(0.03, 0.05, segs=8, at=(0, 0, 0.08)))
  | add(box(0.012, 0.02, 0.09, at=(0.05, 0, 0.1)))
  | move(0, 0, 0.09)
  | mat("grenade", color=(${color([0.24, 0.27, 0.22])}), metallic=0.35, roughness=0.6)`;
}

function canteen(i) {
  return `asset_${i} = cyl(0.1, 0.24, segs=14, at=(0, 0, 0.12))
  | add(cyl(0.035, 0.05, segs=8, at=(0, 0, 0.26)))
  | add(torus(0.06, 0.012, segs=12, rings=5, at=(0, 0, 0.28)))
  | mat("canteen", color=(${color([0.26, 0.3, 0.26])}), metallic=0.3, roughness=0.6)`;
}

function gasCylinder(i) {
  const h = 0.9 + i * 0.14;
  return `asset_${i} = cyl(0.15, ${h.toFixed(2)}, segs=14, z0=0)
  | add(cone(0.15, 0.06, 0.1) | align_z0(${h.toFixed(2)}))
  | add(cyl(0.03, 0.1, segs=8, at=(0, 0, ${(h + 0.06).toFixed(2)})))
  | add(torus(0.155, 0.014, segs=14, rings=5, at=(0, 0, ${(h * 0.8).toFixed(2)})))
  | mat("gas", color=(${color([0.36, 0.2, 0.16])}), metallic=0.5, roughness=0.5)`;
}

function sign(i) {
  return `asset_${i} = cyl(0.035, ${1.5 + i * 0.2}, segs=8, at=(0, 0, ${(0.75 + i * 0.1).toFixed(2)}))
  | add(box(0.5, 0.03, 0.34, at=(0, 0, ${(1.5 + i * 0.2).toFixed(2)})))
  | mat("sign", color=(${color([0.3, 0.32, 0.31])}), metallic=0.5, roughness=0.5)`;
}

function bollard(i) {
  return `asset_${i} = cyl(${0.11 + i * 0.01}, ${0.8 + i * 0.05}, segs=12, z0=0)
  | add(torus(${0.115 + i * 0.01}, 0.02, segs=12, rings=5, at=(0, 0, ${0.76 + i * 0.05})))
  | mat("bollard", color=(${color([0.36, 0.37, 0.34])}), metallic=0.4, roughness=0.55)`;
}

function shellCasing(i) {
  return `asset_${i} = pipe(0.011, 0.008, ${0.05 + i * 0.006}, segs=8)
  | add(cone(0.011, 0.004, 0.016) | align_z0(${0.05 + i * 0.006}))
  | mat("brass", color=(${color([0.62, 0.48, 0.22])}), metallic=0.85, roughness=0.28)`;
}

function ammoBelt(i) {
  return `asset_${i} = [box(0.035, 0.05, 0.08, at=(i2 * 0.04, 0, 0.04)) for i2 in range(${8 + i})]
  | mat("belt", color=(${color([0.55, 0.42, 0.2])}), metallic=0.8, roughness=0.3)`;
}

/**
 * Family table: each entry returns one or two Sculta parts. A family generates
 * `variants` distinct models, so the bundled library is dense with variety.
 */
const FAMILIES = [
  { key: 'crate', gen: crate, variants: 6, solid: true },
  { key: 'ammo_can', gen: ammoCan, variants: 4, solid: true },
  { key: 'barrel', gen: barrel, variants: 4, solid: true },
  { key: 'drum', gen: drum, variants: 4, solid: true },
  { key: 'sandbag', gen: sandbag, variants: 3, solid: true },
  { key: 'jerry_can', gen: jerryCan, variants: 3, solid: true },
  { key: 'pallet', gen: pallet, variants: 3, solid: false },
  { key: 'locker', gen: locker, variants: 3, solid: true },
  { key: 'desk', gen: desk, variants: 3, solid: true },
  { key: 'chair', gen: chair, variants: 3, solid: true },
  { key: 'bunk', gen: bunk, variants: 3, solid: true },
  { key: 'pipe', gen: pipeSegment, variants: 4, solid: false },
  { key: 'valve', gen: valve, variants: 3, solid: false },
  { key: 'vent', gen: vent, variants: 3, solid: false },
  { key: 'lamp', gen: lamp, variants: 4, solid: false },
  { key: 'antenna', gen: antenna, variants: 3, solid: false },
  { key: 'dish', gen: dish, variants: 2, solid: false },
  { key: 'terminal', gen: terminal, variants: 3, solid: true },
  { key: 'toolbox', gen: toolbox, variants: 3, solid: false },
  { key: 'medkit', gen: medkit, variants: 3, solid: false },
  { key: 'tire', gen: tire, variants: 3, solid: false },
  { key: 'mag', gen: magazine, variants: 3, solid: false },
  { key: 'grenade', gen: grenade, variants: 3, solid: false },
  { key: 'canteen', gen: canteen, variants: 3, solid: false },
  { key: 'gas_cyl', gen: gasCylinder, variants: 3, solid: true },
  { key: 'sign', gen: sign, variants: 3, solid: true },
  { key: 'bollard', gen: bollard, variants: 3, solid: true },
  { key: 'shell', gen: shellCasing, variants: 3, solid: false },
  { key: 'belt', gen: ammoBelt, variants: 2, solid: false }
];

export function assetPlan() {
  const plan = [];
  let index = 0;
  for (const fam of FAMILIES) {
    for (let v = 0; v < fam.variants; v++) {
      plan.push({
        index,
        part: `asset_${index}`,
        key: `${fam.key}_${v}`,
        family: fam.key,
        variant: v,
        solid: fam.solid,
        script: fam.gen(index)
      });
      index++;
    }
  }
  return plan;
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Turn the exported binary glTF into flat parts we can merge into our own
 * batches. Sculta writes one named node per part; parts ending in `_glow` are
 * merged into the emissive bucket instead of the main one.
 */
function parseGLB(bytes, loader) {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', (gltf) => {
      const parts = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry) return;
        const geo = obj.geometry.clone();
        geo.applyMatrix4(obj.matrixWorld);
        geo.computeBoundingBox();
        const bb = geo.boundingBox;
        if (!bb) return;
        const size = new THREE.Vector3(
          bb.max.x - bb.min.x,
          bb.max.y - bb.min.y,
          bb.max.z - bb.min.z
        );
        if (size.x < 1e-4 || size.y < 1e-4 || size.z < 1e-4) return;
        const material = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const col = material && material.color ? material.color.clone() : new THREE.Color(0.5, 0.5, 0.5);
        const em = material && material.emissive ? material.emissive : null;
        const emMax = em ? Math.max(em.r, em.g, em.b) : 0;
        const glowCol =
          emMax > 0.02
            ? em.clone().multiplyScalar(Math.min(3, Math.max(1, material.emissiveIntensity || 1)))
            : null;
        parts.push({
          name: obj.name || (obj.parent && obj.parent.name) || '',
          geo,
          size,
          col,
          glowCol
        });
      });
      resolve(parts);
    }, reject);
  });
}

export class AssetLibrary {
  constructor() {
    this.map = new Map();
    this.count = 0;
    this.failed = false;
  }

  get(key) {
    return this.map.get(key) || null;
  }

  names() {
    return Array.from(this.map.keys());
  }

  /** Merge parsed parts into library entries; returns how many landed. */
  consume(parts, plan) {
    const byPart = new Map(plan.map((p) => [p.part, p]));
    const offsets = new Map();
    let added = 0;

    // base parts: normalise so the model stands on the ground, centred on x/z
    for (const part of parts) {
      if (part.name.endsWith('_glow')) continue;
      const spec = byPart.get(part.name);
      if (!spec || this.map.has(spec.key)) continue;
      const bb = part.geo.boundingBox;
      if (!bb) continue;
      const offset = new THREE.Vector3(
        -(bb.min.x + bb.max.x) / 2,
        -bb.min.y,
        -(bb.min.z + bb.max.z) / 2
      );
      part.geo.translate(offset.x, offset.y, offset.z);
      part.geo.computeBoundingBox();
      const b2 = part.geo.boundingBox;
      const size = new THREE.Vector3(
        b2.max.x - b2.min.x,
        b2.max.y - b2.min.y,
        b2.max.z - b2.min.z
      );
      if (size.x < 1e-4 || size.y < 1e-4 || size.z < 1e-4) continue;
      this.map.set(spec.key, {
        key: spec.key,
        family: spec.family,
        geometry: part.geo,
        size,
        color: part.col,
        glow: null,
        solid: spec.solid
      });
      offsets.set(spec.key, offset);
      added++;
    }

    // glowing sub-parts ride along with their base part's offset
    for (const part of parts) {
      if (!part.name.endsWith('_glow')) continue;
      const spec = byPart.get(part.name.slice(0, -5));
      if (!spec) continue;
      const entry = this.map.get(spec.key);
      const offset = offsets.get(spec.key);
      if (!entry || !offset) continue;
      part.geo.translate(offset.x, offset.y, offset.z);
      entry.glow = { geometry: part.geo, color: part.glowCol || part.col };
    }

    this.count = this.map.size;
    return added;
  }
}

export async function generateAssetLibrary({ onProgress, deadlineMs = 26000 } = {}) {
  const library = new AssetLibrary();
  const plan = assetPlan();
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const outOfTime = () =>
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started > deadlineMs;

  let engine;
  try {
    // Load the kernel that ships with the `sculta-3d` package itself, so the
    // WASM binary and the JS glue are always the same version.
    engine = await loadSculta();
  } catch (err) {
    console.warn('[assets] Sculta WASM unavailable, using blockout props', err);
    library.failed = true;
    return library;
  }

  const loader = new GLTFLoader();
  let done = 0;
  const total = plan.length;

  const report = (label) => {
    onProgress && onProgress(done / total, label);
  };

  const runBatch = async (batch) => {
    let session;
    try {
      session = engine.createSession();
      const code = batch.map((p) => p.script).join('\n\n');
      session.eval(code, { strict: true });
      const glb = session.exportSceneBytes('glb');
      if (!glb || glb.length < 32) throw new Error('empty glb');
      const parts = await parseGLB(glb, loader);
      if (parts.length < batch.length) throw new Error('missing parts');
      library.consume(parts, batch);
      return true;
    } catch (err) {
      return false;
    } finally {
      if (session) {
        try {
          session.free();
        } catch (err) {
          /* ignore */
        }
      }
    }
  };

  const runSingle = async (spec) => {
    let session;
    try {
      session = engine.createSession();
      session.eval(spec.script, { strict: false });
      const glb = session.exportSceneBytes('glb');
      const parts = await parseGLB(glb, loader);
      library.consume(parts, [spec]);
      return true;
    } catch (err) {
      return false;
    } finally {
      if (session) {
        try {
          session.free();
        } catch (err) {
          /* ignore */
        }
      }
    }
  };

  const batches = chunk(plan, 7);
  for (const batch of batches) {
    if (outOfTime()) break;
    report(`MODELLING ${batch[0].key.toUpperCase()}`);
    const ok = await runBatch(batch);
    if (!ok) {
      for (const spec of batch) {
        if (outOfTime()) break;
        await runSingle(spec);
      }
    }
    done += batch.length;
    report(`MODELLED ${library.count} PARTS`);
    // Let the loading bar paint between batches.
    await new Promise((r) => setTimeout(r, 0));
  }

  // Second pass: repair anything a batch may have dropped, while there is time.
  for (const spec of plan) {
    if (outOfTime()) break;
    if (!library.get(spec.key)) await runSingle(spec);
  }

  library.count = library.map.size;
  if (library.count === 0) library.failed = true;
  return library;
}
