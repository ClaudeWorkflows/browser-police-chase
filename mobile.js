// Hyper-realistic mobile landscape controls: sensor-fused gyro steering, virtual racing wheel,
// dynamic analog thumb slide, pressure-modulated pedals, swipe-to-nitro, haptics, and orientation UX.
const cl = (x, a, b) => Math.min(b, Math.max(a, x));
const STORE_KEY = 'bpc_mobile_v1';

/**
 * Computes screen-projected steering roll angle (radians, + right / - left) from W3C
 * DeviceOrientation Euler angles (beta, gamma) without gimbal lock or compass drift.
 */
export function projectTiltAngle(betaDeg, gammaDeg, screenAngle = 0) {
  const b = (betaDeg || 0) * Math.PI / 180;
  const g = (gammaDeg || 0) * Math.PI / 180;
  // World-up unit vector in device portrait coordinates (3rd row of Rx(beta) * Ry(gamma))
  const ux = -Math.cos(b) * Math.sin(g);
  const uy = Math.sin(b);
  const uz = Math.cos(b) * Math.cos(g);
  const a = (((screenAngle % 360) + 360) % 360);
  let sx = ux, sy = uy;
  if (a === 90) { sx = -uy; sy = ux; }
  else if (a === 270) { sx = uy; sy = -ux; }
  else if (a === 180) { sx = -ux; sy = -uy; }
  return Math.atan2(-sx, Math.hypot(sy, uz));
}

/**
 * Maps raw tilt angle (degrees) through deadzone and a progressive racing curve into [-1, 1].
 */
export function shapeSteeringAngle(angleDeg, deadzoneDeg, maxAngleDeg) {
  const abs = Math.abs(angleDeg);
  if (abs <= deadzoneDeg) return 0;
  const span = Math.max(6, maxAngleDeg - deadzoneDeg);
  const norm = cl((abs - deadzoneDeg) / span, 0, 1);
  // Linear + power blend: fine precision near center, brisk authority into tight hairpins
  const shaped = 0.32 * norm + 0.68 * Math.pow(norm, 1.75);
  return Math.sign(angleDeg) * shaped;
}

/**
 * Returns the current screen orientation angle in degrees (0, 90, 180, 270).
 */
export function getScreenAngle() {
  if (screen.orientation && typeof screen.orientation.angle === 'number') {
    return screen.orientation.angle;
  }
  if (typeof window.orientation === 'number') {
    return ((window.orientation % 360) + 360) % 360;
  }
  return innerWidth > innerHeight ? 90 : 0;
}

/**
 * Adaptive low-pass filter (1-Euro style): smooths micro hand tremor while keeping
 * snap counter-steering latency near zero.
 */
class AdaptiveFilter {
  constructor(minCutoff = 1.6, beta = 0.08) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.x = 0;
    this.dx = 0;
    this.init = false;
  }
  reset(v = 0) { this.x = v; this.dx = 0; this.init = false; }
  filter(val, dt) {
    const safeDt = cl(dt || 0.016, 0.002, 0.1);
    if (!this.init) { this.x = val; this.dx = 0; this.init = true; return val; }
    const alphaD = this._alpha(safeDt, 18);
    const rawDx = (val - this.x) / safeDt;
    this.dx += (rawDx - this.dx) * alphaD;
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    const alpha = this._alpha(safeDt, cutoff);
    this.x += (val - this.x) * alpha;
    return this.x;
  }
  _alpha(dt, cutoff) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
}

export class MobileControls {
  constructor(opts = {}) {
    this.onWake = opts.onWake || (() => {});
    this.onCamera = opts.onCamera || (() => {});
    this.onReset = opts.onReset || (() => {});
    this.onPauseChange = opts.onPauseChange || (() => {});
    this.onModeActivate = opts.onModeActivate || (() => {});

    const qs = typeof location !== 'undefined' ? (location.search + location.hash) : '';
    this.forceMobile = /mobile/i.test(qs);
    this.isCoarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.isTouchDevice = this.forceMobile || this.isCoarse || (navigator.maxTouchPoints || 0) > 0;

    this.prefs = this._loadPrefs();
    this.active = this.forceMobile || this.isCoarse;
    this.started = false;
    this.portraitBypass = false;
    this.paused = false;

    // Sensor / input runtime state
    this.gyroSupported = typeof DeviceOrientationEvent !== 'undefined';
    this.gyroPerm = typeof DeviceOrientationEvent?.requestPermission === 'function' ? 'prompt' : 'auto';
    this.gyroListening = false;
    this.gyroReady = false;
    this.gyroDataAt = 0;
    this.rawTiltDeg = 0;
    this.filteredTiltDeg = 0;
    this.zeroOffsetDeg = 0;
    this.tiltFilter = new AdaptiveFilter(1.9, 0.085);
    this._motionSign = 1;

    // Analog driving channels
    this.throttleTarget = 0;
    this.throttleVal = 0;
    this.brakeTarget = 0;
    this.brakeVal = 0;
    this.touchSteer = 0;
    this.wheelAngleDeg = 0;
    this.handbrake = false;
    this.nitroBtn = false;
    this.swipeNitro = false;
    this.slowBtn = false;
    this.lookBack = false;

    // Pointer tracking
    this.gasPtr = null;
    this.brakePtr = null;
    this.wheelPtr = null;
    this.wheelStart = null;
    this.slidePtr = null;
    this.slideOriginX = 0;
    this.holdPtrs = new Map();
    this._lastVibe = 0;
    this._prevGear = 1;
    this._wasDrifting = false;
    this._wasNitro = false;
    this._wakeLock = null;
    this._toastTimer = 0;
    this._resetArmed = 0;
    this._lastSensorTime = performance.now();

    this._cacheDom();
    this._bindEvents();
    this._applyBodyClasses();
    this._applyPrefUI();
    this.updateLayout();
  }

  _loadPrefs() {
    const def = { mode: 'gyro', sens: 32, deadzone: 2.5, autoGas: false, haptics: true };
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return { ...def, ...JSON.parse(raw) };
    } catch {}
    return def;
  }

  _savePrefs() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.prefs)); } catch {}
  }

  _cacheDom() {
    const $ = id => document.getElementById(id);
    this.el = {
      root: document.documentElement,
      kb: $('kb'),
      hud: $('hud'),
      mstart: $('mstart'),
      startBtn: $('mstart-go'),
      modeChips: [...document.querySelectorAll('[data-cmode]')],
      rotateGate: $('rotate-gate'),
      rotateFsBtn: $('rotate-fs'),
      rotateSkipBtn: $('rotate-skip'),
      deck: $('mctrl'),
      toast: $('mtoast'),
      // Top utility strip & gyro horizon
      camBtn: $('m-cam'),
      rearBtn: $('m-rear'),
      calBtn: $('m-cal'),
      fsBtn: $('m-fs'),
      rstBtn: $('m-rst'),
      setBtn: $('m-set'),
      gyroHud: $('gyro-hud'),
      gyroDot: $('gyro-dot'),
      gyroFill: $('gyro-fill'),
      // Left controls
      leftZone: $('m-left'),
      driftLeft: $('m-drift-l'),
      slowLeft: $('m-slow-l'),
      wheelWrap: $('m-wheel-wrap'),
      wheelDisc: $('m-wheel'),
      slidePad: $('m-slide-pad'),
      slideKnob: $('m-slide-knob'),
      slideFill: $('m-slide-fill'),
      // Right controls
      rightZone: $('m-right'),
      gasBtn: $('m-gas'),
      gasFill: $('m-gas-fill'),
      brakeBtn: $('m-brake'),
      brakeFill: $('m-brake-fill'),
      nitroBtn: $('m-nitro'),
      nitroBar: $('m-nitro-bar'),
      driftRight: $('m-drift-r'),
      slowRight: $('m-slow-r'),
      slowRing: $('m-slow-ring'),
      slowRingL: $('m-slow-ring-l'),
      // Settings popover
      sheet: $('m-sheet'),
      sheetClose: $('m-sheet-close'),
      sensRange: $('m-sens'),
      sensVal: $('m-sens-val'),
      dzRange: $('m-dz'),
      dzVal: $('m-dz-val'),
      autoGasChk: $('m-autogas'),
      hapticsChk: $('m-haptics'),
      calSheetBtn: $('m-sheet-cal'),
      rstSheetBtn: $('m-sheet-rst'),
      liveBar: $('m-live-bar'),
      liveText: $('m-live-text'),
      gyroSettingsGroup: $('m-gyro-group'),
    };
  }

  _bindEvents() {
    const { el } = this;
    const stopCtx = e => e.preventDefault();
    [el.deck, el.mstart, el.rotateGate].forEach(n => n?.addEventListener('contextmenu', stopCtx));

    // Activate mobile UI automatically on first touch anywhere if on a touch-capable device
    addEventListener('touchstart', () => {
      if (!this.active) {
        this.active = true;
        this._applyBodyClasses();
        this.updateLayout();
        this.onModeActivate();
      }
    }, { passive: true, capture: true });

    // If physical keyboard is used on a hybrid 2-in-1 device (not forced mobile), yield back cleanly
    addEventListener('keydown', e => {
      if (!this.forceMobile && this.active && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (/^(Key[WASDFCRB]|Arrow|Space|Shift)/.test(e.code)) {
          this.active = false;
          this.clearInputs();
          this._applyBodyClasses();
          this.updateLayout();
        }
      }
    });

    // Mode choice pills (shared across start overlay and settings sheet)
    el.modeChips.forEach(btn => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.cmode;
        this.setSteerMode(next, true);
      });
    });

    // Start overlay CTA (synchronous gesture token for iOS gyro + WebAudio + Fullscreen)
    el.startBtn?.addEventListener('click', () => this.startFromGesture());
    el.mstart?.addEventListener('pointerdown', e => {
      if (e.target === el.mstart) this.startFromGesture();
    });

    // Portrait rotate gate buttons
    el.rotateFsBtn?.addEventListener('click', () => this.enterLandscapeFullscreen());
    el.rotateSkipBtn?.addEventListener('click', () => {
      this.portraitBypass = true;
      this.updateLayout();
    });

    // Top HUD utility actions
    el.camBtn?.addEventListener('click', () => { this.vibrate(8); this.onCamera(); });
    el.calBtn?.addEventListener('click', () => this.recenterGyro(true));
    el.gyroHud?.addEventListener('click', () => this.recenterGyro(true));
    el.fsBtn?.addEventListener('click', () => this.toggleFullscreen());
    el.rstBtn?.addEventListener('click', () => this._handleQuickReset());

    // Look back (hold)
    this._bindHoldButton(el.rearBtn, v => { this.lookBack = v; }, 'rear');

    // Drift / Handbrake (both left-gyro-paddle and right-touch-button share logic safely)
    this._bindHoldButton(el.driftLeft, v => this._setHandbrake(v), 'drift-l');
    this._bindHoldButton(el.driftRight, v => this._setHandbrake(v), 'drift-r');

    // Slow-mo / Speedbreaker (hold)
    this._bindHoldButton(el.slowLeft, v => { this.slowBtn = v; }, 'slow-l');
    this._bindHoldButton(el.slowRight, v => { this.slowBtn = v; }, 'slow-r');

    // Nitro button (hold)
    this._bindHoldButton(el.nitroBtn, v => {
      this.nitroBtn = v;
      if (v) this.vibrate([16, 20, 26]);
    }, 'nitro');

    // Analog Gas Pedal (with vertical pressure modulation + swipe-up-to-Nitro)
    this._bindGasPedal();
    // Analog Brake Pedal
    this._bindBrakePedal();
    // Touch Steering Wheel
    this._bindWheel();
    // Dynamic Thumb Slide Steering Pad
    this._bindSlidePad();
    // Settings sheet + popover lifecycle
    this._bindSettings();

    // Global safety clears & responsive layout listeners
    addEventListener('resize', () => this.updateLayout(), { passive: true });
    addEventListener('orientationchange', () => setTimeout(() => this.updateLayout(), 60), { passive: true });
    screen.orientation?.addEventListener?.('change', () => this.updateLayout());
    addEventListener('blur', () => this.clearInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearInputs();
      else if (this.started && this.active && this.prefs.mode === 'gyro') this._requestWakeLock();
    });
  }

  _bindHoldButton(btn, onChange, key) {
    if (!btn) return;
    const activeIds = new Set();
    const set = down => {
      btn.classList.toggle('is-down', down);
      onChange(down);
    };
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      btn.setPointerCapture?.(e.pointerId);
      activeIds.add(e.pointerId);
      this.holdPtrs.set(key + ':' + e.pointerId, () => { activeIds.delete(e.pointerId); set(activeIds.size > 0); });
      if (activeIds.size === 1) { this.vibrate(7); set(true); }
    });
    const end = e => {
      if (!activeIds.has(e.pointerId)) return;
      activeIds.delete(e.pointerId);
      this.holdPtrs.delete(key + ':' + e.pointerId);
      if (activeIds.size === 0) set(false);
    };
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
    btn.addEventListener('lostpointercapture', end);
  }

  _bindGasPedal() {
    const btn = this.el.gasBtn;
    if (!btn) return;
    const update = clientY => {
      const r = btn.getBoundingClientRect();
      // Bottom of pedal = 38% feather throttle; middle-to-top = 100%; dragging above pedal top engages Nitro!
      const rel = (r.bottom - clientY) / Math.max(1, r.height);
      this.throttleTarget = cl(0.36 + rel * 0.78, 0.32, 1);
      const abovePx = r.top - clientY;
      const nextSwipeNitro = abovePx > 14;
      if (nextSwipeNitro && !this.swipeNitro) this.vibrate([16, 20, 26]);
      this.swipeNitro = nextSwipeNitro;
      btn.classList.toggle('is-nitro-drag', this.swipeNitro);
      this.el.nitroBtn?.classList.toggle('is-drag-lit', this.swipeNitro);
    };
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      btn.setPointerCapture?.(e.pointerId);
      this.gasPtr = e.pointerId;
      btn.classList.add('is-down');
      this.vibrate(8);
      update(e.clientY);
    });
    btn.addEventListener('pointermove', e => {
      if (e.pointerId !== this.gasPtr) return;
      update(e.clientY);
    });
    const end = e => {
      if (e.pointerId !== this.gasPtr) return;
      this.gasPtr = null;
      this.throttleTarget = 0;
      this.swipeNitro = false;
      btn.classList.remove('is-down', 'is-nitro-drag');
      this.el.nitroBtn?.classList.remove('is-drag-lit');
    };
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
    btn.addEventListener('lostpointercapture', end);
  }

  _bindBrakePedal() {
    const btn = this.el.brakeBtn;
    if (!btn) return;
    const update = clientY => {
      const r = btn.getBoundingClientRect();
      const rel = (r.bottom - clientY) / Math.max(1, r.height);
      this.brakeTarget = cl(0.45 + rel * 0.65, 0.4, 1);
    };
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      btn.setPointerCapture?.(e.pointerId);
      this.brakePtr = e.pointerId;
      btn.classList.add('is-down');
      this.vibrate(9);
      update(e.clientY);
    });
    btn.addEventListener('pointermove', e => {
      if (e.pointerId !== this.brakePtr) return;
      update(e.clientY);
    });
    const end = e => {
      if (e.pointerId !== this.brakePtr) return;
      this.brakePtr = null;
      this.brakeTarget = 0;
      btn.classList.remove('is-down');
    };
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
    btn.addEventListener('lostpointercapture', end);
  }

  _bindWheel() {
    const wrap = this.el.wheelWrap;
    if (!wrap) return;
    let prevNotch = 0;
    const update = (cx, cy) => {
      const r = wrap.getBoundingClientRect();
      const midX = r.left + r.width / 2;
      const midY = r.top + r.height / 2;
      const dx = cx - this.wheelStart.x;
      // Blend horizontal thumb pull and circular arc angle around wheel center for effortless control
      const a0 = Math.atan2(this.wheelStart.y - midY, this.wheelStart.x - midX);
      const a1 = Math.atan2(cy - midY, cx - midX);
      let dAng = a1 - a0;
      while (dAng > Math.PI) dAng -= Math.PI * 2;
      while (dAng < -Math.PI) dAng += Math.PI * 2;
      const distFromCenter = Math.hypot(cx - midX, cy - midY);
      const arcWeight = cl((distFromCenter - 16) / 36, 0, 0.55);
      const linearVal = cl(dx / (r.width * 0.44), -1, 1);
      const arcVal = cl(dAng / 1.35, -1, 1);
      const combined = cl(linearVal * (1 - arcWeight) + arcVal * arcWeight + (this.wheelStart.tapBias || 0), -1, 1);
      this.touchSteer = Math.abs(combined) < 0.04 ? 0 : combined;
      const notch = Math.sign(this.touchSteer);
      if (notch !== prevNotch && (notch === 0 || prevNotch === 0)) this.vibrate(5);
      prevNotch = notch;
    };
    wrap.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      wrap.setPointerCapture?.(e.pointerId);
      const r = wrap.getBoundingClientRect();
      const relX = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.5);
      // Instant slight steer if tapping cleanly on left/right rim outer third
      const tapBias = Math.abs(relX) > 0.42 ? Math.sign(relX) * 0.35 : 0;
      this.wheelPtr = e.pointerId;
      this.wheelStart = { x: e.clientX, y: e.clientY, tapBias };
      wrap.classList.add('is-active');
      update(e.clientX, e.clientY);
    });
    wrap.addEventListener('pointermove', e => {
      if (e.pointerId !== this.wheelPtr) return;
      update(e.clientX, e.clientY);
    });
    const end = e => {
      if (e.pointerId !== this.wheelPtr) return;
      this.wheelPtr = null;
      this.wheelStart = null;
      this.touchSteer = 0;
      prevNotch = 0;
      wrap.classList.remove('is-active');
    };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
    wrap.addEventListener('lostpointercapture', end);
  }

  _bindSlidePad() {
    const pad = this.el.slidePad;
    if (!pad) return;
    const update = clientX => {
      const r = pad.getBoundingClientRect();
      const span = Math.max(48, r.width * 0.36);
      const norm = cl((clientX - this.slideOriginX) / span, -1, 1);
      this.touchSteer = Math.abs(norm) < 0.04 ? 0 : norm;
    };
    pad.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      pad.setPointerCapture?.(e.pointerId);
      this.slidePtr = e.pointerId;
      // Floating origin where thumb lands, clamped gently inside pad edges
      const r = pad.getBoundingClientRect();
      this.slideOriginX = cl(e.clientX, r.left + r.width * 0.22, r.right - r.width * 0.22);
      pad.classList.add('is-active');
      this.vibrate(6);
      update(e.clientX);
    });
    pad.addEventListener('pointermove', e => {
      if (e.pointerId !== this.slidePtr) return;
      update(e.clientX);
    });
    const end = e => {
      if (e.pointerId !== this.slidePtr) return;
      this.slidePtr = null;
      this.touchSteer = 0;
      pad.classList.remove('is-active');
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    pad.addEventListener('lostpointercapture', end);
  }

  _bindSettings() {
    const { el } = this;
    const openSheet = () => {
      if (!el.sheet) return;
      this.setPaused(true);
      if (typeof el.sheet.showPopover === 'function') {
        try { el.sheet.showPopover(); } catch { el.sheet.classList.add('is-open'); }
      } else {
        el.sheet.classList.add('is-open');
      }
    };
    const closeSheet = () => {
      if (!el.sheet) return;
      if (typeof el.sheet.hidePopover === 'function') {
        try { if (el.sheet.matches(':popover-open')) el.sheet.hidePopover(); } catch {}
      }
      el.sheet.classList.remove('is-open');
      this.setPaused(false);
    };

    el.setBtn?.addEventListener('click', () => {
      const isOpen = el.sheet?.classList.contains('is-open') || el.sheet?.matches?.(':popover-open');
      if (isOpen) closeSheet(); else openSheet();
    });
    el.sheetClose?.addEventListener('click', closeSheet);
    el.sheet?.addEventListener('toggle', e => {
      const open = e.newState === 'open';
      this.setPaused(open);
    });

    el.sensRange?.addEventListener('input', () => {
      this.prefs.sens = Number(el.sensRange.value);
      this._savePrefs();
      this._applyPrefUI();
    });
    el.dzRange?.addEventListener('input', () => {
      this.prefs.deadzone = Number(el.dzRange.value);
      this._savePrefs();
      this._applyPrefUI();
    });
    el.autoGasChk?.addEventListener('change', () => {
      this.prefs.autoGas = el.autoGasChk.checked;
      this._savePrefs();
      this._applyPrefUI();
    });
    el.hapticsChk?.addEventListener('change', () => {
      this.prefs.haptics = el.hapticsChk.checked;
      this._savePrefs();
      if (this.prefs.haptics) this.vibrate(14);
    });
    el.calSheetBtn?.addEventListener('click', () => this.recenterGyro(true));
    el.rstSheetBtn?.addEventListener('click', () => {
      closeSheet();
      this.clearInputs();
      this.onReset();
      this.toast('Chase restarted');
    });
  }

  _setHandbrake(down) {
    this.handbrake = down;
    this.el.driftLeft?.classList.toggle('is-down', down);
    this.el.driftRight?.classList.toggle('is-down', down);
  }

  _handleQuickReset() {
    const now = performance.now();
    if (now < this._resetArmed) {
      this._resetArmed = 0;
      this.el.rstBtn?.classList.remove('is-armed');
      this.clearInputs();
      this.vibrate([12, 24, 16]);
      this.onReset();
      this.toast('Chase restarted');
    } else {
      this._resetArmed = now + 2200;
      this.el.rstBtn?.classList.add('is-armed');
      this.vibrate(7);
      this.toast('Tap Reset again to restart');
      setTimeout(() => {
        if (performance.now() >= this._resetArmed) this.el.rstBtn?.classList.remove('is-armed');
      }, 2250);
    }
  }

  setPaused(p) {
    if (this.paused === p) return;
    this.paused = p;
    if (p) this.clearInputs();
    this.onPauseChange(p);
  }

  clearInputs() {
    this.throttleTarget = 0;
    this.throttleVal = 0;
    this.brakeTarget = 0;
    this.brakeVal = 0;
    this.touchSteer = 0;
    this.handbrake = false;
    this.nitroBtn = false;
    this.swipeNitro = false;
    this.slowBtn = false;
    this.lookBack = false;
    this.gasPtr = this.brakePtr = this.wheelPtr = this.slidePtr = null;
    for (const fn of this.holdPtrs.values()) fn();
    this.holdPtrs.clear();
    document.querySelectorAll('.is-down,.is-active,.is-nitro-drag,.is-drag-lit').forEach(n =>
      n.classList.remove('is-down', 'is-active', 'is-nitro-drag', 'is-drag-lit'));
  }

  /**
   * Synchronous user-gesture entry point when tapping "TAP TO DRIVE" on mobile.
   * Requests iOS gyro permission synchronously before any async fullscreen calls.
   */
  startFromGesture() {
    this.active = true;
    this.started = true;
    this._applyBodyClasses();
    this.vibrate(14);

    // 1) Synchronously trigger iOS DeviceOrientation permission inside user gesture!
    let permPromise = null;
    if (this.prefs.mode === 'gyro' && this.gyroSupported) {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        try { permPromise = DeviceOrientationEvent.requestPermission(); } catch {}
      }
      if (typeof DeviceMotionEvent?.requestPermission === 'function') {
        try { DeviceMotionEvent.requestPermission().catch(() => {}); } catch {}
      }
    }

    // 2) Wake game + audio immediately
    this.onWake();

    // 3) Request landscape fullscreen + screen wake lock
    this.enterLandscapeFullscreen();
    if (this.prefs.mode === 'gyro') this._requestWakeLock();

    // 4) Finalize gyro listener attachment
    if (this.prefs.mode === 'gyro') {
      if (permPromise) {
        permPromise.then(res => {
          this.gyroPerm = res;
          if (res === 'granted') {
            this._attachGyroListeners();
            this.toast('Gyro active — tilt to steer');
          } else {
            this.setSteerMode('wheel', false);
            this.toast('Gyro denied — switched to Touch Wheel');
          }
        }).catch(() => {
          this.setSteerMode('wheel', false);
          this.toast('Gyro unavailable — switched to Touch Wheel');
        });
      } else {
        this._attachGyroListeners();
      }
    }
    this.updateLayout();
  }

  async setSteerMode(mode, fromGesture = false) {
    if (!['gyro', 'wheel', 'slide'].includes(mode)) return;
    this.prefs.mode = mode;
    this._savePrefs();
    this._applyPrefUI();
    this.clearInputs();

    if (mode === 'gyro') {
      if (!this.gyroSupported) {
        this.prefs.mode = 'wheel';
        this._savePrefs();
        this._applyPrefUI();
        this.toast('Gyroscope not supported on this device');
        return;
      }
      if (fromGesture && typeof DeviceOrientationEvent.requestPermission === 'function' && this.gyroPerm !== 'granted') {
        try {
          const res = await DeviceOrientationEvent.requestPermission();
          this.gyroPerm = res;
          if (res !== 'granted') {
            this.prefs.mode = 'wheel';
            this._savePrefs();
            this._applyPrefUI();
            this.toast('Gyro permission needed in browser settings');
            return;
          }
        } catch {
          this.prefs.mode = 'wheel';
          this._savePrefs();
          this._applyPrefUI();
          this.toast('Gyro unavailable — using Touch Wheel');
          return;
        }
      }
      if (this.started) {
        this._attachGyroListeners();
        this._requestWakeLock();
      }
      this.toast('Gyro Tilt Steering');
    } else {
      this.toast(mode === 'wheel' ? 'Touch Racing Wheel' : 'Analog Thumb Slide');
    }
  }

  _attachGyroListeners() {
    if (this.gyroListening) return;
    this.gyroListening = true;
    const onOrient = e => {
      if (e.beta == null || e.gamma == null) return;
      const now = performance.now();
      const dt = (now - this._lastSensorTime) / 1000;
      this._lastSensorTime = now;
      this.gyroReady = true;
      this.gyroDataAt = now;
      const rad = projectTiltAngle(e.beta, e.gamma, getScreenAngle());
      this.rawTiltDeg = rad * 180 / Math.PI;
      this.filteredTiltDeg = this.tiltFilter.filter(this.rawTiltDeg, dt);
    };
    addEventListener('deviceorientation', onOrient, { passive: true });

    // Watchdog: if deviceorientation delivers no readings (e.g. desktop or blocked sensor), fall back gracefully
    setTimeout(() => {
      if (this.started && this.prefs.mode === 'gyro' && !this.gyroReady) {
        this._attachMotionFallback();
      }
    }, 1100);
  }

  _attachMotionFallback() {
    if (this.gyroReady) return;
    let samples = 0;
    const onMotion = e => {
      const a = e.accelerationIncludingGravity;
      if (!a || (a.x == null && a.y == null)) return;
      if (samples === 0 && a.z != null && a.z < -2) this._motionSign = -1;
      samples++;
      const now = performance.now();
      const dt = (now - this._lastSensorTime) / 1000;
      this._lastSensorTime = now;
      this.gyroReady = true;
      this.gyroDataAt = now;
      const s = this._motionSign;
      const ux = (a.x || 0) * s, uy = (a.y || 0) * s, uz = (a.z || 0) * s;
      const ang = getScreenAngle();
      let sx = ux, sy = uy;
      if (ang === 90) { sx = -uy; sy = ux; }
      else if (ang === 270) { sx = uy; sy = -ux; }
      else if (ang === 180) { sx = -ux; sy = -uy; }
      this.rawTiltDeg = Math.atan2(-sx, Math.hypot(sy, uz)) * 180 / Math.PI;
      this.filteredTiltDeg = this.tiltFilter.filter(this.rawTiltDeg, dt);
    };
    addEventListener('devicemotion', onMotion, { passive: true });

    setTimeout(() => {
      if (this.started && this.prefs.mode === 'gyro' && !this.gyroReady) {
        this.prefs.mode = 'wheel';
        this._savePrefs();
        this._applyPrefUI();
        this.toast('No gyro sensor detected — using Touch Wheel');
      }
    }, 900);
  }

  recenterGyro(notify = false) {
    // Clamp zero offset so an extreme accidental tilt can't lock steering off-axis
    this.zeroOffsetDeg = cl(this.filteredTiltDeg, -36, 36);
    this.vibrate(10);
    if (notify) this.toast('Gyro centered');
  }

  async enterLandscapeFullscreen() {
    try {
      const root = document.documentElement;
      if (!document.fullscreenElement && root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch {}
    try {
      if (screen.orientation?.lock) {
        await screen.orientation.lock('landscape');
      }
    } catch {}
    this.updateLayout();
  }

  async toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await this.enterLandscapeFullscreen();
    } catch {}
  }

  async _requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !this._wakeLock) {
        this._wakeLock = await navigator.wakeLock.request('screen');
        this._wakeLock.addEventListener?.('release', () => { this._wakeLock = null; });
      }
    } catch {}
  }

  vibrate(pattern) {
    if (!this.prefs.haptics || typeof navigator.vibrate !== 'function') return;
    const now = performance.now();
    if (typeof pattern === 'number' && now - this._lastVibe < 35) return;
    this._lastVibe = now;
    try { navigator.vibrate(pattern); } catch {}
  }

  onCrash(intensity) {
    if (!this.active || !this.started) return;
    const ms = Math.round(cl(intensity * 65, 16, 85));
    this.vibrate(ms);
  }

  toast(msg) {
    const t = this.el.toast;
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-shown');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('is-shown'), 2100);
  }

  _applyBodyClasses() {
    const r = this.el.root;
    r.classList.toggle('touch-ui', this.active);
    r.classList.toggle('m-started', this.started);
    if (this.active) this.el.kb?.classList.add('off');
  }

  _applyPrefUI() {
    const { el, prefs } = this;
    el.root.dataset.cmode = prefs.mode;
    el.root.classList.toggle('m-autogas', !!prefs.autoGas);
    el.modeChips.forEach(b => {
      const on = b.dataset.cmode === prefs.mode;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (el.sensRange) el.sensRange.value = String(prefs.sens);
    if (el.sensVal) el.sensVal.textContent = `${prefs.sens}°`;
    if (el.dzRange) el.dzRange.value = String(prefs.deadzone);
    if (el.dzVal) el.dzVal.textContent = `${prefs.deadzone.toFixed(1)}°`;
    if (el.autoGasChk) el.autoGasChk.checked = !!prefs.autoGas;
    if (el.hapticsChk) el.hapticsChk.checked = !!prefs.haptics;
    if (el.gyroSettingsGroup) el.gyroSettingsGroup.hidden = prefs.mode !== 'gyro';
  }

  updateLayout() {
    const r = this.el.root;
    const w = innerWidth, h = innerHeight;
    const portrait = h > w * 1.04;
    r.classList.toggle('m-portrait', portrait);
    r.classList.toggle('m-landscape', !portrait);

    // Gate active play / start screen with landscape prompt if phone is upright (unless skipped)
    const showGate = this.active && portrait && !this.portraitBypass;
    if (this.el.rotateGate) this.el.rotateGate.hidden = !showGate;

    // Pause active simulation automatically if rotated back to portrait when gate is visible
    if (this.started && this.active) {
      const sheetOpen = this.el.sheet?.classList.contains('is-open') || this.el.sheet?.matches?.(':popover-open');
      this.setPaused(showGate || !!sheetOpen);
    }

    // Show start screen until tapped on mobile; hide desktop keyboard hint when mobile UI is active
    if (this.el.mstart) this.el.mstart.hidden = !this.active || this.started || showGate;
    if (this.el.deck) this.el.deck.hidden = !this.active || !this.started || showGate;

    // Compute clean responsive HUD scales for mobile landscape without clipping thumb zones
    if (this.active) {
      const hs = cl(Math.min(w / 1280, h / 580), 0.44, 0.90);
      const hsDial = cl(Math.min(w / 1180, h / 530), 0.48, 0.92);
      const cs = cl(Math.min(w / 1000, h / 460), 0.64, 1.0);
      r.style.setProperty('--hud-s', hs.toFixed(3));
      r.style.setProperty('--hud-dial-s', hsDial.toFixed(3));
      r.style.setProperty('--ctrl-s', cs.toFixed(3));
    }
  }

  /**
   * Computes current analog driving inputs & updates visual gauges/haptics for this frame.
   */
  step(dt, state) {
    if (!this.active || !this.started || this.paused) {
      return { active: false, throttle: 0, brake: 0, steer: 0, hand: false, nitro: false, slow: false, lookBack: false };
    }

    // Smooth pedal rise (~90ms to full throttle) for realistic foot progression; instant release
    const gasTarget = this.prefs.autoGas && this.brakeTarget === 0 && !this.handbrake
      ? 1
      : this.throttleTarget;
    if (gasTarget > this.throttleVal) this.throttleVal = Math.min(gasTarget, this.throttleVal + dt * 11);
    else this.throttleVal = Math.max(gasTarget, this.throttleVal - dt * 22);

    if (this.brakeTarget > this.brakeVal) this.brakeVal = Math.min(this.brakeTarget, this.brakeVal + dt * 14);
    else this.brakeVal = Math.max(this.brakeTarget, this.brakeVal - dt * 26);

    // Steering source
    let steer = 0;
    if (this.prefs.mode === 'gyro' && this.gyroReady) {
      const deltaDeg = this.filteredTiltDeg - this.zeroOffsetDeg;
      steer = shapeSteeringAngle(deltaDeg, this.prefs.deadzone, this.prefs.sens);
    } else {
      steer = this.touchSteer;
    }

    const nitroWanted = this.nitroBtn || this.swipeNitro;
    const nitroActive = nitroWanted && (state?.nitro ?? 1) > 0.02;

    // Visual sync on controls (compositor transforms & lightweight CSS custom props)
    this._syncVisuals(dt, steer, nitroActive, state);

    return {
      active: true,
      throttle: cl(this.throttleVal, 0, 1),
      brake: cl(this.brakeVal, 0, 1),
      steer: cl(steer, -1, 1),
      hand: this.handbrake,
      nitro: nitroActive,
      slow: this.slowBtn,
      lookBack: this.lookBack,
    };
  }

  _syncVisuals(dt, steer, nitroActive, s) {
    const { el } = this;
    if (el.gasFill) el.gasFill.style.transform = `scaleY(${this.throttleVal.toFixed(3)})`;
    if (el.brakeFill) el.brakeFill.style.transform = `scaleY(${this.brakeVal.toFixed(3)})`;

    if (el.nitroBar && s) {
      el.nitroBar.style.transform = `scaleX(${cl(s.nitro, 0, 1).toFixed(3)})`;
      el.nitroBtn?.classList.toggle('is-burning', !!nitroActive && this.throttleVal > 0.3);
      el.nitroBtn?.classList.toggle('is-empty', s.nitro <= 0.03);
    }

    if (s) {
      const pct = `${(cl(s.slowE, 0, 1) * 100).toFixed(1)}%`;
      el.slowRing?.style.setProperty('--p', pct);
      el.slowRingL?.style.setProperty('--p', pct);
      el.slowRight?.classList.toggle('is-empty', s.slowE <= 0.03);
      el.slowLeft?.classList.toggle('is-empty', s.slowE <= 0.03);

      // Subtle tactile feedback on upshifts and drift initiation
      if (s.gear > this._prevGear && this.throttleVal > 0.4 && s.speed > 25) this.vibrate(7);
      this._prevGear = s.gear;
      const drifting = s.drift > 0.24 && s.speed > 28;
      if (drifting && !this._wasDrifting) this.vibrate(6);
      this._wasDrifting = drifting;
    }

    // Gyro live horizon dot & arc
    if (this.prefs.mode === 'gyro' && el.gyroDot && el.gyroFill) {
      el.gyroDot.style.transform = `translate3d(${(steer * 54).toFixed(1)}px, 0, 0)`;
      el.gyroFill.style.transform = `scaleX(${steer.toFixed(3)})`;
      el.gyroHud?.classList.toggle('is-center', steer === 0);
    }

    // Settings live gyro calibration meter
    if (this.paused && el.liveBar && el.liveText) {
      const delta = this.filteredTiltDeg - this.zeroOffsetDeg;
      const st = shapeSteeringAngle(delta, this.prefs.deadzone, this.prefs.sens);
      el.liveBar.style.transform = `translate3d(${(st * 64).toFixed(1)}px, 0, 0)`;
      el.liveText.textContent = `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}°`;
    }

    // Virtual steering wheel smooth spring return
    const targetWheel = steer * 118;
    const rate = this.wheelPtr != null ? 24 : 13;
    this.wheelAngleDeg += (targetWheel - this.wheelAngleDeg) * Math.min(1, dt * rate);
    if (el.wheelDisc) {
      el.wheelDisc.style.transform = `rotate(${this.wheelAngleDeg.toFixed(1)}deg)`;
    }

    // Analog thumb slide reticle
    if (el.slideKnob && el.slideFill) {
      el.slideKnob.style.transform = `translate3d(${(steer * 56).toFixed(1)}px, 0, 0)`;
      el.slideFill.style.transform = `scaleX(${steer.toFixed(3)})`;
    }
  }
}
