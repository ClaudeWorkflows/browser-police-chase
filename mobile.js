// Phone and tablet controls. Steer anywhere on one half of the screen, look around on the other half,
// and put every button where your own thumbs want it. Also: tilt steering, vibration, screen rotation.
const cl = (x, a, b) => Math.min(b, Math.max(a, x));
const STORE_KEY = 'bpc_mobile_v2';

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

const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
// Every button: size (on a 390 px high screen), name, icon.
const CTL = {
  gas: { d: 84, n: 'Gas', i: '<rect x="7" y="3" width="10" height="18" rx="3"/><path d="M10 8h4M10 12h4M10 16h4"/>' },
  brake: { d: 64, n: 'Brake', i: '<rect x="3.500" y="6" width="17" height="12" rx="3"/><path d="M8 10v4M12 10v4M16 10v4"/>' },
  nitro: { d: 62, n: 'Nitro', i: '<path d="M12.500 3c.6 3.900 4.500 5.600 4.500 10.400a5 5 0 0 1-10 0c0-2.200 1.200-3.700 1.900-5.200.9.700 1.500 1.500 1.700 2.400C12 9 12.800 6 12.500 3z"/>' },
  drift: { d: 58, n: 'Drift', i: '<path d="M4 20C4 12.500 8 9 15.500 9M11.500 4.500 16 9l-4.500 4.500M10 20c0-3 1.700-5 5-5"/>' },
  slow: { d: 48, n: 'Slow', i: '<path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/>' },
  rear: { d: 44, n: 'Rear', i: '<path d="M9 14 4 9l5-5M4 9h9.500a5.500 5.500 0 0 1 0 11H11"/>' },
  cam: { d: 40, n: 'Camera', i: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>' },
  left: { d: 80, n: 'Left', i: '<path d="M15 5l-7 7 7 7"/>' },
  right: { d: 80, n: 'Right', i: '<path d="M9 5l7 7-7 7"/>' },
  steer: { d: 124, n: 'Steering', i: '' },
  pause: { d: 42, n: 'Pause', i: '', el: 'm-pause' },
};
// The rest of the screen can be moved too: [element, its own width and height, shrunk by this much on a phone]
const HUD = {
  dial: { n: 'Speedometer', el: 'dial', w: 250, h: 232, k: .42 },
  map: { n: 'Small map', el: 'mapwrap', w: 236, h: 236, k: .50 },
  pol: { n: 'Police bar', el: 'pol', w: 340, h: 92, k: .56 },
  money: { n: 'Money', el: 'money', w: 150, h: 62, k: .58 },
};
const HUD_AT = { dial: ['l', 190, 't', 56], map: ['l', 68, 't', 67], pol: ['c', 0, 't', 34], money: ['r', 150, 't', 28], pause: ['r', 28, 't', 28] };
const nameOf = id => (CTL[id] || HUD[id]).n;
// Which buttons each way of steering uses.
const USES = {
  stick: ['steer', 'gas', 'brake', 'nitro', 'drift', 'slow', 'rear', 'cam'],
  wheel: ['steer', 'gas', 'brake', 'nitro', 'drift', 'slow', 'rear', 'cam'],
  arrows: ['left', 'right', 'gas', 'brake', 'nitro', 'drift', 'slow', 'rear', 'cam'],
  gyro: ['gas', 'brake', 'nitro', 'drift', 'slow', 'rear', 'cam'],
};
export const STEER = { stick: 'Thumb stick', wheel: 'Steering wheel', arrows: 'Arrows', gyro: 'Tilt phone' };
// Middle of a thing: [side ('c' is the middle of the screen), distance from it, 't' or 'b', distance from it, size]
const RIGHT = { gas: ['r', 62, 'b', 60], nitro: ['r', 56, 'b', 146], drift: ['r', 136, 'b', 116], brake: ['r', 148, 'b', 44], slow: ['r', 118, 'b', 182], rear: ['r', 206, 'b', 86], cam: ['r', 78, 't', 28] };
const LEFT = { steer: ['l', 104, 'b', 88], left: ['l', 56, 'b', 64], right: ['l', 150, 'b', 64] };
const TILT = { brake: ['l', 58, 'b', 58], drift: ['l', 134, 'b', 46], slow: ['l', 50, 'b', 134], rear: ['r', 154, 'b', 46] };
const flip = m => Object.fromEntries(Object.entries(m).map(([k, a]) => [k, k === 'cam' ? a : [a[0] === 'l' ? 'r' : 'l', a[1], a[2], a[3]]]));
export const PRESETS = {
  right: { n: 'Right hand', f: mode => ({ ...RIGHT, ...LEFT, ...(mode === 'gyro' ? TILT : {}) }) },
  left: { n: 'Left hand', f: mode => { const m = flip({ ...RIGHT, ...LEFT, ...(mode === 'gyro' ? TILT : {}) }); if (mode === 'arrows') { m.left = ['r', 150, 'b', 64]; m.right = ['r', 56, 'b', 64]; } return m; } },
  four: { n: 'Four fingers', f: mode => ({ ...RIGHT, ...LEFT, ...(mode === 'gyro' ? TILT : {}), nitro: ['r', 52, 't', 96], drift: ['l', 56, 'b', 186], slow: ['l', 126, 'b', 192], brake: ['r', 142, 'b', 56], rear: ['r', 128, 'b', 126] }) },
};

export class MobileControls {
  constructor(opts = {}) {
    for (const k of ['onWake', 'onCamera', 'onPause', 'onMap', 'onPauseChange', 'onModeActivate', 'onModeChange', 'onLayout', 'onEdit', 'onEditDone']) this[k] = opts[k] || (() => {});
    const qs = location.search + location.hash;
    this.forceMobile = /mobile/i.test(qs);
    this.isCoarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.isTouchDevice = this.forceMobile || this.isCoarse || (navigator.maxTouchPoints || 0) > 0;
    this.gyroSupported = typeof DeviceOrientationEvent !== 'undefined';
    this.prefs = this._loadPrefs();
    this.active = this.forceMobile || this.isCoarse;
    this.started = false;
    this.portraitBypass = false;
    this.gated = false;
    this.editing = false;

    // tilt sensor
    this.gyroPerm = typeof globalThis.DeviceOrientationEvent?.requestPermission === 'function' ? 'prompt' : 'auto';
    this.gyroListening = false;
    this.gyroReady = false;
    this.rawTiltDeg = 0;
    this.filteredTiltDeg = 0;
    this.zeroOffsetDeg = 0;
    this.tiltFilter = new AdaptiveFilter(1.9, 0.085);
    this._motionSign = 1;
    this._lastSensorTime = performance.now();
    this._lastScreenAng = getScreenAngle();

    // fingers on the screen: pointer id -> what it does
    this.fingers = new Map();
    this.held = new Set();
    this.gasLevel = 1;
    this.brakeLevel = 1;
    this.stick = 0;          // -1 .. 1 from the stick or the wheel
    this.arrow = 0;
    this.look = 0;           // camera turned by the free thumb, radians
    this.throttleVal = 0;
    this.brakeVal = 0;
    this.wheelAngleDeg = 0;
    this._lastVibe = 0;
    this._prevGear = 1;
    this._wakeLock = null;
    this._toastTimer = 0;

    const $ = id => document.getElementById(id);
    this.el = { root: document.documentElement, deck: $('mctrl'), gate: $('rotate-gate'), toast: $('mtoast'), pause: $('m-pause'), tilt: $('gyro-hud'), tiltFill: $('gyro-fill'), tiltDot: $('gyro-dot'), steer: null, edit: $('m-edit') };
    this._build();
    this._bindEvents();
    this._applyBodyClasses();
    this.updateLayout();
  }

  // ---- settings ----
  _loadPrefs() {
    const def = { mode: this.gyroSupported && this.isCoarse ? 'gyro' : 'stick', sens: 32, deadzone: 2.5, touchSens: 100, autoGas: false, haptics: true, horizonTilt: true, opacity: 70, floating: true, layouts: {}, hud: {} };
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return { ...def, ...JSON.parse(raw) };
      // carry over what was chosen in the first version
      const old = JSON.parse(localStorage.getItem('bpc_mobile_v1') || 'null');
      if (old) { const { mode, ...rest } = old; return { ...def, ...rest, mode: mode === 'slide' ? 'stick' : mode in STEER ? mode : def.mode }; }
    } catch {}
    return def;
  }
  _savePrefs() { try { localStorage.setItem(STORE_KEY, JSON.stringify(this.prefs)); } catch {} }
  setPref(k, v) {
    this.prefs[k] = v;
    this._savePrefs();
    if (k === 'haptics' && v) this.vibrate(14);
    this.updateLayout();
  }

  // ---- buttons on the screen ----
  _build() {
    const box = this.el.box = document.getElementById('m-buttons');
    this.btn = {};
    for (const [id, c] of Object.entries(CTL)) {
      if (c.el) { this.btn[id] = document.getElementById(c.el); continue; }
      const b = document.createElement('div');
      b.className = 'tc tc-' + id;
      b.innerHTML = id === 'steer'
        ? `<div class="st-wheel"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50" fill="none" stroke="#0b0e14" stroke-opacity=".7" stroke-width="15"/><circle cx="60" cy="60" r="50" fill="none" stroke="#e9eef6" stroke-width="9"/><path d="M52 10.600a50 50 0 0 1 16 0" fill="none" stroke="#ffb21f" stroke-width="10"/><path d="M14 57h32M74 57h32M60 74v32" stroke="#e9eef6" stroke-width="8" stroke-linecap="round"/><circle cx="60" cy="60" r="15" fill="#0b0e14" stroke="#e9eef6" stroke-width="3"/></svg></div><div class="st-stick"><i></i></div>`
        : `${id === 'gas' || id === 'brake' ? '<span class="tc-lvl"></span>' : ''}<span class="tc-ring"></span>${I(c.i)}<b>${c.n}</b>`;
      box.append(b);
      this.btn[id] = b;
    }
    // frames that show in the editor around the speedometer, map and so on
    this.frame = {};
    for (const id in HUD) { const f = this.frame[id] = document.createElement('div'); f.className = 'm-frame'; f.innerHTML = `<b>${HUD[id].n}</b>`; box.append(f); }
    this.el.steer = this.btn.steer;
    this.knob = this.btn.steer.querySelector('.st-stick i');
    this.wheel = this.btn.steer.querySelector('.st-wheel svg');
  }
  uses() { return [...USES[this.prefs.mode].filter(id => !(id === 'gas' && this.prefs.autoGas)), 'pause']; }
  // buttons are kept per way of steering; the speedometer, map and so on stay put in all of them
  layout() { return this.draft || { ...PRESETS.right.f(this.prefs.mode), ...HUD_AT, ...this.prefs.layouts[this.prefs.mode], ...this.prefs.hud }; }
  // put every button where the layout says; this.pos holds the middles and radii in px
  _place() {
    const w = innerWidth, h = innerHeight, cs = getComputedStyle(this.el.root), px = n => parseFloat(cs.getPropertyValue(n)) || 0;
    const safe = { l: px('--in-l'), r: px('--in-r'), t: px('--in-t'), b: px('--in-b') };
    const u = this.unit = cl(Math.min(h / 390, w / 760), 0.62, 1.7), lay = this.layout(), use = this.uses();
    this.safe = safe;
    this.pos = {};
    const spot = (a, mx, my) => [
      cl(a[0] === 'l' ? safe.l + a[1] * u : a[0] === 'c' ? w / 2 + a[1] * u : w - safe.r - a[1] * u, safe.l + mx, w - safe.r - mx),
      cl(a[2] === 't' ? safe.t + a[3] * u : h - safe.b - a[3] * u, safe.t + my, h - safe.b - my)];
    for (const id in HUD) {
      const c = HUD[id], e = document.getElementById(c.el), f = this.frame[id];
      if (!this.active && !this.editing) { e.style.cssText = e.style.cssText.replace(/(left|top|right|bottom|transform|transform-origin):[^;]+;/g, ''); continue; }
      const k = c.k * u * (lay[id][4] || 1), rw = c.w * k / 2, rh = c.h * k / 2, [x, y] = spot(lay[id], Math.min(rw, w / 2), Math.min(rh, h / 2));
      this.pos[id] = { x, y, r: Math.max(rw, rh), rw, rh };
      Object.assign(e.style, { left: x - c.w / 2 + 'px', top: y - c.h / 2 + 'px', right: 'auto', bottom: 'auto', transformOrigin: '50% 50%', transform: `scale(${k})` });
      Object.assign(f.style, { width: rw * 2 + 'px', height: rh * 2 + 'px' });
      this._move(f, x, y);
    }
    this.el.root.style.setProperty('--u', u);
    for (const id in CTL) {
      const b = this.btn[id], a = lay[id], on = use.includes(id) && !!a;
      b.hidden = !on;
      if (!on) continue;
      const r = CTL[id].d * u * (a[4] || 1) / 2, m = Math.min(r, 34 * u);
      const [x, y] = spot(a, m, m);
      this.pos[id] = { x, y, r };
      b.style.width = b.style.height = `${r * 2}px`;
      b.style.setProperty('--d', `${r * 2}px`);
      this._move(b, x, y);
    }
    this.el.box.style.opacity = this.editing ? 1 : this.prefs.opacity / 100;
    // the half of the screen that steers is the one with the steering control in it
    this.steerLeft = !this.pos.steer || this.pos.steer.x < w / 2;
  }
  _move(b, x, y) { b.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; }

  _hit(x, y, extra = 1.22) {
    let best = null, bd = 1e9;
    for (const id in this.pos) {
      if (!this.editing && (id === 'steer' || id === 'pause' || HUD[id])) continue;
      const p = this.pos[id];
      if (HUD[id]) { const q = Math.max(Math.abs(x - p.x) / Math.max(p.rw, 22), Math.abs(y - p.y) / Math.max(p.rh, 22)); if (q <= 1 && q < bd) { bd = q; best = id; } continue; }
      const d = Math.hypot(x - p.x, y - p.y), reach = this.editing ? Math.max(p.r, 22) : Math.max(p.r * extra, 30);
      if (d <= reach && d / reach < bd) { bd = d / reach; best = id; }
    }
    return best;
  }

  // ---- fingers ----
  _bindEvents() {
    const { deck } = this.el;
    const stop = e => { if (e.cancelable) e.preventDefault(); };
    deck.addEventListener('contextmenu', stop);
    for (const t of ['touchstart', 'touchmove']) deck.addEventListener(t, e => { if (!e.target.closest('button,input')) stop(e); }, { passive: false });
    deck.addEventListener('pointerdown', e => {
      if (e.target.closest('button,input,#m-edit')) return;
      stop(e);
      try { deck.setPointerCapture(e.pointerId); } catch {}
      if (this.editing) this._editDown(e); else this._down(e.pointerId, e.clientX, e.clientY);
    });
    deck.addEventListener('pointermove', e => { if (this.editing) this._editMove(e); else this._drag(e.pointerId, e.clientX, e.clientY); });
    const end = e => { if (this.editing) this._editUp(e); else this._up(e.pointerId, e.clientX, e.clientY); };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) deck.addEventListener(t, end);

    this.el.pause.addEventListener('click', () => { this.vibrate(8); this.onPause(); });
    this.el.tilt.addEventListener('click', () => this.recenterGyro(true));
    document.getElementById('rotate-fs').addEventListener('click', () => this.enterLandscapeFullscreen());
    document.getElementById('rotate-skip').addEventListener('click', () => { this.portraitBypass = true; this.updateLayout(); });
    this._bindEditor();

    // a touch anywhere turns the phone screen on, a driving key turns it off again
    addEventListener('touchstart', () => {
      if (this.active) return;
      this.active = true;
      this._applyBodyClasses();
      this.onModeActivate();
      this.updateLayout();
    }, { passive: true, capture: true });
    addEventListener('keydown', e => {
      if (this.forceMobile || !this.active || !this.started || this.editing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!/^(Key[WASD]|Arrow|Space|Shift)/.test(e.code)) return;
      this.active = false;
      this.clearInputs();
      this._applyBodyClasses();
      this.updateLayout();
    });
    addEventListener('resize', () => this.updateLayout(), { passive: true });
    addEventListener('orientationchange', () => setTimeout(() => this.updateLayout(), 60), { passive: true });
    screen.orientation?.addEventListener?.('change', () => this.updateLayout());
    addEventListener('blur', () => this.clearInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearInputs();
      else if (this.started && this.active) this._requestWakeLock();
    });
  }

  _down(id, x, y) {
    const c = this._hit(x, y);
    if (c) {
      this.fingers.set(id, { t: 'btn', c, on: new Set([c]) });
      this.vibrate(c === 'nitro' ? [16, 20, 26] : 8);
      if (c === 'cam') this.onCamera();
      this._gas(c, y);
      this._sum();
      return;
    }
    const left = x < innerWidth / 2, map = document.getElementById('map').getBoundingClientRect();
    const f = { t: 'look', x0: x, y0: y, x, y, at: performance.now(), map: x > map.left && x < map.right && y > map.top && y < map.bottom };
    if (!f.map && this.pos.steer && left === this.steerLeft && ![...this.fingers.values()].some(q => q.t === 'steer')) {
      const p = this.pos.steer, home = Math.hypot(x - p.x, y - p.y) < p.r;
      f.t = 'steer';
      // touching the wheel itself grabs it; touching anywhere else brings the control to your thumb
      f.ox = x;
      f.mx = home && this.prefs.mode === 'wheel' ? p.x : x;
      f.my = home && this.prefs.mode === 'wheel' ? p.y : y;
      if (!this.prefs.floating) { f.mx = p.x; f.my = p.y; if (this.prefs.mode === 'stick') f.ox = p.x; }
      f.prevAng = Math.atan2(y - f.my, x - f.mx);
      f.rotAccum = 0;
      this._move(this.btn.steer, f.mx, f.my);
      this.btn.steer.classList.add('is-down');
      this.vibrate(6);
      this.fingers.set(id, f);
      this._steer(f);
      return;
    }
    this.fingers.set(id, f);
  }
  _drag(id, x, y) {
    const f = this.fingers.get(id);
    if (!f) return;
    if (f.t === 'btn') {
      // roll a thumb from pedal to pedal without lifting it: gas + nitro and gas + drift stay on together
      const pedals = ['gas', 'brake', 'nitro', 'drift'];
      if (!pedals.includes(f.c)) return;
      const h = this._hit(x, y, 1.05), p = this.pos[f.c];
      let on = f.on;
      if (h === 'gas' || h === 'brake') { f.c = h; on = new Set([h]); }
      else if (h === 'nitro' || h === 'drift') on = f.c === 'gas' ? new Set(['gas', h]) : new Set([h]);
      else if (f.c === 'gas' && p && p.y - y > p.r * 1.35 && Math.abs(x - p.x) < p.r * 1.3) on = new Set(['gas', 'nitro']);
      if ([...on].join() !== [...f.on].join()) { if (on.size >= f.on.size) this.vibrate(on.has('nitro') ? [16, 20, 26] : 7); f.on = on; }
      this._gas(f.c, y);
      this._sum();
      return;
    }
    if (f.t === 'steer') { f.x = x; f.y = y; this._steer(f); return; }
    const w = innerWidth;
    this.look = cl(this.look - (x - f.x) / w * 5.2, -Math.PI, Math.PI);
    f.x = x; f.y = y;
  }
  _up(id, x, y) {
    const f = this.fingers.get(id);
    if (!f) return;
    this.fingers.delete(id);
    if (f.t === 'steer') { this.stick = 0; this._restSteer(); }
    // a short tap on the small map opens the big one
    if (f.map && performance.now() - f.at < 260 && Math.hypot(x - f.x0, y - f.y0) < 12) { this.vibrate(8); this.onMap(); }
    this._sum();
  }
  _restSteer() { const p = this.pos.steer; if (p) this._move(this.btn.steer, p.x, p.y); this.btn.steer.classList.remove('is-down'); }
  // the lowest part of the gas or brake button gives a softer touch; upper half is full force
  _gas(c, y) {
    const p = this.pos[c];
    if (!p) return;
    const lvl = cl(1 - ((y - p.y) / p.r - .35) * .8, .40, 1);
    if (c === 'gas') this.gasLevel = lvl;
    else if (c === 'brake') this.brakeLevel = lvl;
  }
  _sum() {
    const now = new Set();
    for (const f of this.fingers.values()) if (f.t === 'btn') for (const c of f.on) now.add(c);
    this.held = now;
    for (const id in this.btn) if (id !== 'steer') this.btn[id].classList.toggle('is-down', now.has(id));
  }
  _steer(f) {
    const k = this.unit, sens = this.prefs.touchSens / 100, wheel = this.prefs.mode === 'wheel', R = (wheel ? 74 : 62) * k * (this.layout().steer?.[4] || 1);
    let n;
    if (wheel) {
      const dist = Math.hypot(f.x - f.mx, f.y - f.my);
      const ang = Math.atan2(f.y - f.my, f.x - f.mx);
      let da = ang - f.prevAng;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      // Blend smoothly from horizontal drag near hub center to circular wheel rotation on the rim
      const arcW = cl((dist - R * 0.22) / (R * 0.34), 0, 1);
      f.rotAccum = cl(f.rotAccum + da * arcW, -2.35, 2.35);
      f.prevAng = ang;
      const lin = cl((f.x - f.ox) / R, -1, 1);
      const rot = cl(f.rotAccum / 1.85, -1, 1);
      n = cl(lin * (1 - arcW) + rot * arcW, -1, 1);
    } else {
      let dx = f.x - f.ox;
      // drag past the end and the middle follows, so turning back works at once
      if (Math.abs(dx) > R * 1.15) { f.ox = f.x - Math.sign(dx) * R * 1.15; dx = f.x - f.ox; }
      n = cl(dx / R, -1, 1);
    }
    const a = Math.abs(n), v = a < .05 ? 0 : cl(Math.pow((a - .05) / .95, 1.25) * sens, 0, 1) * Math.sign(n);
    if (!v !== !this.stick) this.vibrate(5);
    this.stick = v;
  }

  clearInputs() {
    this.fingers.clear();
    this.stick = this.arrow = this.look = this.throttleVal = this.brakeVal = 0;
    this._sum();
    if (this.pos) this._restSteer();
  }

  // ---- layout editor ----
  _bindEditor() {
    const e = this.el.edit;
    e.addEventListener('click', ev => {
      const b = ev.target.closest('[data-e]');
      if (!b) return;
      const [k, v] = b.dataset.e.split(':');
      if (k === 'preset') { this.draft = structuredClone({ ...PRESETS[v].f(this.prefs.mode), ...HUD_AT }); this._select(null); this._place(); }
      if (k === 'side') this._panel((this.side + 1) % 3);
      if (k === 'save') {
        const mine = {}, hud = {};
        for (const id in this.draft) (id in HUD_AT ? hud : mine)[id] = this.draft[id];
        this.prefs.layouts[this.prefs.mode] = mine;
        this.prefs.hud = hud;
        this._endEdit(true);
      }
      if (k === 'cancel') this._endEdit(false);
    });
    this.sizeIn = document.getElementById('m-edit-size');
    this.opIn = document.getElementById('m-edit-op');
    this.sizeIn.addEventListener('input', () => { if (!this.sel) return; this.draft[this.sel][4] = this.sizeIn.value / 100; this._place(); });
    this.opIn.addEventListener('input', () => { this.prefs.opacity = +this.opIn.value; document.getElementById('m-edit-opv').textContent = this.opIn.value + '%'; });
  }
  edit() {
    this.clearInputs();
    this.editing = true;
    this.draft = structuredClone(this.layout());
    this._op = this.prefs.opacity;
    this.opIn.value = this._op;
    document.getElementById('m-edit-opv').textContent = this._op + '%';
    this.el.root.classList.add('m-editing');
    this._panel(0);
    this._select(null);
    this.updateLayout();
    this.onEdit();
  }
  _endEdit(keep) {
    if (!keep) this.prefs.opacity = this._op;
    this._savePrefs();
    this.draft = this.grab = this.pinch = null;
    this.fingers.clear();
    this.el.root.classList.remove('m-dragging');
    this.editing = false;
    this._select(null);
    this.el.root.classList.remove('m-editing');
    this.updateLayout();
    this.onEditDone(keep);
  }
  _select(id) {
    this.sel = id;
    for (const [k, b] of Object.entries({ ...this.btn, ...this.frame })) b.classList.toggle('is-sel', k === id);
    this.sizeIn.disabled = !id;
    this.sizeIn.value = id ? Math.round((this.draft[id][4] || 1) * 100) : 100;
    document.getElementById('m-edit-name').textContent = id ? nameOf(id) : 'Tap anything, then drag it';
  }
  _gap() { const [a, b] = [...this.fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  _editDown(e) {
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    this.el.root.classList.add('m-dragging');
    // a second finger changes the size of what the first one holds
    if (this.fingers.size === 2 && this.sel) { this.grab = null; this.pinch = { d: Math.max(20, this._gap()), s: this.draft[this.sel][4] || 1 }; return; }
    if (this.fingers.size > 1) return;
    const id = this._hit(e.clientX, e.clientY);
    this._select(id);
    this.grab = id ? { p: e.pointerId, id, dx: this.pos[id].x - e.clientX, dy: this.pos[id].y - e.clientY } : null;
    if (id) this.vibrate(8);
  }
  _editUp(e) {
    this.fingers.delete(e.pointerId);
    this.grab = this.pinch = null;
    if (this.fingers.size) return;
    this.el.root.classList.remove('m-dragging');
    // never leave the panel on top of what was just put down
    const p = this.sel && this.pos[this.sel], covers = () => { const r = this.el.edit.getBoundingClientRect(); return p.x > r.left - 12 && p.x < r.right + 12 && p.y > r.top - 12 && p.y < r.bottom + 12; };
    for (let i = 0; p && i < 2 && covers(); i++) this._panel((this.side + 1) % 3);
  }
  // the panel sits in the middle, at the bottom or at the top
  _panel(i) { this.side = i; this.el.edit.classList.toggle('low', i === 1); this.el.edit.classList.toggle('high', i === 2); }
  _editMove(e) {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.pinch && this.fingers.size === 2) {
      const v = cl(this.pinch.s * this._gap() / this.pinch.d, .5, 2);
      this.draft[this.sel][4] = Math.round(v * 100) / 100;
      this.sizeIn.value = v * 100;
      this._place();
      return;
    }
    const g = this.grab;
    if (!g || g.p !== e.pointerId) return;
    const w = innerWidth, h = innerHeight, u = this.unit, s = this.safe, x = cl(e.clientX + g.dx, 0, w), y = cl(e.clientY + g.dy, 0, h);
    const l = x < w / 2, t = y < h / 2, o = this.draft[g.id];
    this.draft[g.id] = [l ? 'l' : 'r', Math.round((l ? x - s.l : w - s.r - x) / u), t ? 't' : 'b', Math.round((t ? y - s.t : h - s.b - y) / u), o[4] || 1];
    this._place();
  }

  // ---- start, stop ----
  /** Runs inside the tap on "Start": iOS only lets a page ask for the tilt sensor there. */
  startFromGesture() {
    this.active = true;
    this.started = true;
    this._applyBodyClasses();
    this.vibrate(14);
    let ask = null;
    if (this.prefs.mode === 'gyro' && this.gyroSupported) {
      try { ask = DeviceOrientationEvent.requestPermission?.(); } catch {}
      try { globalThis.DeviceMotionEvent?.requestPermission?.().catch(() => {}); } catch {}
    }
    this.onWake();
    this.enterLandscapeFullscreen();
    this._requestWakeLock();
    if (this.prefs.mode === 'gyro') {
      if (ask) ask.then(r => { this.gyroPerm = r; if (r === 'granted') this._attachGyroListeners(); else this._noTilt('Tilt was not allowed. Using the thumb stick'); }).catch(() => this._noTilt('Tilt does not work here. Using the thumb stick'));
      else this._attachGyroListeners();
    }
    this.updateLayout();
  }
  stop() { this.started = false; this.clearInputs(); this._applyBodyClasses(); this.updateLayout(); }
  _noTilt(msg) { this.prefs.mode = 'stick'; this._savePrefs(); this.toast(msg); this.updateLayout(); this.onModeChange(this.prefs.mode); }

  /** Starts gyro listeners when permissions allow (used both in play and Touch settings preview). */
  ensureGyroPreview() {
    if (this.prefs.mode !== 'gyro' || !this.gyroSupported) return;
    if (this.gyroPerm === 'auto' || this.gyroPerm === 'granted') this._attachGyroListeners();
  }

  /** Returns live gyro angle (deg) and shaped steer [-1, 1] for settings meter & HUD. */
  getGyroReading() {
    const deltaDeg = this.filteredTiltDeg - this.zeroOffsetDeg;
    const steer = this.gyroReady ? shapeSteeringAngle(deltaDeg, this.prefs.deadzone, this.prefs.sens) : 0;
    return { ready: this.gyroReady, deltaDeg, steer };
  }

  async setSteerMode(mode) {
    if (!(mode in STEER)) return;
    this.prefs.mode = mode;
    this._savePrefs();
    this.clearInputs();
    this.updateLayout();
    if (mode !== 'gyro') return;
    if (!this.gyroSupported) return this._noTilt('This device has no tilt sensor');
    if (this.gyroPerm === 'prompt' || this.gyroPerm === 'denied') {
      try { this.gyroPerm = await DeviceOrientationEvent.requestPermission(); } catch { this.gyroPerm = 'denied'; }
      if (this.gyroPerm !== 'granted') return this._noTilt('Tilt was not allowed. Using the thumb stick');
    }
    this._attachGyroListeners();
  }

  _attachGyroListeners() {
    if (this.gyroListening) return;
    this.gyroListening = true;
    const onOrient = e => {
      if (e.beta == null || e.gamma == null) return;
      const now = performance.now();
      const dt = (now - this._lastSensorTime) / 1000;
      this._lastSensorTime = now;
      const ang = getScreenAngle();
      if (ang !== this._lastScreenAng) { this._lastScreenAng = ang; this.tiltFilter.reset(0); this.zeroOffsetDeg = 0; }
      this.gyroReady = true;
      const rad = projectTiltAngle(e.beta, e.gamma, ang);
      this.rawTiltDeg = rad * 180 / Math.PI;
      this.filteredTiltDeg = this.tiltFilter.filter(this.rawTiltDeg, dt);
    };
    addEventListener('deviceorientation', onOrient, { passive: true });

    // no readings after a second: try the motion sensor instead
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
      if (this.started && this.prefs.mode === 'gyro' && !this.gyroReady) this._noTilt('No tilt sensor found. Using the thumb stick');
    }, 900);
  }

  recenterGyro(notify = false) {
    // Clamp zero offset so an extreme accidental tilt can't lock steering off-axis
    this.zeroOffsetDeg = cl(this.filteredTiltDeg, -36, 36);
    this.vibrate(10);
    if (notify) this.toast('Tilt centred');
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
  }

  updateLayout() {
    const r = this.el.root, w = innerWidth, h = innerHeight, portrait = h > w * 1.04;
    r.dataset.cmode = this.prefs.mode;
    const gate = this.active && this.started && portrait && !this.portraitBypass && !this.editing;
    this.el.gate.hidden = !gate;
    if (gate !== this.gated) {
      this.gated = gate;
      if (gate) this.clearInputs();
      else if (this.started && this.active) this._requestWakeLock();
      this.onPauseChange(gate);
    }
    this.el.deck.hidden = !this.editing && (!this.active || !this.started || gate);
    this._place();
    this.onLayout();
  }

  /** Driving input for this frame. */
  step(dt, s) {
    if (!this.active || !this.started || this.gated) return { active: false, throttle: 0, brake: 0, steer: 0, hand: false, nitro: false, slow: false, lookBack: false, look: 0, tiltRad: 0 };
    const on = this.held, p = this.prefs, full = (s?.nitro ?? 1) > .02, nitro = on.has('nitro') && full;
    const gas = on.has('gas') ? (on.has('nitro') ? 1 : this.gasLevel) : on.has('nitro') || p.autoGas && !on.has('brake') ? 1 : 0;
    const brake = on.has('brake') ? this.brakeLevel : 0;
    this.throttleVal = gas > this.throttleVal ? Math.min(gas, this.throttleVal + dt * 11) : Math.max(gas, this.throttleVal - dt * 22);
    this.brakeVal = brake > this.brakeVal ? Math.min(brake, this.brakeVal + dt * 14) : Math.max(brake, this.brakeVal - dt * 26);
    const want = (on.has('right') ? 1 : 0) - (on.has('left') ? 1 : 0), rate = dt * (want && Math.sign(want) === Math.sign(this.arrow || want) ? 4.5 : 12);
    this.arrow += cl(want - this.arrow, -rate, rate);
    let steer = this.stick, tiltRad = 0;
    if (p.mode === 'arrows') steer = this.arrow * Math.min(1, p.touchSens / 100);
    else if (p.mode === 'gyro' && this.gyroReady) {
      const deltaDeg = this.filteredTiltDeg - this.zeroOffsetDeg;
      steer = shapeSteeringAngle(deltaDeg, p.deadzone, p.sens);
      if (p.horizonTilt) tiltRad = cl(deltaDeg * Math.PI / 180, -0.45, 0.45);
    }
    // let go of the camera and it swings back behind the car
    if (![...this.fingers.values()].some(f => f.t === 'look')) this.look *= Math.exp(-dt * 4.5);
    this._syncVisuals(dt, steer, nitro, s);
    return { active: true, throttle: this.throttleVal, brake: this.brakeVal, steer: cl(steer, -1, 1), hand: on.has('drift'), nitro, slow: on.has('slow'), lookBack: on.has('rear'), look: Math.abs(this.look) < .01 ? 0 : this.look, tiltRad };
  }

  _syncVisuals(dt, steer, nitro, s) {
    const { btn } = this, ring = (b, v) => { const t = (cl(v, 0, 1) * 100).toFixed(0) + '%'; if (b._v !== t) { b._v = t; b.style.setProperty('--p', t); b.classList.toggle('is-empty', v <= .03); } };
    if (btn.gas) btn.gas.style.setProperty('--lvl', this.throttleVal.toFixed(3));
    if (btn.brake) btn.brake.style.setProperty('--lvl', this.brakeVal.toFixed(3));
    if (s) {
      ring(btn.nitro, s.nitro);
      ring(btn.slow, s.slowE);
      btn.nitro.classList.toggle('is-burning', nitro);
      if (s.gear > this._prevGear && this.throttleVal > .4 && s.speed > 25) this.vibrate(7);
      this._prevGear = s.gear;
    }
    if (this.prefs.mode === 'gyro') {
      this.el.tiltDot.style.transform = `translate3d(${(steer * 56).toFixed(1)}px,0,0)`;
      if (this.el.tiltFill) this.el.tiltFill.style.transform = `scaleX(${steer.toFixed(3)})`;
      this.el.tilt.classList.toggle('is-center', steer === 0);
    } else if (this.prefs.mode === 'wheel') {
      this.wheelAngleDeg += (steer * 118 - this.wheelAngleDeg) * Math.min(1, dt * 20);
      this.wheel.style.transform = `rotate(${this.wheelAngleDeg.toFixed(1)}deg)`;
    } else if (this.prefs.mode === 'stick') this.knob.style.transform = `translate(-50%,-50%) translate3d(${(steer * 62).toFixed(1)}%,0,0)`;
  }
}
