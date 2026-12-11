const STORAGE_KEY = 'ghost-compound:settings';
const BEST_KEY = 'ghost-compound:best';

export const DEFAULT_SETTINGS = {
  sensitivity: 1.0,
  adsSensitivity: 0.65,
  volume: 0.7,
  quality: 'medium',
  fov: 78,
  leftHanded: false,
  autoSprint: true,
  autoJump: true,
  invertY: false,
  showFps: false,
  fireMode: 'hold',
  shake: 1.0
};

function loadSettings() {
  const out = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (parsed[key] !== undefined) out[key] = parsed[key];
      }
    }
  } catch (err) {
    /* storage may be blocked in a private tab */
  }
  return out;
}

export class Screens {
  constructor(opts = {}) {
    this.settings = loadSettings();
    this.audio = opts.audio;
    this.display = opts.display;
    this.onDeploy = opts.onDeploy || (() => {});
    this.onRestart = opts.onRestart || (() => {});
    this.onResume = opts.onResume || (() => {});
    this.onQuit = opts.onQuit || (() => {});
    this.onOpen = opts.onOpen || (() => {});
    this.settingsReturn = 'title';
    this.current = 'title';
    this.best = this.readBest();
    this.installHintShown = false;

    this.screens = {
      title: document.getElementById('screen-title'),
      briefing: document.getElementById('screen-briefing'),
      settings: document.getElementById('screen-settings'),
      pause: document.getElementById('screen-pause'),
      over: document.getElementById('screen-over'),
      load: document.getElementById('screen-load')
    };

    this.wire();
    this.syncInputs();
    this.apply();
    this.updateBestLine();
  }

  readBest() {
    try {
      return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
    } catch (err) {
      return 0;
    }
  }

  writeBest(score) {
    if (score <= this.best) return this.best;
    this.best = score;
    try {
      localStorage.setItem(BEST_KEY, String(score));
    } catch (err) {
      /* ignore */
    }
    this.updateBestLine();
    return this.best;
  }

  updateBestLine() {
    const line = document.getElementById('best-line');
    if (line) line.textContent = `BEST SCORE ${this.best.toLocaleString('en-US')}`;
  }

  // ── wiring ───────────────────────────────────────────────────

  click(id, fn) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', (e) => {
      e.preventDefault();
      if (this.audio) this.audio.ui();
      fn(e);
    });
  }

  wire() {
    this.click('btn-play', () => this.onDeploy());
    this.click('btn-briefing', () => this.show('briefing'));
    this.click('btn-briefing-back', () => this.show('title'));
    this.click('btn-settings', () => {
      this.settingsReturn = 'title';
      this.show('settings');
    });
    this.click('btn-settings-back', () => this.show(this.settingsReturn));
    this.click('btn-pause-settings', () => {
      this.settingsReturn = 'pause';
      this.show('settings');
    });
    this.click('btn-resume', () => this.onResume());
    this.click('btn-pause-restart', () => this.onRestart());
    this.click('btn-quit', () => this.onQuit());
    this.click('btn-again', () => this.onRestart());
    this.click('btn-over-menu', () => this.onQuit());

    this.click('btn-install', () => {
      const hint = document.getElementById('install-hint');
      if (!hint) return;
      this.installHintShown = !this.installHintShown;
      hint.classList.toggle('hidden', !this.installHintShown);
    });

    this.click('btn-reset-best', () => {
      this.best = 0;
      try {
        localStorage.setItem(BEST_KEY, '0');
      } catch (err) {
        /* ignore */
      }
      this.updateBestLine();
      this.onOpen();
    });

    // ── settings controls ──────────────────────────────────────
    const bindRange = (id, key, labelId, format) => {
      const el = document.getElementById(id);
      const label = labelId ? document.getElementById(labelId) : null;
      if (!el) return;
      el.addEventListener('input', () => {
        this.settings[key] = parseFloat(el.value);
        if (label) label.textContent = format(this.settings[key]);
        this.persist();
        this.apply();
      });
    };

    bindRange('set-sens', 'sensitivity', 'lbl-sens', (v) => v.toFixed(2));
    bindRange('set-ads', 'adsSensitivity', 'lbl-ads', (v) => v.toFixed(2));
    bindRange('set-vol', 'volume', 'lbl-vol', (v) => `${Math.round(v * 100)}%`);
    bindRange('set-fov', 'fov', 'lbl-fov', (v) => `${Math.round(v)}`);
    bindRange('set-shake', 'shake', null, (v) => `${v}`);

    const quality = document.getElementById('set-quality');
    if (quality) {
      quality.addEventListener('change', () => {
        this.settings.quality = quality.value;
        this.persist();
        this.apply();
      });
    }

    const fireMode = document.getElementById('set-firemode');
    if (fireMode) {
      fireMode.addEventListener('change', () => {
        this.settings.fireMode = fireMode.value;
        this.persist();
      });
    }

    const bindToggle = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => {
        this.settings[key] = el.checked;
        this.persist();
        this.apply();
      });
    };
    bindToggle('set-autosprint', 'autoSprint');
    bindToggle('set-autojump', 'autoJump');
    bindToggle('set-invert', 'invertY');
    bindToggle('set-fps', 'showFps');
    bindToggle('set-lefthand', 'leftHanded');
  }

  syncInputs() {
    const set = (id, value) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = !!value;
      else el.value = value;
    };
    set('set-sens', this.settings.sensitivity);
    set('set-ads', this.settings.adsSensitivity);
    set('set-vol', this.settings.volume);
    set('set-fov', this.settings.fov);
    set('set-shake', this.settings.shake);
    set('set-quality', this.settings.quality);
    set('set-firemode', this.settings.fireMode);
    set('set-autosprint', this.settings.autoSprint);
    set('set-autojump', this.settings.autoJump);
    set('set-invert', this.settings.invertY);
    set('set-fps', this.settings.showFps);
    set('set-lefthand', this.settings.leftHanded);

    const labels = {
      'lbl-sens': this.settings.sensitivity.toFixed(2),
      'lbl-ads': this.settings.adsSensitivity.toFixed(2),
      'lbl-vol': `${Math.round(this.settings.volume * 100)}%`,
      'lbl-fov': `${Math.round(this.settings.fov)}`
    };
    for (const [id, text] of Object.entries(labels)) {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    }
  }

  persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch (err) {
      /* ignore */
    }
  }

  apply() {
    document.body.classList.toggle('lefthand', !!this.settings.leftHanded);
    if (this.audio) this.audio.setVolume(this.settings.volume);
    if (this.display) {
      this.display.setQuality(this.settings.quality);
      this.display.setFov(this.settings.fov);
    }
  }

  // ── navigation ──────────────────────────────────────────────

  show(name) {
    this.current = name;
    for (const [key, el] of Object.entries(this.screens)) {
      if (!el) continue;
      el.classList.toggle('hidden', key !== name);
    }
    document.getElementById('hud').classList.toggle('hidden', name !== 'hud');
    void this.onOpen;
    if (name !== 'hud' && name !== 'load' && this.onOpen) this.onOpen(name);
  }

  showHud() {
    this.show('hud');
  }

  showGameOver(stats) {
    const set = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    set('over-score', stats.score.toLocaleString('en-US'));
    set('over-wave', `${stats.wave}`);
    set('over-kills', `${stats.kills}`);
    set('over-heads', `${stats.headshots}`);
    set('over-acc', `${stats.accuracy}%`);
    set('over-best', this.writeBest(stats.score).toLocaleString('en-US'));
    set(
      'over-sub',
      stats.isBest
        ? 'NEW COMPOUND RECORD'
        : `THE COMPOUND FELL AT WAVE ${stats.wave}`
    );
    set('over-note', stats.note || 'KEEP MOVING. RELOAD BEHIND COVER.');
    this.show('over');
  }

  showPause(stats) {
    const el = document.getElementById('pause-sub');
    if (el) {
      el.textContent = `WAVE ${stats.wave} · ${stats.kills} KILLS · ${stats.score.toLocaleString('en-US')} PTS`;
    }
    this.show('pause');
  }

  setLoading(progress, label) {
    const fill = document.getElementById('load-fill');
    const line = document.getElementById('load-line');
    if (fill) fill.style.width = `${Math.round(Math.min(1, progress) * 100)}%`;
    if (line && label) line.textContent = label;
  }
}
