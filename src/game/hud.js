import { clamp, lerp } from '../core/math.js';

const LABELS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

/**
 * DOM heads-up display: health, ammo, crosshair, hit markers, score, wave,
 * compass, kill feed and damage direction. Updated from cached elements and only
 * when a value actually changed, so it costs almost nothing per frame.
 */
export class Hud {
  constructor(doc = document) {
    const $ = (id) => doc.getElementById(id);
    this.root = $('hud');
    this.healthFill = $('health-fill');
    this.healthValue = $('health-value');
    this.staminaFill = $('stamina-fill');
    this.ammoMag = $('ammo-mag');
    this.ammoReserve = $('ammo-reserve');
    this.weaponName = $('weapon-name');
    this.reloadHint = $('reload-hint');
    this.crosshair = $('crosshair');
    this.hitmarkerEl = $('hitmarker');
    this.scoreValue = $('score-value');
    this.waveLabel = $('wave-label');
    this.waveEnemies = $('wave-enemies');
    this.bannerEl = $('banner');
    this.bannerMain = $('banner-main');
    this.bannerSub = $('banner-sub');
    this.killfeed = $('killfeed');
    this.vignette = $('damage-vignette');
    this.damageArrow = $('damage-arrow');
    this.adsScope = $('ads-scope');
    this.fpsEl = $('fps');

    this.lastHealth = -1;
    this.lastStamina = -1;
    this.lastMag = -1;
    this.lastReserve = -1;
    this.lastScore = -1;
    this.lastWave = -1;
    this.lastHostiles = -1;
    this.lastSpread = -1;
    this.lastCompass = -999;

    this.hitmarkerTimer = 0;
    this.bannerTimer = 0;
    this.damageTimer = 0;
    this.damageAngle = 0;
    this.damagerYaw = 0;
    this.reloadDuration = 0;
    this.reloadElapsed = 0;
    this.reloading = false;
    this.feed = [];
    this.time = 0;

    this.buildCompass();
    this.setVisible(false);
  }

  setVisible(on) {
    this.root.classList.toggle('hidden', !on);
  }

  buildCompass() {
    const strip = document.getElementById('compass-strip');
    if (!strip) return;
    strip.innerHTML = '';
    const frag = document.createDocumentFragment();
    // three copies so the strip never runs out at the wrap point
    for (let copy = 0; copy < 3; copy++) {
      for (let d = 0; d < 360; d += 10) {
        const tick = document.createElement('i');
        tick.className = 'tick' + (LABELS[d] ? ' major' : '');
        tick.textContent = LABELS[d] || (d % 30 === 0 ? `${d}` : '');
        tick.style.left = `${(copy * 720 + d * 2)}px`;
        tick.style.position = 'absolute';
        frag.appendChild(tick);
      }
    }
    strip.appendChild(frag);
    this.compassStrip = strip;
    this.compassWindow = strip.parentElement;
  }

  setHealth(value, max) {
    const v = Math.round(value);
    if (v === this.lastHealth) return;
    this.lastHealth = v;
    const pct = clamp((value / max) * 100, 0, 100);
    this.healthFill.style.width = `${pct}%`;
    this.healthFill.classList.toggle('low', pct < 35);
    this.healthValue.textContent = `${v}`;
    this.healthValue.classList.toggle('low', pct < 35);
  }

  setStamina(value) {
    const v = Math.round(value);
    if (v === this.lastStamina) return;
    this.lastStamina = v;
    this.staminaFill.style.width = `${clamp(v, 0, 100)}%`;
  }

  updateAmmo(weapon, reloading) {
    if (!weapon) return;
    if (this.lastMag !== weapon.mag) {
      this.lastMag = weapon.mag;
      this.ammoMag.textContent = `${weapon.mag}`;
      this.ammoMag.classList.toggle('empty', weapon.mag === 0);
    }
    if (this.lastReserve !== weapon.reserve) {
      this.lastReserve = weapon.reserve;
      this.ammoReserve.textContent = `${weapon.reserve}`;
    }
    const hint = reloading ? true : weapon.mag === 0 && weapon.reserve > 0;
    this.reloadHint.classList.toggle('hidden', !hint);
    if (!reloading) this.reloadHint.textContent = 'RELOAD';
  }

  setWeaponName(name) {
    this.weaponName.textContent = name;
  }

  setReloading(on, duration) {
    this.reloading = on;
    this.reloadDuration = duration;
    this.reloadElapsed = 0;
    this.reloadHint.classList.toggle('hidden', !on);
    if (on) this.reloadHint.textContent = 'RELOADING';
  }

  setWave(n, hostiles) {
    if (n !== this.lastWave) {
      this.lastWave = n;
      this.waveLabel.textContent = `WAVE ${String(n).padStart(2, '0')}`;
    }
    if (hostiles !== this.lastHostiles) {
      this.lastHostiles = hostiles;
      this.waveEnemies.textContent = `HOSTILES ${hostiles}`;
    }
  }

  setScore(n) {
    if (n === this.lastScore) return;
    this.lastScore = n;
    this.scoreValue.textContent = `${n}`;
  }

  setCrosshair(spreadPx, ads) {
    const s = Math.round(spreadPx);
    if (s !== this.lastSpread) {
      this.lastSpread = s;
      this.crosshair.style.setProperty('--spread', `${s}px`);
    }
    this.crosshair.style.opacity = ads > 0.75 ? '0.15' : '1';
    this.adsScope.classList.toggle('on', ads > 0.7);
  }

  setCompass(yaw) {
    const heading = ((-yaw * 180) / Math.PI + 360 * 4) % 360;
    if (Math.abs(heading - this.lastCompass) < 0.35) return;
    this.lastCompass = heading;
    if (!this.compassStrip) return;
    const win = this.compassWindow ? this.compassWindow.clientWidth : 200;
    const x = win / 2 - heading * 2 - 720 - 10;
    this.compassStrip.style.transform = `translateX(${x.toFixed(1)}px)`;
  }

  hitmarker(head = false) {
    this.hitmarkerEl.classList.remove('on');
    this.hitmarkerEl.classList.toggle('head', head);
    // restart the animation
    void this.hitmarkerEl.offsetWidth;
    this.hitmarkerEl.classList.add('on');
    this.hitmarkerTimer = 0.2;
  }

  killFeed(text, head = false) {
    const el = document.createElement('div');
    el.className = `kf${head ? ' head' : ''}`;
    el.textContent = text;
    this.killfeed.appendChild(el);
    this.feed.push({ el, life: 4 });
    while (this.feed.length > 5) {
      const old = this.feed.shift();
      old.el.remove();
    }
  }

  banner(main, sub, duration = 2.4) {
    this.bannerMain.textContent = main;
    this.bannerSub.textContent = sub || '';
    this.bannerEl.classList.add('show');
    this.bannerTimer = duration;
  }

  damageFrom(worldAngle, yaw) {
    this.damageAngle = worldAngle;
    this.damagerYaw = yaw;
    this.damageTimer = 0.7;
    this.damageArrow.classList.remove('on');
    void this.damageArrow.offsetWidth;
    const relative = worldAngle - (yaw + Math.PI);
    this.damageArrow.style.transform = `rotate(${-relative}rad)`;
    this.damageArrow.classList.add('on');
  }

  flashDamage(amount) {
    const v = clamp(amount / 26, 0.15, 0.85);
    this.vignette.style.opacity = `${v}`;
    clearTimeout(this._vignetteTimeout);
    this._vignetteTimeout = setTimeout(() => {
      this.vignette.style.opacity = '0';
    }, 130);
  }

  setFps(text, show) {
    this.fpsEl.textContent = show ? text : '';
  }

  update(dt, state) {
    this.time += dt;
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.hitmarkerEl.classList.remove('on');
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.classList.remove('show');
    }
    if (this.reloading && this.reloadDuration > 0) {
      this.reloadElapsed += dt;
      const pct = clamp(this.reloadElapsed / this.reloadDuration, 0, 1);
      this.reloadHint.textContent = `RELOADING ${Math.round(pct * 100)}%`;
    }
    for (let i = this.feed.length - 1; i >= 0; i--) {
      const entry = this.feed[i];
      entry.life -= dt;
      if (entry.life < 0.6) entry.el.classList.add('out');
      if (entry.life <= 0) {
        entry.el.remove();
        this.feed.splice(i, 1);
      }
    }
    if (state) {
      this.setHealth(state.health, state.maxHealth);
      this.setStamina(state.stamina);
      this.setCrosshair(state.spread, state.ads);
      this.setCompass(state.yaw);
      this.updateAmmo(state.weapon, state.reloading);
    }
    void lerp;
  }
}
