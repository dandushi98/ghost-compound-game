import * as THREE from 'three';
import { mulberry32 } from '../core/math.js';

/**
 * Every texture is drawn once on a canvas at boot: concrete, brushed steel,
 * asphalt, burlap, hazard paint, decals, the sky and effect sprites. Nothing
 * needs downloading and nothing is bigger than 256px, which keeps the GPU happy.
 */

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function toTexture(c, { repeat = 1, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function noise(rnd, amount = 1) {
  return (rnd() - 0.5) * amount;
}

function concrete(size, seed, opts = {}) {
  const { base = [96, 98, 96], dark = 0.5, cracks = 5, seams = true } = opts;
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
  ctx.fillRect(0, 0, size, size);

  // large soft blotches
  for (let i = 0; i < 42; i++) {
    const r = size * (0.05 + rnd() * 0.22);
    const g = ctx.createRadialGradient(rnd() * size, rnd() * size, 0, rnd() * size, rnd() * size, r);
    const v = Math.floor(base[0] * (0.78 + rnd() * 0.3));
    g.addColorStop(0, `rgba(${v},${v + 2},${v},0.16)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // aggregate speckle
  for (let i = 0; i < size * 22; i++) {
    const v = base[0] * (0.55 + rnd() * 0.8);
    ctx.fillStyle = `rgba(${v | 0},${(v + 1) | 0},${(v - 2) | 0},${0.12 + rnd() * 0.4})`;
    const s = rnd() < 0.85 ? 1 : 2;
    ctx.fillRect(rnd() * size, rnd() * size, s, s);
  }

  // pour seams + panel lines
  if (seams) {
    ctx.strokeStyle = `rgba(0,0,0,${0.32 * dark})`;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const y = (i + 0.5) * (size / 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 3; i++) {
      const y = (i + 0.5) * (size / 3) - 1.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  }

  // hairline cracks
  ctx.strokeStyle = `rgba(20,22,22,${0.5 * dark})`;
  for (let i = 0; i < cracks; i++) {
    ctx.lineWidth = 0.7 + rnd() * 0.8;
    let x = rnd() * size;
    let y = rnd() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 7; s++) {
      x += (rnd() - 0.5) * 26;
      y += (rnd() - 0.5) * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // grime drips
  for (let i = 0; i < 14; i++) {
    const x = rnd() * size;
    const g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, 'rgba(18,20,18,0.24)');
    g.addColorStop(1, 'rgba(18,20,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, rnd() * size * 0.5, 2 + rnd() * 8, size * (0.2 + rnd() * 0.5));
  }
  return c;
}

function metal(size, seed) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#5e686e');
  g.addColorStop(0.5, '#4a545a');
  g.addColorStop(1, '#3c464c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // brushed streaks
  for (let i = 0; i < 900; i++) {
    const y = rnd() * size;
    const v = 0.65 + rnd() * 0.7;
    ctx.strokeStyle = `rgba(${(90 * v) | 0},${(100 * v) | 0},${(106 * v) | 0},${0.05 + rnd() * 0.16})`;
    ctx.lineWidth = rnd() < 0.8 ? 1 : 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rnd() - 0.5) * 3);
    ctx.stroke();
  }

  // rust patches
  for (let i = 0; i < 16; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 4 + rnd() * 22;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(112,58,26,0.5)');
    rg.addColorStop(1, 'rgba(80,40,18,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // scratches
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(200,214,224,${0.04 + rnd() * 0.14})`;
    ctx.lineWidth = 0.7;
    const x = rnd() * size;
    const y = rnd() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 20);
    ctx.stroke();
  }
  return c;
}

function asphalt(size, seed) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  ctx.fillStyle = '#22262a';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < size * 40; i++) {
    const v = 40 + rnd() * 120;
    ctx.fillStyle = `rgba(${v | 0},${(v + 2) | 0},${(v + 4) | 0},${0.1 + rnd() * 0.5})`;
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 2);
  }

  for (let i = 0; i < 26; i++) {
    const r = 10 + rnd() * 60;
    const g = ctx.createRadialGradient(rnd() * size, rnd() * size, 0, rnd() * size, rnd() * size, r);
    g.addColorStop(0, 'rgba(10,12,14,0.35)');
    g.addColorStop(1, 'rgba(10,12,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  for (let i = 0; i < 9; i++) {
    ctx.strokeStyle = 'rgba(12,14,15,0.55)';
    ctx.lineWidth = 1;
    let x = rnd() * size;
    let y = rnd() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 9; s++) {
      x += (rnd() - 0.5) * 40;
      y += (rnd() - 0.5) * 40;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return c;
}

function burlap(size, seed) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  ctx.fillStyle = '#6a6247';
  ctx.fillRect(0, 0, size, size);
  const step = 6;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const v = 0.8 + rnd() * 0.4;
      ctx.fillStyle = `rgba(${(106 * v) | 0},${(98 * v) | 0},${(71 * v) | 0},0.9)`;
      ctx.fillRect(x, y, step - 1, step - 2);
    }
  }
  for (let i = 0; i < size * 8; i++) {
    ctx.fillStyle = `rgba(40,38,26,${0.1 + rnd() * 0.25})`;
    ctx.fillRect(rnd() * size, rnd() * size, 1, 1);
  }
  return c;
}

function hazard(size, seed) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  ctx.fillStyle = '#c9a227';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#1a1c1e';
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(-Math.PI / 4);
  const w = size;
  for (let x = -w; x < w; x += 40) ctx.fillRect(x, -w, 20, w * 2);
  ctx.restore();
  for (let i = 0; i < size * 6; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.08 + rnd() * 0.3})`;
    ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  return c;
}

function radial(size, stops) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [p, col] of stops) g.addColorStop(p, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function muzzleFlash(size) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(7);
  const cx = size / 2;
  const cy = size / 2;
  ctx.translate(cx, cy);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.4;
    const len = size * (0.24 + rnd() * 0.24);
    ctx.save();
    ctx.rotate(a);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(255,246,220,0.95)');
    g.addColorStop(0.4, 'rgba(255,168,72,0.6)');
    g.addColorStop(1, 'rgba(255,110,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.06);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, size * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const g2 = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.3);
  g2.addColorStop(0, 'rgba(255,255,240,1)');
  g2.addColorStop(0.35, 'rgba(255,196,120,0.85)');
  g2.addColorStop(1, 'rgba(255,120,30,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(-size / 2, -size / 2, size, size);
  return c;
}

function bulletHole(size) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(23);
  const cx = size / 2;
  const cy = size / 2;

  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.28);
  g.addColorStop(0, 'rgba(8,8,9,0.98)');
  g.addColorStop(0.45, 'rgba(20,20,22,0.75)');
  g.addColorStop(0.8, 'rgba(40,40,42,0.28)');
  g.addColorStop(1, 'rgba(50,50,52,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(16,16,18,0.6)';
  for (let i = 0; i < 12; i++) {
    const a = rnd() * Math.PI * 2;
    const len = size * (0.1 + rnd() * 0.34);
    ctx.lineWidth = 0.6 + rnd() * 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * size * 0.07, cy + Math.sin(a) * size * 0.07);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(6,6,7,0.95)';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.055, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function bloodSplat(size) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(41);
  const cx = size / 2;
  const cy = size / 2;
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * size * 0.34;
    const r = size * (0.02 + rnd() * 0.07);
    ctx.fillStyle = `rgba(${60 + rnd() * 40 | 0},${8 + rnd() * 12 | 0},${8 + rnd() * 10 | 0},${0.35 + rnd() * 0.5})`;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.22);
  g.addColorStop(0, 'rgba(78,10,10,0.8)');
  g.addColorStop(1, 'rgba(78,10,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function sky(size) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(113);
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#04070c');
  g.addColorStop(0.42, '#0a1420');
  g.addColorStop(0.66, '#14212c');
  g.addColorStop(0.84, '#20272c');
  g.addColorStop(1, '#0a0d10');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 260; i++) {
    const y = rnd() * size * 0.62;
    const fade = 1 - y / (size * 0.7);
    ctx.fillStyle = `rgba(${200 + rnd() * 55 | 0},${210 + rnd() * 45 | 0},${230 + rnd() * 25 | 0},${(0.25 + rnd() * 0.6) * fade})`;
    const s = rnd() < 0.9 ? 1 : 1.8;
    ctx.fillRect(rnd() * size, y, s, s);
  }

  // cloud bands
  for (let i = 0; i < 22; i++) {
    const y = size * (0.3 + rnd() * 0.42);
    const h = 6 + rnd() * 26;
    const cg = ctx.createLinearGradient(0, y, 0, y + h);
    cg.addColorStop(0, 'rgba(38,50,60,0)');
    cg.addColorStop(0.5, `rgba(${44 + rnd() * 22 | 0},${58 + rnd() * 20 | 0},${68 + rnd() * 18 | 0},0.28)`);
    cg.addColorStop(1, 'rgba(38,50,60,0)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, y, size, h);
  }

  // horizon glow
  const hg = ctx.createLinearGradient(0, size * 0.7, 0, size);
  hg.addColorStop(0, 'rgba(110,120,120,0)');
  hg.addColorStop(0.55, 'rgba(96,112,120,0.3)');
  hg.addColorStop(1, 'rgba(20,26,30,0.5)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, size * 0.7, size, size * 0.3);
  return c;
}

function chainLink(size) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(150,164,172,0.75)';
  ctx.lineWidth = 1.6;
  const step = 16;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }
  return c;
}

function stencil(size, text) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(226,232,232,0.72)';
  ctx.font = `700 ${Math.floor(size * 0.16)}px "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text[0], size / 2, size * 0.36);
  if (text[1]) {
    ctx.font = `600 ${Math.floor(size * 0.075)}px "Helvetica Neue", Arial, sans-serif`;
    ctx.fillStyle = 'rgba(226,232,232,0.45)';
    ctx.fillText(text[1], size / 2, size * 0.52);
  }
  return c;
}

/**
 * Turn a colour canvas into a tangent-space normal map by treating luminance as
 * a height field. Gives every wall, crate and floor real surface relief without
 * shipping a single image file.
 */
function heightNormal(srcCanvas, strength = 2.4) {
  const size = srcCanvas.width;
  const sctx = srcCanvas.getContext('2d');
  const img = sctx.getImageData(0, 0, size, size).data;
  const out = canvas(size);
  const octx = out.getContext('2d');
  const dst = octx.createImageData(size, size);
  const height = (x, y) => {
    const xi = ((x % size) + size) % size;
    const yi = ((y % size) + size) % size;
    const i = (yi * size + xi) * 4;
    return (img[i] * 0.299 + img[i + 1] * 0.587 + img[i + 2] * 0.114) / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (height(x + 1, y) - height(x - 1, y)) * strength;
      const dy = (height(x, y + 1) - height(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const i = (y * size + x) * 4;
      dst.data[i] = (nx / len * 0.5 + 0.5) * 255;
      dst.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      dst.data[i + 2] = (nz / len * 0.5 + 0.5) * 255;
      dst.data[i + 3] = 255;
    }
  }
  octx.putImageData(dst, 0, 0);
  return out;
}

export function createTextures() {
  // Source canvases first: each one feeds both an albedo and a normal map.
  const cConcrete = concrete(256, 11, { base: [104, 106, 102] });
  const cConcreteDark = concrete(256, 27, { base: [78, 82, 82], dark: 1.1, cracks: 8 });
  const cConcreteWarm = concrete(256, 43, { base: [110, 104, 92], dark: 0.8 });
  const cMetal = metal(256, 5);
  const cMetalDark = metal(256, 91);
  const cGround = asphalt(256, 3);
  const cSandbag = burlap(256, 17);
  const cHazard = hazard(128, 9);

  const lib = {
    concrete: toTexture(cConcrete, { repeat: 1 }),
    concreteDark: toTexture(cConcreteDark, { repeat: 1 }),
    concreteWarm: toTexture(cConcreteWarm, { repeat: 1 }),
    metal: toTexture(cMetal, { repeat: 1 }),
    metalDark: toTexture(cMetalDark, { repeat: 1 }),
    ground: toTexture(cGround, { repeat: 1 }),
    sandbag: toTexture(cSandbag, { repeat: 1 }),
    hazard: toTexture(cHazard, { repeat: 1 }),

    // surface relief (linear data, never sRGB)
    concreteN: toTexture(heightNormal(cConcrete, 1.9), { repeat: 1, srgb: false }),
    concreteDarkN: toTexture(heightNormal(cConcreteDark, 2.4), { repeat: 1, srgb: false }),
    metalN: toTexture(heightNormal(cMetal, 1.5), { repeat: 1, srgb: false }),
    groundN: toTexture(heightNormal(cGround, 2.1), { repeat: 1, srgb: false }),
    sandbagN: toTexture(heightNormal(cSandbag, 2.8), { repeat: 1, srgb: false }),
    hazardN: toTexture(heightNormal(cHazard, 1.2), { repeat: 1, srgb: false }),
    glow: toTexture(radial(128, [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(255,255,255,0.5)'],
      [1, 'rgba(255,255,255,0)']
    ]), { repeat: 1 }),

    lightPool: toTexture(radial(128, [
      [0, 'rgba(255,255,255,0.95)'],
      [0.4, 'rgba(255,255,255,0.42)'],
      [1, 'rgba(255,255,255,0)']
    ]), { repeat: 1 }),
    flash: toTexture(muzzleFlash(128), { repeat: 1 }),
    hole: toTexture(bulletHole(64), { repeat: 1 }),
    blood: toTexture(bloodSplat(64), { repeat: 1 }),
    smoke: toTexture(radial(64, [
      [0, 'rgba(190,196,200,0.55)'],
      [0.5, 'rgba(150,156,160,0.22)'],
      [1, 'rgba(140,146,150,0)']
    ]), { repeat: 1 }),
    sky: toTexture(sky(512), { repeat: 1 }),
    chain: toTexture(chainLink(128), { repeat: 1 }),
    stencil: toTexture(stencil(256, ['GHOST', 'COMPOUND 07']), { repeat: 1 }),
    stripe: toTexture(stencil(256, ['CAUTION', 'RESTRICTED']), { repeat: 1 })
  };
  lib.flash.wrapS = THREE.ClampToEdgeWrapping;
  lib.flash.wrapT = THREE.ClampToEdgeWrapping;
  lib.hole.wrapS = THREE.ClampToEdgeWrapping;
  lib.hole.wrapT = THREE.ClampToEdgeWrapping;
  lib.blood.wrapS = THREE.ClampToEdgeWrapping;
  lib.blood.wrapT = THREE.ClampToEdgeWrapping;
  return lib;
}
