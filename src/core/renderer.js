import * as THREE from 'three';
import { clamp } from './math.js';

const QUALITY = {
  low: { ratio: 1.0, min: 0.6 },
  medium: { ratio: 1.6, min: 0.66 },
  high: { ratio: 2.0, min: 0.72 }
};

/**
 * WebGL display wrapper: pixel ratio, resize, and adaptive resolution so a
 * mid-range phone can hold 60fps when the scene gets busy.
 */
export class Display {
  constructor(canvas) {
    this.canvas = canvas;
    this.quality = 'medium';
    this.ratioCap = QUALITY.medium.ratio;
    this.scale = 1;
    this.frameAvg = 16.7;
    this.frames = 0;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      depth: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });
    renderer.setClearColor(0x04070a, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.autoClear = true;
    renderer.sortObjects = true;
    renderer.shadowMap.enabled = false;
    renderer.info.autoReset = false;

    this.renderer = renderer;
    this.camera = new THREE.PerspectiveCamera(78, 1, 0.06, 130);
    this.camera.rotation.order = 'YXZ';

    // Weapon layer: its own scene and camera so the gun never clips a wall.
    this.viewScene = new THREE.Scene();
    this.viewCamera = new THREE.PerspectiveCamera(62, 1, 0.01, 12);
    this.viewCamera.rotation.order = 'YXZ';

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 220));
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', this._onResize);
    }

    this.resize();
  }

  setQuality(name) {
    const q = QUALITY[name] || QUALITY.medium;
    this.quality = QUALITY[name] ? name : 'medium';
    this.ratioCap = q.ratio;
    this.scale = 1;
    this.resize();
  }

  resize() {
    const canvas = this.canvas;
    const parent = canvas.parentElement || document.body;
    const w = Math.max(1, Math.floor(parent.clientWidth || window.innerWidth));
    const h = Math.max(1, Math.floor(parent.clientHeight || window.innerHeight));
    this.width = w;
    this.height = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.ratioCap);
    this.renderer.setPixelRatio(this.dpr * this.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.updateProjectionMatrix();
  }

  setFov(fov) {
    if (Math.abs(this.camera.fov - fov) < 0.05) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  /** Adaptive resolution: drop the pixel ratio before dropping frames. */
  tick(frameMs) {
    this.frameAvg += (frameMs - this.frameAvg) * 0.05;
    this.frames++;
    if (this.frames < 40) return;
    const minScale = (QUALITY[this.quality] || QUALITY.medium).min;

    if (this.frameAvg > 21.5 && this.scale > minScale) {
      this.scale = Math.max(minScale, this.scale - 0.08);
      this.renderer.setPixelRatio(this.dpr * this.scale);
      this.frames = 0;
    } else if (this.frameAvg < 14.2 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.04);
      this.renderer.setPixelRatio(this.dpr * this.scale);
      this.frames = 0;
    }
  }

  render(scene) {
    this.renderer.info.reset();
    this.renderer.autoClear = true;
    this.renderer.clear(true, true, true);
    this.renderer.render(scene, this.camera);
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.viewScene, this.viewCamera);
    this.renderer.autoClear = true;
  }

  stats() {
    const info = this.renderer.info;
    return {
      draws: info.render.calls,
      tris: info.render.triangles,
      scale: this.scale,
      frame: this.frameAvg
    };
  }

  aspect() {
    return this.width / this.height;
  }
}

/** Keep a full-screen canvas correctly sized on iOS (URL bar, rotation, insets). */
export function fitToScreen(canvas) {
  const set = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    canvas.style.width = `${vw}px`;
    canvas.style.height = `${vh}px`;
    clamp(vw, 1, 100000);
  };
  set();
  window.addEventListener('resize', set);
  return set;
}
