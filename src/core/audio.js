import { clamp } from './math.js';

/**
 * All audio is synthesised at runtime with the Web Audio API: no samples, no
 * licences, nothing to download. A noise buffer plus a handful of oscillators,
 * filters and envelopes covers every sound in the game.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.bus = null;
    this.noise = null;
    this.volume = 0.7;
    this.ready = false;
    this.ambient = null;
    this.musicTimer = 0;
    this.beat = 0;
    this.musicOn = false;
    this.listener = { x: 0, y: 0, z: 0 };
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    let ctx;
    try {
      ctx = new Ctx({ latencyHint: 'interactive' });
    } catch (err) {
      return;
    }
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 22;
    comp.ratio.value = 5;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;

    const master = ctx.createGain();
    master.gain.value = this.volume;

    comp.connect(master);
    master.connect(ctx.destination);
    this.master = master;
    this.bus = comp;

    // 2s of deterministic-ish white noise, reused by every impact sound.
    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = white * 0.7 + last * 3.2;
    }
    this.noise = buf;
    this.ready = true;
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setListener(x, y, z) {
    this.listener.x = x;
    this.listener.y = y;
    this.listener.z = z;
  }

  distanceGain(x, z, falloff = 0.16) {
    const dx = x - this.listener.x;
    const dz = z - this.listener.z;
    return 1 / (1 + Math.sqrt(dx * dx + dz * dz) * falloff);
  }

  // ── low level helpers ────────────────────────────────────────────

  _gain(peak = 1, t0 = 0, attack = 0.002, decay = 0.12, curve = 'exp') {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const now = ctx.currentTime + t0;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + attack);
    if (curve === 'exp') {
      g.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(attack + 0.01, decay));
    } else {
      g.gain.linearRampToValueAtTime(0.0001, now + Math.max(attack + 0.01, decay));
    }
    return g;
  }

  _noiseSrc(t0 = 0, rate = 1, loop = false) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rate;
    if (loop) {
      src.loop = true;
    } else {
      src.loopStart = 0;
      src.start(this.ctx.currentTime + t0, Math.random() * 1.4, 2.2);
      return src;
    }
    src.start(this.ctx.currentTime + t0, Math.random() * 1.4);
    return src;
  }

  _osc(type, f0, f1, t0, dur) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    const now = ctx.currentTime + t0;
    osc.frequency.setValueAtTime(f0, now);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), now + dur);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    return osc;
  }

  _filter(type, freq, q = 1) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  // ── weapons ─────────────────────────────────────────────────────

  shoot(kind = 'rifle', distance = 0) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const rifle = kind === 'rifle';
    const far = distance > 0;
    const dist = far ? this.distanceGain(this.listener.x + distance, this.listener.z) : 1;
    const peak = rifle ? 0.55 : 0.5;
    const t0 = 0;

    const src = this._noiseSrc(0, rifle ? 1.0 : 1.35);
    const bp = this._filter('bandpass', (rifle ? 1250 : 1800) * (far ? 0.75 : 1), 0.7);
    const lp = this._filter('lowpass', far ? 2400 : 7600, 0.6);
    const g = this._gain(peak * dist, t0, 0.0015, rifle ? 0.17 : 0.12);
    src.connect(bp);
    bp.connect(lp);
    lp.connect(g);
    g.connect(this.bus);

    // body thump
    const thump = this._osc('sine', rifle ? 132 : 168, 46, 0, 0.14);
    const tg = this._gain((rifle ? 0.42 : 0.32) * dist, 0, 0.002, 0.13);
    thump.connect(tg);
    tg.connect(this.bus);

    // crack transient
    const crack = this._osc('triangle', rifle ? 2400 : 3000, 900, 0, 0.045);
    const cg = this._gain(0.12 * dist, 0, 0.001, 0.05);
    crack.connect(cg);
    cg.connect(this.bus);
    void ctx;
  }

  dryFire() {
    if (!this.ready) return;
    const src = this._noiseSrc(0, 1.6);
    const hp = this._filter('highpass', 2200, 0.8);
    const g = this._gain(0.16, 0, 0.001, 0.05);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.bus);
  }

  magOut() {
    if (!this.ready) return;
    for (let i = 0; i < 2; i++) {
      const src = this._noiseSrc(i * 0.06, 1.2 + i * 0.3);
      const bp = this._filter('bandpass', 1500 + i * 700, 2.5);
      const g = this._gain(0.18, i * 0.06, 0.001, 0.06);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.bus);
    }
  }

  magIn() {
    if (!this.ready) return;
    const src = this._noiseSrc(0, 0.7);
    const bp = this._filter('bandpass', 620, 2.2);
    const g = this._gain(0.3, 0, 0.001, 0.09);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.bus);
    const click = this._osc('square', 2200, 1400, 0.02, 0.03);
    const cg = this._gain(0.1, 0.02, 0.001, 0.04);
    click.connect(cg);
    cg.connect(this.bus);
  }

  bolt() {
    if (!this.ready) return;
    const src = this._noiseSrc(0, 1.1);
    const bp = this._filter('highpass', 1800, 1.2);
    const g = this._gain(0.2, 0, 0.002, 0.12);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.bus);
  }

  // ── feedback ────────────────────────────────────────────────────

  hit(head = false) {
    if (!this.ready) return;
    const f = head ? 1900 : 1250;
    const o = this._osc('square', f, f * 0.94, 0, 0.055);
    const g = this._gain(head ? 0.14 : 0.09, 0, 0.001, 0.06);
    o.connect(g);
    g.connect(this.bus);
    if (head) {
      const o2 = this._osc('sine', f * 1.5, f * 1.46, 0.02, 0.09);
      const g2 = this._gain(0.1, 0.02, 0.001, 0.1);
      o2.connect(g2);
      g2.connect(this.bus);
    }
  }

  kill() {
    if (!this.ready) return;
    const o = this._osc('sine', 220, 70, 0, 0.22);
    const g = this._gain(0.22, 0, 0.003, 0.24);
    o.connect(g);
    g.connect(this.bus);
  }

  hurt() {
    if (!this.ready) return;
    const src = this._noiseSrc(0, 0.8);
    const bp = this._filter('lowpass', 700, 0.8);
    const g = this._gain(0.34, 0, 0.002, 0.22);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.bus);
    const o = this._osc('sine', 90, 42, 0, 0.3);
    const og = this._gain(0.3, 0, 0.004, 0.3);
    o.connect(og);
    og.connect(this.bus);
  }

  ricochet(x, z) {
    if (!this.ready) return;
    const d = this.distanceGain(x, z, 0.4);
    const o = this._osc('triangle', 2600 + Math.random() * 2400, 900, 0, 0.14);
    const g = this._gain(0.05 * d, 0, 0.002, 0.18);
    o.connect(g);
    g.connect(this.bus);
  }

  step(sprint = false) {
    if (!this.ready) return;
    const src = this._noiseSrc(0, sprint ? 1.35 : 1.0);
    const bp = this._filter('bandpass', 420 + Math.random() * 160, 1.1);
    const g = this._gain(sprint ? 0.09 : 0.055, 0, 0.001, 0.09);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.bus);
  }

  jump() {
    if (!this.ready) return;
    this.step(true);
  }

  land() {
    if (!this.ready) return;
    const src = this._noiseSrc(0, 0.6);
    const lp = this._filter('lowpass', 380, 0.9);
    const g = this._gain(0.24, 0, 0.002, 0.14);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.bus);
  }

  swap() {
    if (!this.ready) return;
    this.magOut();
    setTimeout(() => this.magIn(), 130);
  }

  pickup() {
    if (!this.ready) return;
    [0, 0.07, 0.14].forEach((t, i) => {
      const o = this._osc('triangle', 520 * Math.pow(1.26, i), 520 * Math.pow(1.26, i), t, 0.1);
      const g = this._gain(0.08, t, 0.002, 0.1);
      o.connect(g);
      g.connect(this.bus);
    });
  }

  ui() {
    if (!this.ready) return;
    const o = this._osc('square', 780, 900, 0, 0.03);
    const g = this._gain(0.05, 0, 0.001, 0.04);
    o.connect(g);
    g.connect(this.bus);
  }

  reloadDone() {
    if (!this.ready) return;
    const o = this._osc('square', 1600, 2100, 0, 0.04);
    const g = this._gain(0.06, 0, 0.001, 0.06);
    o.connect(g);
    g.connect(this.bus);
  }

  // ── waves & alerts ──────────────────────────────────────────────

  siren() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const g = this._gain(0.09, 0, 0.05, 1.4);
    const lp = this._filter('lowpass', 900, 0.7);
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.7;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(o.frequency);
    o.frequency.setValueAtTime(420, t);
    lfo.start(t);
    lfo.stop(t + 1.5);
    o.connect(lp);
    lp.connect(g);
    g.connect(this.bus);
    o.start(t);
    o.stop(t + 1.5);
  }

  waveClear() {
    if (!this.ready) return;
    [0, 0.09, 0.18, 0.27].forEach((dt, i) => {
      const f = 330 * Math.pow(1.19, i);
      const o = this._osc('triangle', f, f, dt, 0.18);
      const g = this._gain(0.09, dt, 0.004, 0.3);
      o.connect(g);
      g.connect(this.bus);
    });
  }

  // ── ambience & tension ─────────────────────────────────────────

  startAmbient() {
    if (!this.ready || this.ambient) return;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    out.connect(this.master);
    out.gain.setTargetAtTime(0.16, ctx.currentTime, 1.2);

    // wind: looped noise through a slowly sweeping lowpass
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    lp.Q.value = 0.6;
    const wg = ctx.createGain();
    wg.gain.value = 0.5;
    src.connect(lp);
    lp.connect(wg);
    wg.connect(out);
    src.start();

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(lp.frequency);
    lfo.start();

    // low drone
    const drone = ctx.createOscillator();
    drone.type = 'sawtooth';
    drone.frequency.value = 43;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 160;
    const dg = ctx.createGain();
    dg.gain.value = 0.06;
    drone.connect(dlp);
    dlp.connect(dg);
    dg.connect(out);
    drone.start();

    const drone2 = ctx.createOscillator();
    drone2.type = 'sine';
    drone2.frequency.value = 64.5;
    const dg2 = ctx.createGain();
    dg2.gain.value = 0.035;
    drone2.connect(dg2);
    dg2.connect(out);
    drone2.start();

    this.ambient = { out, src, lfo, drone, drone2 };
  }

  stopAmbient() {
    if (!this.ambient) return;
    const ctx = this.ctx;
    const { out, src, lfo, drone, drone2 } = this.ambient;
    out.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3);
    const stopAt = ctx.currentTime + 1.2;
    try {
      src.stop(stopAt);
      lfo.stop(stopAt);
      drone.stop(stopAt);
      drone2.stop(stopAt);
    } catch (err) {
      /* already stopped */
    }
    this.ambient = null;
  }

  setMusic(on) {
    this.musicOn = on;
    if (on) this.beat = 0;
  }

  update(dt) {
    if (!this.ready || !this.musicOn) return;
    const ctx = this.ctx;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    const period = 1.16;
    this.musicTimer = period;

    // sparse industrial pulse under the gunfire
    const heavy = this.beat % 4 === 0;
    const o = this._osc('sine', heavy ? 52 : 78, heavy ? 44 : 70, 0, 0.5);
    const g = this._gain(heavy ? 0.16 : 0.06, 0, 0.01, heavy ? 0.6 : 0.32);
    o.connect(g);
    g.connect(this.master);

    if (this.beat % 8 === 4) {
      const n = this._noiseSrc(0, 0.5);
      const bp = this._filter('highpass', 3200, 0.8);
      const ng = this._gain(0.018, 0, 0.02, 0.3);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.master);
    }
    void ctx;
    this.beat++;
  }
}
