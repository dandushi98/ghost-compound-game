# Ghost Compound

A fast, arcade-style first-person shooter that runs in mobile Safari on an
iPhone, full screen, with touch controls. Original content in the spirit of
mobile military shooters: a compact night compound, orange and teal lighting, two
weapons and a wave survival loop. No third-party game names, maps or assets.

Built with Three.js + Vite. Every prop in the compound is modelled at boot by
[Sculta](https://github.com/wrong-nebula/sculta), a pure-Rust headless modelling
engine compiled to WebAssembly, from parametric scripts in
`src/game/scultaAssets.js`.

---

## Play

Live: **https://dandushi98.github.io/ghost-compound-game/** (after GitHub Pages is
switched on once — see Deploy).

Open the link, tap **DEPLOY**. Rotate the phone to landscape.

| Action | Touch | Desktop |
| --- | --- | --- |
| Move | Drag anywhere on the left side (virtual stick) | `WASD` / arrows |
| Look | Drag anywhere on the right side | Mouse (click to lock the pointer) |
| Fire | **FIRE** (hold, or toggle in Settings) | Left mouse |
| Aim down sights | **AIM** | Right mouse |
| Reload | **RELOAD** | `R` |
| Jump | **JUMP** | `Space` |
| Swap weapon | **SWAP** | `Q`, `1`, `2` or scroll |
| Pause | ❚❚ (top right) | `Esc` or `P` |

Auto sprint and auto jump are **on by default** (Settings → both can be turned
off). Sprinting drains stamina; auto jump hops you over crates and sandbags
without a button press.

## Mission

One map: a walled compound with a hangar, barracks, guard towers, containers, a
courtyard, sandbags, vehicles and floodlights.

- Waves get heavier: more hostiles, tougher, faster, more accurate.
- Health regenerates after 4.5s without damage — break contact to heal.
- Headshots deal 2.6× (rifle) / 2.4× (pistol).
- Ammo and med crates resupply between waves and drop from kills.
- Death shows score, wave, kills, headshots, accuracy and your best run.

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static build in dist/
npm run preview  # serve the production build
```

To try it as it behaves on a phone: devtools → device toolbar → **iPhone 14**
(portrait shows a rotate prompt; rotate to landscape).

## Deploy

It is a static site: `dist/` is all it needs.

- **Live:** <https://dandushi98.github.io/ghost-compound-game/> — set
  Settings → Pages → Build and deployment → Source to **GitHub Actions** once,
  and every push to `main` builds with Vite and deploys through
  `.github/workflows/pages.yml` (repo `dandushi98/ghost-compound-game`, public).
- **In FreeMilk:** tap **Run** in the chat — it builds with Vite and publishes
  the private preview (`https://<slug>--preview.freemilk.app`). **Publish** in
  Project Details puts it at the public link. Add to Home Screen from Safari for
  a chrome-less, full-screen launch (the web app manifest asks for
  `display: fullscreen`, landscape, safe-area aware).
- **Any static host:** upload `dist/` (Netlify, Vercel, GitHub Pages, S3, nginx).
  Only files are served; there is no server code and no API key.

## Full screen on iOS

iPhone Safari has no element Fullscreen API, so the game:

1. calls `requestFullscreen()` (works on iPad and on Android),
2. asks the manifest for full-screen launch when installed to the Home Screen,
3. lays out with `env(safe-area-inset-*)`, `100dvh` and no page scrolling,
4. shows a rotate prompt in portrait,
5. hides every pixel of chrome it can with `viewport-fit=cover`.

## Tech notes

- **Renderer:** one WebGL context, ACES tone mapping, exponential fog, no shadow
  maps, no post-processing passes. Static geometry is merged into ~12 draw calls;
  a whole frame is roughly 20–30 draw calls at ~120k triangles.
- **Lighting:** hemisphere + two directionals + 5–6 point lights with fake light
  pools, additive volumetric shafts, emissive strips and baked vertex-colour
  ambient occlusion.
- **Surfaces:** every texture is drawn procedurally on a canvas at boot (concrete,
  brushed steel, asphalt, burlap, hazard paint, chain-link, decals, the sky), and
  normal maps are derived from those canvases as height fields. Nothing is
  downloaded.
- **Adaptive resolution:** the pixel ratio steps down before the frame rate does;
  Settings → Graphics quality picks the ceiling (Performance / Balanced / Quality).
- **AI:** grid A* navigation rebuilt after the props land, a vision cone plus
  line-of-sight checks, engage/cover/patrol states, burst fire with range-based
  accuracy, and cover points sampled from every solid.
- **Audio:** 100% synthesised with the Web Audio API — gunshots, impacts, reload
  clicks, footsteps, hit markers, sirens, wind, a low drone and a slow pulse. No
  samples, no licences.

## Asset pipeline (Sculta)

At boot, `src/game/scultaAssets.js`:

1. loads the `sculta-3d` WebAssembly kernel,
2. evaluates ~29 parametric families × 2–6 variants as Sculta-Pipe scripts in
   batches (crates, ammo cans, barrels, drums, sandbags, jerry cans, pallets,
   lockers, desks, chairs, bunks, pipes, valves, vents, lamps, antennas, dishes,
   terminals, toolboxes, med kits, tyres, magazines, grenades, canteens, gas
   cylinders, signs, bollards, casings, belts),
3. exports each batch as binary glTF (`exportSceneBytes('glb')`),
4. parses it with Three's `GLTFLoader`, normalises each part to sit on the
   ground at the origin, and keeps its material colour plus an optional glowing
   sub-part,
5. hands 100+ distinct watertight meshes to `src/game/props.js`, which scatters
   ~200 instances across the map, merges them into two draw calls and registers
   collision boxes for the solid ones.

If the WASM kernel can't load, the game still runs — the props are simply absent
and the blockout geometry carries the map.

## Layout

```
index.html                 markup: HUD, menus, touch controls
src/main.js                boot, fullscreen/orientation, main loop
src/style.css              interface: HUD, menus, settings, touch pads
src/core/renderer.js       WebGL display, two-pass render, adaptive resolution
src/core/input.js          touch stick/look/buttons + keyboard/mouse
src/core/audio.js          synthesised sound engine
src/core/math.js           maths helpers, seeded RNG
src/game/textures.js       procedural albedo + normal maps
src/game/geo.js            vertex-colour geometry merging
src/game/world.js          the compound, collision, raycasts, lights, sky
src/game/scultaAssets.js   Sculta asset factory (WASM → glTF → meshes)
src/game/props.js          prop scattering, merging, prop collision
src/game/weapons.js        weapon stats + first-person gun and gloved hands
src/game/player.js         movement, jump, sprint, shooting, recoil, health
src/game/enemy.js          bot model, perception, A* movement, cover, bursts
src/game/nav.js            navigation grid and A*
src/game/effects.js        tracers, sparks, dust, blood, decals, muzzle light
src/game/hud.js            health, ammo, crosshair, hit markers, kill feed, compass
src/game/game.js           waves, scoring, pickups, mission loop
src/ui/screens.js          title/briefing/settings/pause/game-over wiring
```

## Credits & licences

- [Three.js](https://threejs.org) — MIT.
- [Sculta](https://github.com/wrong-nebula/sculta) — GPL-3.0-or-later; loaded as
  an npm dependency and a WebAssembly binary to model the props. If you
  redistribute this game, keep Sculta's licence terms in mind.
- [Vite](https://vitejs.dev) — MIT.
- All textures, models, sound, code and copy in this repository are original to
  this project.
