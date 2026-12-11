import * as THREE from 'three';
import { Display } from './core/renderer.js';
import { InputManager } from './core/input.js';
import { AudioEngine } from './core/audio.js';
import { clamp } from './core/math.js';
import { createTextures } from './game/textures.js';
import { World } from './game/world.js';
import { generateAssetLibrary } from './game/scultaAssets.js';
import { PropSystem } from './game/props.js';
import { Hud } from './game/hud.js';
import { Game } from './game/game.js';
import { Screens } from './ui/screens.js';

const canvas = document.getElementById('view');
const display = new Display(canvas);
const audio = new AudioEngine();
const scene = new THREE.Scene();

let screens = null;
let input = null;
let hud = null;
let world = null;
let game = null;
let booted = false;

const touchLayer = document.getElementById('touch-layer');
const stickEl = document.getElementById('stick');
const knobEl = document.getElementById('stick-knob');

/* ── chrome-less launch helpers ─────────────────────────────── */

function tryFullscreen() {
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen || el.webkitRequestFullScreen;
  if (!req) return;
  try {
    const p = req.call(el, { navigationUI: 'hide' });
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (err) {
    /* iPhone Safari has no element fullscreen — the manifest handles it */
  }
}

function tryLockOrientation() {
  const orientation = screen.orientation;
  if (!orientation || !orientation.lock) return;
  try {
    const p = orientation.lock('landscape');
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (err) {
    /* not supported on iOS; the rotate prompt covers it */
  }
}

function updateOrientationOverlay() {
  const overlay = document.getElementById('rotate');
  if (!overlay || !input) return;
  const portrait = window.innerHeight > window.innerWidth * 1.02;
  const show = portrait && input.isTouch;
  overlay.classList.toggle('hidden', !show);
  if (show && game && game.state === 'playing') game.pause();
}

/* ── run control ───────────────────────────────────────────── */

function deploy() {
  if (!game) return;
  audio.init();
  audio.setVolume(screens.settings.volume);
  tryFullscreen();
  tryLockOrientation();
  screens.showHud();
  input.setEnabled(true);
  game.start();
}

function restart() {
  if (!game) return;
  audio.init();
  tryFullscreen();
  screens.showHud();
  input.setEnabled(true);
  game.start();
}

function resume() {
  if (!game) return;
  audio.init();
  screens.showHud();
  game.resume();
}

function quit() {
  if (!game) return;
  game.quit();
  screens.show('title');
}

function togglePause() {
  if (!game) return;
  if (game.state === 'playing') game.pause();
  else if (game.state === 'paused') game.resume();
}

/* ── boot ─────────────────────────────────────────────────── */

async function boot() {
  screens = new Screens({
    audio,
    display,
    onDeploy: deploy,
    onRestart: restart,
    onResume: resume,
    onQuit: quit
  });

  input = new InputManager({
    canvas,
    touchLayer,
    stickEl,
    knobEl,
    settings: screens.settings,
    buttons: {
      fire: document.getElementById('btn-fire'),
      ads: document.getElementById('btn-ads'),
      jump: document.getElementById('btn-jump'),
      reload: document.getElementById('btn-reload'),
      swap: document.getElementById('btn-swap'),
      pause: document.getElementById('btn-pause')
    }
  });
  input.attach();

  hud = new Hud(document);

  screens.show('load');
  screens.setLoading(0.04, 'BOOTING GEOMETRY KERNEL');
  await nextFrame();

  const tex = createTextures();
  screens.setLoading(0.14, 'DRAWING BATTLE-WORN SURFACES');
  await nextFrame();

  world = new World(scene, tex);
  world.build();
  screens.setLoading(0.3, 'RAISING THE COMPOUND');

  const library = await generateAssetLibrary({
    onProgress: (progress, label) => {
      screens.setLoading(0.3 + progress * 0.45, label);
    }
  });

  screens.setLoading(
    0.78,
    library.count > 0
      ? `PLACING ${library.count} SCULPTED PARTS`
      : 'PLACING BLOCKOUT PROPS (GEOMETRY KERNEL OFFLINE)'
  );
  await nextFrame();

  const props = new PropSystem(scene, world, library);
  props.build();
  world.sampleCoverPoints();

  screens.setLoading(0.9, 'SYNCING HOSTILES AND SUPPLIES');
  await nextFrame();

  game = new Game({
    display,
    scene,
    world,
    textures: tex,
    audio,
    hud,
    settings: screens.settings,
    input,
    screens
  });
  game.init();
  game.onGameOver = (stats) => screens.showGameOver(stats);

  screens.setLoading(1, `READY · ${library.count} MODELLED PARTS`);
  await nextFrame();
  await new Promise((resolve) => setTimeout(resolve, 220));

  screens.show('title');
  booted = true;

  // Debug handle for the console-inclined.
  window.__ghost = { game, world, props, library, screens, display, audio, input };
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/* ── main loop ─────────────────────────────────────────────── */

let lastTime = performance.now();
let started = false;

function frame(now) {
  const frameMs = now - lastTime;
  lastTime = now;
  const dt = clamp(frameMs / 1000, 0, 0.05);
  display.tick(frameMs);

  if (game) {
    if (input.consumePause()) togglePause();
    game.update(dt);
    game.render();
  } else {
    display.render(scene);
  }

  requestAnimationFrame(frame);
}

/* ── events ────────────────────────────────────────────────── */

window.addEventListener('resize', () => {
  updateOrientationOverlay();
});
window.addEventListener('orientationchange', () => {
  setTimeout(updateOrientationOverlay, 260);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && game.state === 'playing') game.pause();
});

const pauseBtn = document.getElementById('btn-pause');
if (pauseBtn) {
  pauseBtn.addEventListener('click', (e) => {
    e.preventDefault();
    togglePause();
  });
}

document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1) e.preventDefault();
}, { passive: false });

window.addEventListener('beforeunload', () => {
  if (game) game.pause();
});

/* ── go ───────────────────────────────────────────────────── */

if (!started) {
  started = true;
  boot().catch((err) => {
    console.error('[ghost] boot failed', err);
    const line = document.getElementById('load-line');
    if (line) line.textContent = `BOOT ERROR: ${err && err.message ? err.message : err}`;
  });
  requestAnimationFrame(frame);
}

void booted;
