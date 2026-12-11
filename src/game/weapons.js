import * as THREE from 'three';
import { GeoBatch } from './geo.js';
import { clamp, damp, lerp, rand } from '../core/math.js';

/**
 * Weapon stats. Two weapons with their own rhythm: a 640rpm rifle and a heavy
 * semi-auto pistol. Damage numbers are tuned so a rifle body shot is 4 hits and a
 * headshot is 2, while the pistol rewards aim.
 */
export const WEAPONS = [
  {
    id: 'vk7',
    name: 'VK-7',
    kind: 'rifle',
    automatic: true,
    rpm: 640,
    damage: 26,
    headMult: 2.6,
    magSize: 30,
    reserveStart: 180,
    reserveMax: 300,
    reloadTime: 2.05,
    spread: 1.05,
    adsSpread: 0.24,
    moveSpread: 1.6,
    recoilPitch: 0.7,
    recoilYaw: 0.34,
    adsFov: 50,
    bullets: 1,
    tracer: 0xbfe6ff,
    muzzle: 1.0,
    hip: { x: 0.108, y: -0.128, z: -0.3, ry: 0.05 },
    ads: { x: 0.0, y: -0.0775, z: -0.24, ry: 0.0 },
    muzzleLocal: new THREE.Vector3(0.0, 0.012, -0.62)
  },
  {
    id: 'p9',
    name: 'P9-MK2',
    kind: 'pistol',
    automatic: false,
    rpm: 300,
    damage: 36,
    headMult: 2.4,
    magSize: 15,
    reserveStart: 105,
    reserveMax: 180,
    reloadTime: 1.6,
    spread: 1.35,
    adsSpread: 0.3,
    moveSpread: 1.4,
    recoilPitch: 1.15,
    recoilYaw: 0.55,
    adsFov: 55,
    bullets: 1,
    tracer: 0xffe0b0,
    muzzle: 0.8,
    hip: { x: 0.1, y: -0.135, z: -0.26, ry: 0.08 },
    ads: { x: 0.0, y: -0.062, z: -0.2, ry: 0.0 },
    muzzleLocal: new THREE.Vector3(0.0, 0.02, -0.3)
  }
];

const M = {
  steel: 0x40484f,
  steelDark: 0x2a3036,
  polymer: 0x22262a,
  polymerTan: 0x4a4536,
  glove: 0x2b2724,
  glovePlate: 0x3a3632,
  cloth: 0x4c523c,
  clothDark: 0x3a4030,
  brass: 0x9a7a3a,
  accent: 0xff7a1a,
  lens: 0x2a1a10
};

function armAo(x, y, z) {
  // fake contact shade toward the wrist and under the gun
  return 0.72 + 0.28 * clamp((y + 0.2) / 0.4, 0, 1) * (0.85 + 0.15 * Math.sin(z * 40));
}

function addBox(batch, x, y, z, sx, sy, sz, color, rot = null) {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  if (rot) q.setFromEuler(new THREE.Euler(rot[0] || 0, rot[1] || 0, rot[2] || 0, 'YXZ'));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  batch.addGeometry(geo, m, color, { ao: armAo, jitter: 0.08 });
  geo.dispose();
}

function addCyl(batch, x, y, z, r, len, color, along = 'z', segs = 12) {
  const geo = new THREE.CylinderGeometry(r, r, len, segs, 1, false);
  const m = new THREE.Matrix4();
  const e = new THREE.Euler(along === 'z' ? Math.PI / 2 : 0, 0, along === 'x' ? Math.PI / 2 : 0, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(e);
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  batch.addGeometry(geo, m, color, { ao: armAo, jitter: 0.08 });
  geo.dispose();
}

function makeFinish(color, metalness, roughness) {
  return new THREE.MeshStandardMaterial({
    color,
    vertexColors: true,
    metalness,
    roughness,
    flatShading: false
  });
}

/** A gloved hand wrapped around a grip or handguard. */
function buildRightHand(parts) {
  const { glove, cloth } = parts;
  const gx = 0.004;
  const gy = -0.1;
  const gz = 0.115;

  // palm + heel of the hand
  addBox(glove, gx + 0.012, gy, gz, 0.052, 0.085, 0.062, M.glove, [0, 0, -0.16]);
  addBox(glove, gx + 0.02, gy - 0.03, gz + 0.012, 0.05, 0.05, 0.05, M.glove);

  // four fingers curling around the front of the grip
  for (let i = 0; i < 4; i++) {
    const y = gy + 0.03 - i * 0.021;
    addBox(glove, gx - 0.016, y, gz - 0.028, 0.048, 0.018, 0.024, M.glove, [0, 0, 0.1]);
    addBox(glove, gx - 0.03, y, gz - 0.012, 0.026, 0.017, 0.026, M.glove, [0, 0.35, 0.2]);
    addBox(glove, gx - 0.036, y - 0.002, gz + 0.008, 0.02, 0.016, 0.024, M.glovePlate, [0, 0.5, 0.1]);
  }

  // thumb over the top of the grip
  addBox(glove, gx + 0.03, gy + 0.045, gz - 0.02, 0.024, 0.02, 0.05, M.glove, [0.2, 0, 0.45]);
  addBox(glove, gx + 0.036, gy + 0.055, gz - 0.045, 0.022, 0.019, 0.036, M.glove, [0.35, 0, 0.5]);

  // knuckle plates catch the light
  for (let i = 0; i < 4; i++) {
    const y = gy + 0.028 - i * 0.021;
    addBox(glove, gx - 0.044, y, gz - 0.005, 0.006, 0.014, 0.02, M.glovePlate);
  }

  // wrist + cuff + sleeve running back out of frame
  addBox(glove, gx + 0.018, gy - 0.02, gz + 0.055, 0.056, 0.06, 0.05, M.glove);
  addBox(cloth, gx + 0.02, gy - 0.035, gz + 0.11, 0.07, 0.075, 0.07, M.clothDark);
  addBox(cloth, gx + 0.024, gy - 0.06, gz + 0.19, 0.082, 0.09, 0.1, M.cloth, [0.06, 0, 0]);
  addBox(cloth, gx + 0.03, gy - 0.1, gz + 0.31, 0.1, 0.11, 0.13, M.cloth, [0.1, 0, 0]);
  addBox(cloth, gx + 0.038, gy - 0.15, gz + 0.46, 0.13, 0.14, 0.16, M.clothDark, [0.14, 0, 0]);
}

function buildLeftHand(parts) {
  const { glove, cloth } = parts;
  const gx = 0.0;
  const gy = -0.035;
  const gz = -0.3;

  // palm under the handguard
  addBox(glove, gx - 0.004, gy, gz, 0.056, 0.05, 0.085, M.glove, [0, 0, 0.05]);
  // fingers curling up the left side of the handguard
  for (let i = 0; i < 4; i++) {
    const z = gz - 0.03 + i * 0.021;
    addBox(glove, gx - 0.03, gy + 0.012, z, 0.022, 0.042, 0.018, M.glove, [0, 0, -0.2]);
    addBox(glove, gx - 0.038, gy + 0.04, z, 0.02, 0.03, 0.017, M.glove, [0.3, 0, -0.35]);
    addBox(glove, gx - 0.044, gy + 0.058, z, 0.017, 0.022, 0.016, M.glovePlate, [0.6, 0, -0.4]);
  }
  // thumb hooked over the top
  addBox(glove, gx + 0.02, gy + 0.05, gz - 0.03, 0.02, 0.02, 0.05, M.glove, [0, 0, -0.5]);
  addBox(glove, gx + 0.03, gy + 0.062, gz - 0.055, 0.019, 0.018, 0.036, M.glove, [0, 0, -0.3]);
  // knuckles
  for (let i = 0; i < 4; i++) {
    const z = gz - 0.028 + i * 0.021;
    addBox(glove, gx - 0.05, gy + 0.06, z, 0.005, 0.016, 0.018, M.glovePlate);
  }

  // wrist and forearm angling back to the left edge of the screen
  addBox(glove, gx - 0.03, gy - 0.005, gz + 0.06, 0.058, 0.05, 0.05, M.glove);
  // watch on the wrist
  addBox(glove, gx - 0.036, gy + 0.005, gz + 0.085, 0.05, 0.02, 0.036, M.steelDark);
  addBox(glove, gx - 0.036, gy + 0.017, gz + 0.085, 0.032, 0.006, 0.024, M.accent);

  addBox(cloth, gx - 0.06, gy - 0.04, gz + 0.13, 0.075, 0.08, 0.075, M.clothDark, [0, 0.3, 0.12]);
  addBox(cloth, gx - 0.1, gy - 0.09, gz + 0.2, 0.09, 0.1, 0.1, M.cloth, [0, 0.4, 0.2]);
  addBox(cloth, gx - 0.15, gy - 0.15, gz + 0.28, 0.11, 0.13, 0.13, M.cloth, [0, 0.5, 0.28]);
  addBox(cloth, gx - 0.21, gy - 0.22, gz + 0.36, 0.14, 0.16, 0.16, M.clothDark, [0, 0.6, 0.34]);
}

function buildRifle(parts) {
  const { metal, polymer, accent, glass } = parts;

  // receiver
  addBox(metal, 0, 0.008, -0.02, 0.058, 0.082, 0.3, M.steel);
  addBox(polymer, 0, -0.038, 0.0, 0.05, 0.03, 0.26, M.polymer);
  // upper rail
  addBox(metal, 0, 0.055, -0.05, 0.044, 0.018, 0.3, M.steelDark);
  for (let i = 0; i < 13; i++) {
    addBox(metal, 0, 0.068, 0.07 - i * 0.022, 0.04, 0.008, 0.012, M.steelDark);
  }
  // ejection port + forward assist
  addBox(metal, 0.03, 0.03, -0.02, 0.006, 0.016, 0.05, M.steelDark);
  addCyl(metal, 0.031, 0.045, 0.03, 0.008, 0.02, M.steel, 'x', 8);

  // handguard with vents
  addBox(polymer, 0, 0.004, -0.31, 0.052, 0.062, 0.21, M.polymerTan);
  for (let i = 0; i < 4; i++) {
    const z = -0.24 - i * 0.045;
    addBox(metal, 0.027, 0.008, z, 0.004, 0.03, 0.03, M.steelDark);
    addBox(metal, -0.027, 0.008, z, 0.004, 0.03, 0.03, M.steelDark);
  }
  addBox(metal, 0, -0.03, -0.31, 0.03, 0.012, 0.17, M.steelDark);

  // barrel, gas block, muzzle device
  addCyl(metal, 0, 0.012, -0.46, 0.011, 0.2, M.steel, 'z', 10);
  addBox(metal, 0, 0.04, -0.42, 0.03, 0.026, 0.03, M.steelDark);
  addCyl(metal, 0, 0.012, -0.57, 0.017, 0.055, M.steelDark, 'z', 10);
  for (let i = 0; i < 3; i++) {
    addBox(metal, 0, 0.026, -0.56 - i * 0.014, 0.028, 0.006, 0.006, M.steel);
  }

  // sights
  addBox(metal, 0, 0.06, -0.44, 0.014, 0.05, 0.014, M.steelDark);
  addBox(metal, 0, 0.086, -0.44, 0.026, 0.008, 0.014, M.steelDark);
  addBox(metal, 0, 0.062, 0.035, 0.03, 0.03, 0.014, M.steelDark);

  // red dot optic
  addBox(metal, 0, 0.08, -0.13, 0.038, 0.04, 0.1, M.steelDark);
  addBox(metal, 0.026, 0.085, -0.12, 0.012, 0.014, 0.04, M.steelDark);
  addCyl(metal, 0, 0.1, -0.155, 0.019, 0.055, M.steel, 'z', 12);
  addCyl(glass, 0, 0.1, -0.181, 0.017, 0.004, M.lens, 'z', 12);
  addCyl(accent, 0, 0.1, -0.183, 0.0026, 0.002, M.accent, 'z', 8);
  addBox(metal, 0, 0.128, -0.13, 0.03, 0.008, 0.06, M.steelDark);

  // pistol grip and trigger guard
  addBox(polymer, 0, -0.085, 0.11, 0.036, 0.11, 0.055, M.polymer, [0.36, 0, 0]);
  addBox(polymer, 0, -0.14, 0.135, 0.038, 0.03, 0.045, M.polymer, [0.36, 0, 0]);
  addBox(metal, 0, -0.06, 0.05, 0.012, 0.012, 0.06, M.steelDark);
  addBox(metal, 0, -0.085, 0.05, 0.008, 0.03, 0.008, M.steelDark);
  addBox(metal, 0, -0.062, 0.09, 0.006, 0.03, 0.006, M.steelDark);
  // charging handle
  addBox(metal, 0.03, 0.05, 0.06, 0.02, 0.01, 0.03, M.steelDark);

  // mag well + magazine (the magazine itself is a separate mesh)
  addBox(polymer, 0, -0.06, -0.02, 0.046, 0.05, 0.08, M.polymer);

  // stock
  addBox(polymer, 0, 0.0, 0.2, 0.044, 0.06, 0.14, M.polymerTan);
  addBox(polymer, 0, -0.005, 0.28, 0.05, 0.09, 0.03, M.polymer);
  addBox(metal, 0, 0.042, 0.19, 0.02, 0.012, 0.16, M.steelDark);

  // laser module + lens
  addBox(metal, -0.03, 0.02, -0.33, 0.026, 0.026, 0.07, M.steelDark);
  addBox(accent, -0.03, 0.02, -0.368, 0.012, 0.012, 0.004, M.accent);
  // fore grip
  addBox(polymer, 0, -0.05, -0.34, 0.026, 0.05, 0.04, M.polymer, [0.3, 0, 0]);

  // sling loops
  addBox(metal, 0.028, 0.02, 0.24, 0.008, 0.02, 0.012, M.steelDark);
  addBox(metal, -0.028, 0.01, -0.4, 0.008, 0.02, 0.012, M.steelDark);
}

function buildPistol(parts) {
  const { metal, polymer, accent, glass } = parts;

  // frame
  addBox(polymer, 0, -0.02, 0.02, 0.032, 0.05, 0.13, M.polymer);
  addBox(polymer, 0, -0.05, 0.09, 0.032, 0.12, 0.05, M.polymer, [0.3, 0, 0]);
  // grip panels
  addBox(polymer, 0.017, -0.05, 0.09, 0.006, 0.1, 0.045, M.polymerTan, [0.3, 0, 0]);
  addBox(polymer, -0.017, -0.05, 0.09, 0.006, 0.1, 0.045, M.polymerTan, [0.3, 0, 0]);

  // trigger guard + trigger
  addBox(metal, 0, -0.06, 0.05, 0.01, 0.01, 0.05, M.steelDark);
  addBox(metal, 0, -0.078, 0.04, 0.008, 0.03, 0.008, M.steelDark);
  addBox(metal, 0, -0.045, 0.045, 0.008, 0.02, 0.008, M.steel);

  // rail under the barrel + light
  addBox(metal, 0, -0.045, -0.04, 0.022, 0.014, 0.06, M.steelDark);
  addBox(metal, 0, -0.058, -0.05, 0.022, 0.016, 0.04, M.steelDark);
  addBox(accent, 0, -0.058, -0.072, 0.012, 0.012, 0.004, M.accent);

  // sights
  addBox(metal, 0, 0.022, -0.09, 0.008, 0.014, 0.008, M.steelDark);
  addBox(metal, 0, 0.026, 0.04, 0.024, 0.012, 0.008, M.steelDark);

  // muzzle
  addCyl(metal, 0, 0.005, -0.115, 0.011, 0.03, M.steel, 'z', 10);
  addCyl(glass, 0, 0.005, -0.13, 0.009, 0.004, M.lens, 'z', 10);
}

function buildSlide() {
  const metal = new GeoBatch();
  addBox(metal, 0, 0.012, -0.015, 0.034, 0.046, 0.19, M.steelDark);
  addBox(metal, 0, 0.038, -0.015, 0.022, 0.008, 0.17, M.steel);
  for (let i = 0; i < 6; i++) {
    addBox(metal, 0, 0.02, 0.06 + i * 0.012, 0.036, 0.03, 0.006, M.steel);
  }
  addBox(metal, 0, 0.012, -0.11, 0.026, 0.03, 0.02, M.steel);
  return metal.build('slide');
}

function buildMagazine(kind) {
  const b = new GeoBatch();
  if (kind === 'rifle') {
    addBox(b, 0, -0.045, -0.01, 0.03, 0.1, 0.062, M.steelDark, [0.24, 0, 0]);
    addBox(b, 0, -0.1, 0.006, 0.028, 0.03, 0.055, M.steelDark, [0.4, 0, 0]);
    addBox(b, 0, -0.04, 0.028, 0.032, 0.02, 0.02, M.steel);
  } else {
    addBox(b, 0, -0.045, 0.02, 0.022, 0.07, 0.036, M.steelDark, [0.18, 0, 0]);
    addBox(b, 0, -0.06, 0.028, 0.026, 0.012, 0.04, M.steel);
  }
  return b.build('magazine');
}

/** Support hand cupping the pistol grip, two thumbs forward. */
function buildPistolSupportHand(parts) {
  const { glove, cloth } = parts;
  const gx = -0.03;
  const gy = -0.06;
  const gz = 0.075;
  addBox(glove, gx, gy, gz, 0.05, 0.075, 0.06, M.glove, [0, 0, 0.36]);
  for (let i = 0; i < 4; i++) {
    const y = gy + 0.028 - i * 0.02;
    addBox(glove, gx + 0.024, y, gz - 0.026, 0.03, 0.017, 0.05, M.glove, [0, 0, 0.2]);
    addBox(glove, gx + 0.04, y, gz - 0.008, 0.018, 0.016, 0.024, M.glovePlate, [0, 0.4, 0.1]);
  }
  addBox(glove, gx + 0.006, gy + 0.05, gz - 0.03, 0.02, 0.02, 0.05, M.glove, [0.3, 0, 0.5]);
  addBox(glove, gx - 0.018, gy - 0.02, gz + 0.05, 0.05, 0.055, 0.05, M.glove);
  addBox(cloth, gx - 0.03, gy - 0.05, gz + 0.11, 0.07, 0.075, 0.07, M.clothDark, [0, 0.2, -0.15]);
  addBox(cloth, gx - 0.09, gy - 0.09, gz + 0.19, 0.09, 0.1, 0.1, M.cloth, [0, 0.3, -0.25]);
  addBox(cloth, gx - 0.15, gy - 0.14, gz + 0.27, 0.12, 0.13, 0.13, M.clothDark, [0, 0.4, -0.3]);
}

function buildParts(kind) {
  const parts = {
    metal: new GeoBatch(),
    polymer: new GeoBatch(),
    glove: new GeoBatch(),
    cloth: new GeoBatch(),
    accent: new GeoBatch(),
    glass: new GeoBatch()
  };

  if (kind === 'rifle') {
    buildRifle(parts);
    buildRightHand(parts);
    buildLeftHand(parts);
  } else {
    buildPistol(parts);
    buildRightHand(parts);
    buildPistolSupportHand(parts);
  }
  return parts;
}

export class ViewModel {
  constructor(viewScene) {
    this.scene = viewScene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.hemi = new THREE.HemisphereLight(0x8fa6b8, 0x1a1d20, 1.35);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight(0xd8e8ff, 2.1);
    this.key.position.set(-0.6, 1.1, 0.9);
    this.scene.add(this.key);
    this.rim = new THREE.DirectionalLight(0xff8f40, 1.4);
    this.rim.position.set(1.2, 0.3, -0.9);
    this.scene.add(this.rim);

    this.flashLight = new THREE.PointLight(0xffa040, 0, 4, 2);
    this.flashLight.position.set(0.05, -0.05, -0.5);
    this.scene.add(this.flashLight);

    this.flash = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.18),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xffb060),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.flash.position.set(0, 0.012, -0.63);
    this.flash.visible = false;
    this.group.add(this.flash);

    this.materials = {
      metal: makeFinish(0xffffff, 0.92, 0.32),
      polymer: makeFinish(0xffffff, 0.25, 0.72),
      glove: makeFinish(0xffffff, 0.08, 0.88),
      cloth: makeFinish(0xffffff, 0.02, 0.96),
      accent: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7a1a) }),
      glass: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x1a2a33) })
    };

    this.weapon = null;
    this.index = 0;
    this.sway = { x: 0, y: 0 };
    this.bob = 0;
    this.kick = 0;
    this.kickRot = 0;
    this.slideOffset = 0;
    this.reloadT = 0;
    this.reloadDur = 1;
    this.adsAmount = 0;
    this.time = 0;
    this.flashTimer = 0;
  }

  setWeapon(index, def) {
    this.index = index;
    this.def = def;
    const keep = this.flash;
    for (let i = this.group.children.length - 1; i >= 0; i--) {
      const child = this.group.children[i];
      if (child === keep) continue;
      this.group.remove(child);
      if (child.geometry) child.geometry.dispose();
    }
    if (keep.parent !== this.group) this.group.add(keep);
    this.meshes = [];
    for (const key of Object.keys(parts)) {
      const batch = parts[key];
      if (batch.vertexCount === 0) continue;
      const mesh = new THREE.Mesh(batch.build(key), this.materials[key]);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.meshes.push(mesh);
    }

    this.magazine = new THREE.Mesh(buildMagazine(def.kind), this.materials.polymer);
    this.magazine.frustumCulled = false;
    this.group.add(this.magazine);

    if (def.kind === 'pistol') {
      this.slide = new THREE.Mesh(buildSlide(), this.materials.metal);
      this.slide.frustumCulled = false;
      this.group.add(this.slide);
    } else {
      this.slide = null;
    }

    this.flash.position.copy(def.muzzleLocal);
    this.reloading = false;
  }

  startReload(duration) {
    this.reloading = true;
    this.reloadT = 0;
    this.reloadDur = duration;
    this.reloadFired = false;
  }

  fire() {
    this.kick = Math.min(this.kick + 0.055, 0.14);
    this.kickRot = Math.min(this.kickRot + 0.09, 0.24);
    this.slideOffset = Math.min(1, this.slideOffset + 0.9);
    this.flashTimer = 0.055;
    this.flash.visible = true;
    this.flash.rotation.z = rand(0, Math.PI * 2);
    const s = rand(0.7, 1.25);
    this.flash.scale.set(s, s, 1);
    this.flashLight.intensity = 12;
  }

  update(dt, state) {
    this.time += dt;
    const def = this.def;
    if (!def) return;

    // aim down sights blend
    this.adsAmount = damp(this.adsAmount, state.ads ? 1 : 0, 14, dt);

    // weapon sway from look input
    this.sway.x = damp(this.sway.x, clamp(-state.lookX * 0.5, -0.05, 0.05), 7, dt);
    this.sway.y = damp(this.sway.y, clamp(state.lookY * 0.5, -0.05, 0.05), 7, dt);

    // walk bob
    this.bob += dt * (state.moving ? (state.sprinting ? 11 : 7.4) : 2.2);
    const bobAmp = state.moving ? (state.ads ? 0.0035 : 0.011) : 0.0025;
    const bobX = Math.sin(this.bob) * bobAmp;
    const bobY = Math.abs(Math.cos(this.bob)) * bobAmp * 0.8;

    // recoil recovery
    this.kick = damp(this.kick, 0, 11, dt);
    this.kickRot = damp(this.kickRot, 0, 12, dt);
    this.slideOffset = damp(this.slideOffset, 0, 18, dt);

    // reload animation
    let reloadOffsetY = 0;
    let reloadRoll = 0;
    let reloadPitch = 0;
    if (this.reloading) {
      this.reloadT += dt;
      const t = clamp(this.reloadT / this.reloadDur, 0, 1);
      const arc = Math.sin(t * Math.PI);
      reloadOffsetY = -0.06 * arc;
      reloadRoll = 0.5 * arc;
      reloadPitch = 0.25 * arc;
      // magazine drop and reinsert
      const magT = clamp((t - 0.12) / 0.5, 0, 1);
      const drop = Math.sin(magT * Math.PI) * 0.16;
      this.magazine.position.set(0, -drop, drop * 0.12);
      this.magazine.visible = true;
      if (t > 0.35 && !this.reloadFired) {
        this.reloadFired = true;
      }
      if (t >= 1) {
        this.reloading = false;
        this.reloadT = 0;
        this.magazine.position.set(0, 0, 0);
      }
    } else {
      this.magazine.position.set(0, 0, 0);
    }

    // position between hip and sights
    const hip = def.hip;
    const ads = def.ads;
    const a = this.adsAmount;
    const px = lerp(hip.x, ads.x, a) + this.sway.x + bobX;
    const py = lerp(hip.y, ads.y, a) + this.sway.y + bobY + reloadOffsetY - this.kick * 0.12;
    const pz = lerp(hip.z, ads.z, a) + this.kick * 0.6;
    const ry = lerp(hip.ry, ads.ry, a) + this.sway.x * 1.6;

    this.group.position.set(px, py, pz);
    this.group.rotation.set(
      -this.kickRot * 0.55 + reloadPitch + this.sway.y * 2,
      ry,
      reloadRoll + this.sway.x * 2
    );

    // muzzle flash decay
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      this.flash.visible = true;
      this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 240);
      const mat = this.flash.material;
      const t = clamp(this.flashTimer / 0.055, 0, 1);
      mat.opacity = t;
      this.flash.scale.setScalar(0.6 + (1 - t) * 0.9);
    } else {
      this.flash.visible = false;
      this.flashLight.intensity = 0;
    }

    if (this.slide) {
      this.slide.position.z = this.slideOffset * 0.035;
    }
  }

  muzzleWorld(out, camera) {
    out.copy(this.def.muzzleLocal);
    this.group.updateMatrixWorld(true);
    out.applyMatrix4(this.group.matrixWorld);
    camera.updateMatrixWorld();
    out.applyMatrix4(camera.matrixWorld);
    return out;
  }
}
