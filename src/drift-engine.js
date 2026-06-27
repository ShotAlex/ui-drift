/**
 * DriftEngine — переиспользуемый canvas-движок дрифт-анимации.
 *
 * Авто едет по траектории в форме знака бесконечности (лемниската
 * Бернулли). Скорость нормирована по длине дуги — движение равномерное,
 * без рывков. В петлях кривизна большая → корма выкидывается наружу
 * (oversteer); через центр восьмёрки авто выравнивается и перекладывается
 * в другую сторону. Угол заноса сглаживается, чтобы не «перещёлкивался».
 *
 * Оптимизации: дым рисуется кешированным спрайтом (drawImage) вместо
 * создания радиального градиента на каждую частицу; фон и виньетка
 * закешированы; шаг по траектории ограничен (без телепортов).
 *
 * Рисует фон с боке, следы шин, дым, авто (Toyota Supra, вид сверху),
 * виньетку. onDrift(inten) вызывается каждый кадр (для звука).
 *
 * Профили: high (десктоп) / low (мобильные).
 */

const QUALITY = {
  high: { dprCap: 2, maxParticles: 460, emitScale: 1, bokeh: 28, neonSkid: true },
  low: { dprCap: 1.5, maxParticles: 200, emitScale: 0.55, bokeh: 16, neonSkid: false },
};

function hexToRgba(hex, a) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function roundedRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function makeSprite(rgb) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.5, `rgba(${rgb},0.32)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return c;
}

export class DriftEngine {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.bg = document.createElement('canvas');
    this.bgx = this.bg.getContext('2d');
    this.skid = document.createElement('canvas');
    this.sctx = this.skid.getContext('2d');
    this.vig = document.createElement('canvas');
    this.vigx = this.vig.getContext('2d');

    this.accent = options.accent || '#ff2d6f';
    this.accent2 = options.accent2 || '#36e3ff';
    this.orientation = options.orientation || 'landscape';
    this.q = QUALITY[options.quality] || QUALITY.high;
    this.onDrift = options.onDrift || null;

    this.reduce =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.sprBase = makeSprite('210,210,225');
    this.sprPink = makeSprite('255,120,170');
    this.sprCyan = makeSprite('150,230,255');

    this.W = 0;
    this.H = 0;
    this.DPR = 1;
    this.S = 1;
    this.th = 0;
    this.slip = 0;
    this.slipResp = 8;
    this.driftK = 10;
    this.maxSlip = 0.85;
    this.speedPx = 400;
    this.boostV = 0;
    this.last = performance.now();
    this.prev = null;
    this.particles = [];
    this.raf = 0;
    this.running = false;

    this._onResize = this._onResize.bind(this);
    this._frame = this._frame.bind(this);

    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(this._onResize);
      this.ro.observe(canvas.parentElement || canvas);
    } else {
      window.addEventListener('resize', this._onResize);
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this._frame);
  }

  boost() {
    this.boostV = Math.min(this.boostV + 1.5, 2.6);
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    else window.removeEventListener('resize', this._onResize);
  }

  _onResize() {
    if (this.running) this._resize();
  }

  _resize() {
    const host = this.canvas.parentElement || this.canvas;
    const r = host.getBoundingClientRect();
    this.W = Math.max(4, r.width);
    this.H = Math.max(4, r.height);
    this.DPR = Math.min(window.devicePixelRatio || 1, this.q.dprCap);

    for (const cv of [this.canvas, this.bg, this.skid, this.vig]) {
      cv.width = Math.round(this.W * this.DPR);
      cv.height = Math.round(this.H * this.DPR);
    }
    this.canvas.style.width = this.W + 'px';
    this.canvas.style.height = this.H + 'px';

    this.ctx.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
    this.sctx.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
    this.sctx.clearRect(0, 0, this.W, this.H);

    this.S = Math.min(this.W, this.H) / 540;
    this.prev = null;

    if (this.orientation === 'portrait') {
      this.ax = this.W * 0.82;
      this.ay = this.H * 0.34;
      this.cx = this.W * 0.5;
      this.cy = this.H * 0.5;
    } else {
      this.ax = this.W * 0.42;
      this.ay = this.H * 0.6;
      this.cx = this.W * 0.5;
      this.cy = this.H * 0.52;
    }
    this.speedPx = (this.ax + this.ay) * 0.4;

    this._buildBackground();
    this._buildVignette();
  }

  _pathAt(t) {
    const s = Math.sin(t);
    const c = Math.cos(t);
    const d = 1 + s * s;
    if (this.orientation === 'portrait') {
      return { x: this.cx + this.ax * ((s * c) / d), y: this.cy + this.ay * (c / d) };
    }
    return { x: this.cx + this.ax * (c / d), y: this.cy + this.ay * ((s * c) / d) };
  }

  _buildVignette() {
    const v = this.vigx;
    v.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
    v.clearRect(0, 0, this.W, this.H);
    const g = v.createRadialGradient(
      this.cx,
      this.H * 0.52,
      Math.min(this.W, this.H) * 0.2,
      this.cx,
      this.H * 0.52,
      Math.max(this.W, this.H) * 0.75
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.6)');
    v.fillStyle = g;
    v.fillRect(0, 0, this.W, this.H);
  }

  _buildBackground() {
    const g = this.bgx;
    g.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
    g.fillStyle = '#070709';
    g.fillRect(0, 0, this.W, this.H);

    const floor = g.createRadialGradient(
      this.cx,
      this.cy,
      8,
      this.cx,
      this.cy,
      Math.max(this.W, this.H) * 0.72
    );
    floor.addColorStop(0, 'rgba(46,44,68,0.55)');
    floor.addColorStop(0.5, 'rgba(18,16,28,0.5)');
    floor.addColorStop(1, 'rgba(4,4,7,0)');
    g.fillStyle = floor;
    g.fillRect(0, 0, this.W, this.H);

    g.strokeStyle = 'rgba(255,255,255,0.035)';
    g.lineWidth = 1;
    for (let i = 1; i <= 5; i++) {
      g.beginPath();
      g.ellipse(this.cx, this.cy, this.W * 0.12 * i, this.H * 0.09 * i, 0, 0, 6.2832);
      g.stroke();
    }

    const cols = [this.accent, this.accent2, '#b16bff', '#ffd166', this.accent2, '#b16bff'];
    for (let j = 0; j < this.q.bokeh; j++) {
      const x = Math.random() * this.W;
      const y = Math.random() * this.H * 0.42;
      const rd = (8 + Math.random() * 42) * this.S;
      const c = cols[(Math.random() * cols.length) | 0];
      const gg = g.createRadialGradient(x, y, 0, x, y, rd);
      gg.addColorStop(0, hexToRgba(c, 0.1 + Math.random() * 0.12));
      gg.addColorStop(1, hexToRgba(c, 0));
      g.fillStyle = gg;
      g.beginPath();
      g.arc(x, y, rd, 0, 6.2832);
      g.fill();
    }
  }

  _emit(x, y, ang, inten, tag) {
    const n = Math.round((1 + inten * 2.6) * this.q.emitScale * (this.reduce ? 0.4 : 1));
    for (let i = 0; i < n; i++) {
      const a = ang + (Math.random() - 0.5) * 1.15;
      const sp = (22 + Math.random() * 72) * this.S * (0.55 + inten);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 8 * this.S,
        y: y + (Math.random() - 0.5) * 8 * this.S,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: (6 + Math.random() * 9) * this.S,
        gr: (30 + Math.random() * 44) * this.S,
        t: 0,
        m: 0.85 + Math.random() * 1.15,
        c: tag && Math.random() < 0.3 ? tag : null,
      });
    }
    const max = this.q.maxParticles;
    if (this.particles.length > max) this.particles.splice(0, this.particles.length - max);
  }

  _wheel(lx, ly, st) {
    const ctx = this.ctx;
    const S = this.S;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(st);
    ctx.fillStyle = '#070709';
    roundedRect(ctx, -9 * S, -5.5 * S, 18 * S, 11 * S, 3 * S);
    ctx.fill();
    ctx.fillStyle = '#2b3038';
    roundedRect(ctx, -4 * S, -3.6 * S, 8 * S, 7.2 * S, 2 * S);
    ctx.fill();
    ctx.restore();
  }

  /** Toyota Supra, вид сверху, нос по +x. */
  _car(x, y, ang, steer, inten) {
    const ctx = this.ctx;
    const S = this.S;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    const L = 104 * S;
    const Wc = 44 * S;
    const hl = L / 2;
    const hw = Wc / 2;

    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(2 * S, 4 * S, hl * 0.98, hw * 1.04, 0, 0, 6.2832);
    ctx.fill();

    const ug = ctx.createRadialGradient(0, 0, 0, 0, 0, L * 0.85);
    ug.addColorStop(0, hexToRgba(this.accent, 0.16 + 0.24 * inten));
    ug.addColorStop(1, hexToRgba(this.accent, 0));
    ctx.fillStyle = ug;
    ctx.beginPath();
    ctx.ellipse(0, 0, L * 0.82, Wc * 1.5, 0, 0, 6.2832);
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 2; k++) {
      const sg = k ? 1 : -1;
      const oy = sg * hw * 0.5;
      const beam = ctx.createLinearGradient(hl * 0.9, 0, L * 2.3, 0);
      beam.addColorStop(0, 'rgba(210,224,255,0.22)');
      beam.addColorStop(1, 'rgba(210,224,255,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(hl * 0.9, oy - 3 * S);
      ctx.lineTo(L * 2.3, oy - Wc * 0.8);
      ctx.lineTo(L * 2.3, oy + Wc * 0.8);
      ctx.lineTo(hl * 0.9, oy + 3 * S);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    this._wheel(-hl * 0.56, -hw * 0.95, 0);
    this._wheel(-hl * 0.56, hw * 0.95, 0);
    this._wheel(hl * 0.54, -hw * 0.95, steer);
    this._wheel(hl * 0.54, hw * 0.95, steer);

    // кузов: плавный силуэт с раздутыми крыльями
    ctx.beginPath();
    ctx.moveTo(hl * 0.98, 0);
    ctx.quadraticCurveTo(hl * 0.95, -hw * 0.44, hl * 0.82, -hw * 0.64);
    ctx.quadraticCurveTo(hl * 0.72, -hw * 0.84, hl * 0.5, -hw * 0.86);
    ctx.quadraticCurveTo(hl * 0.2, -hw * 0.8, 0, -hw * 0.76);
    ctx.quadraticCurveTo(-hl * 0.3, -hw * 0.74, -hl * 0.55, -hw * 0.88);
    ctx.quadraticCurveTo(-hl * 0.79, -hw * 0.98, -hl * 0.92, -hw * 0.6);
    ctx.quadraticCurveTo(-hl * 0.99, -hw * 0.34, -hl, 0);
    ctx.quadraticCurveTo(-hl * 0.99, hw * 0.34, -hl * 0.92, hw * 0.6);
    ctx.quadraticCurveTo(-hl * 0.79, hw * 0.98, -hl * 0.55, hw * 0.88);
    ctx.quadraticCurveTo(-hl * 0.3, hw * 0.74, 0, hw * 0.76);
    ctx.quadraticCurveTo(hl * 0.2, hw * 0.8, hl * 0.5, hw * 0.86);
    ctx.quadraticCurveTo(hl * 0.72, hw * 0.84, hl * 0.82, hw * 0.64);
    ctx.quadraticCurveTo(hl * 0.95, hw * 0.44, hl * 0.98, 0);
    ctx.closePath();
    const paint = ctx.createLinearGradient(0, -hw, 0, hw);
    paint.addColorStop(0, '#7e1018');
    paint.addColorStop(0.3, '#d12733');
    paint.addColorStop(0.5, '#f5493d');
    paint.addColorStop(0.7, '#d12733');
    paint.addColorStop(1, '#7e1018');
    ctx.fillStyle = paint;
    ctx.fill();
    ctx.lineWidth = 1.4 * S;
    ctx.strokeStyle = 'rgba(28,4,8,0.55)';
    ctx.stroke();
    ctx.lineWidth = 1 * S;
    ctx.strokeStyle = hexToRgba(this.accent2, 0.16);
    ctx.stroke();

    // капот: лёгкая центральная впадина и блики на «горбах» крыльев
    ctx.strokeStyle = 'rgba(120,8,14,0.5)';
    ctx.lineWidth = 1.4 * S;
    ctx.beginPath();
    ctx.moveTo(hl * 0.86, 0);
    ctx.lineTo(hl * 0.2, 0);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,150,120,0.18)';
    roundedRect(ctx, hl * 0.3, -hw * 0.5, hl * 0.5, 4 * S, 2 * S);
    ctx.fill();
    roundedRect(ctx, hl * 0.3, hw * 0.5 - 4 * S, hl * 0.5, 4 * S, 2 * S);
    ctx.fill();

    // фонарь крыши: лобовое + крыша + заднее стекло (глянцевый чёрный)
    ctx.beginPath();
    ctx.moveTo(hl * 0.14, -hw * 0.52);
    ctx.quadraticCurveTo(hl * 0.03, -hw * 0.62, -hl * 0.08, -hw * 0.62);
    ctx.lineTo(-hl * 0.5, -hw * 0.58);
    ctx.quadraticCurveTo(-hl * 0.63, -hw * 0.52, -hl * 0.63, -hw * 0.34);
    ctx.lineTo(-hl * 0.63, hw * 0.34);
    ctx.quadraticCurveTo(-hl * 0.63, hw * 0.52, -hl * 0.5, hw * 0.58);
    ctx.lineTo(-hl * 0.08, hw * 0.62);
    ctx.quadraticCurveTo(hl * 0.03, hw * 0.62, hl * 0.14, hw * 0.52);
    ctx.closePath();
    ctx.fillStyle = '#0a0b10';
    ctx.fill();
    ctx.fillStyle = hexToRgba(this.accent2, 0.14);
    ctx.beginPath();
    ctx.moveTo(hl * 0.12, -hw * 0.46);
    ctx.lineTo(hl * 0.02, -hw * 0.5);
    ctx.lineTo(hl * 0.02, hw * 0.5);
    ctx.lineTo(hl * 0.12, hw * 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1 * S;
    ctx.beginPath();
    ctx.moveTo(-hl * 0.16, -hw * 0.42);
    ctx.lineTo(-hl * 0.5, -hw * 0.38);
    ctx.stroke();

    // зеркала
    ctx.fillStyle = '#9c1822';
    roundedRect(ctx, hl * 0.16, -hw * 0.98, 6 * S, 4 * S, 1.5 * S);
    ctx.fill();
    roundedRect(ctx, hl * 0.16, hw * 0.98 - 4 * S, 6 * S, 4 * S, 1.5 * S);
    ctx.fill();

    // фары
    ctx.fillStyle = '#1a1d24';
    for (let h = 0; h < 2; h++) {
      const sg = h ? 1 : -1;
      ctx.save();
      ctx.translate(hl * 0.8, sg * hw * 0.52);
      ctx.rotate(-sg * 0.4);
      roundedRect(ctx, -6 * S, -3 * S, 12 * S, 6 * S, 2 * S);
      ctx.fill();
      ctx.fillStyle = '#eaf2ff';
      roundedRect(ctx, -4 * S, -2 * S, 7 * S, 4 * S, 1.5 * S);
      ctx.fill();
      ctx.fillStyle = '#1a1d24';
      ctx.restore();
    }

    // задняя оптика (тонкая полоса) + сдвоенный выхлоп
    ctx.globalCompositeOperation = 'lighter';
    const tb = 0.4 + 0.6 * inten;
    ctx.fillStyle = `rgba(255,40,52,${tb})`;
    roundedRect(ctx, -hl - 1 * S, -hw * 0.5, 3 * S, hw, 1.5 * S);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#2b2f36';
    ctx.beginPath();
    ctx.ellipse(-hl * 0.98, -hw * 0.22, 2 * S, 2.6 * S, 0, 0, 6.2832);
    ctx.ellipse(-hl * 0.98, hw * 0.22, 2 * S, 2.6 * S, 0, 0, 6.2832);
    ctx.fill();

    ctx.restore();
  }

  _frame(now) {
    if (!this.running) return;
    const ctx = this.ctx;
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.05) dt = 0.05;

    const spd = (this.reduce ? 0.5 : 1) * (1 + this.boostV);
    this.boostV *= Math.pow(0.4, dt);

    const dq = 0.02;
    const p0 = this._pathAt(this.th - dq);
    const p1 = this._pathAt(this.th);
    const p2 = this._pathAt(this.th + dq);
    const h1 = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    const h2 = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    let dh = h2 - h1;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    const head = Math.atan2(p2.y - p0.y, p2.x - p0.x);
    const drift = Math.max(-1, Math.min(1, dh * this.driftK));
    const targetSlip = drift * this.maxSlip;
    this.slip += (targetSlip - this.slip) * Math.min(1, dt * this.slipResp);
    const carA = head + this.slip;
    const steer = -this.slip * 0.8;
    const inten = Math.min(1, Math.abs(this.slip) / this.maxSlip);
    if (this.onDrift) this.onDrift(inten);

    const L = 104 * this.S;
    const Wc = 44 * this.S;
    const fwdx = Math.cos(carA);
    const fwdy = Math.sin(carA);
    const ccx = p1.x - fwdx * (L * 0.22);
    const ccy = p1.y - fwdy * (L * 0.22);
    const loc = (lx, ly) => ({
      x: ccx + fwdx * lx - fwdy * ly,
      y: ccy + fwdy * lx + fwdx * ly,
    });
    const rl = loc(-L * 0.28, -Wc * 0.46);
    const rr = loc(-L * 0.28, Wc * 0.46);
    const back = carA + Math.PI;

    this._emit(rl.x, rl.y, back, inten, 'pink');
    this._emit(rr.x, rr.y, back, inten, 'cyan');

    const s = this.sctx;
    s.save();
    s.globalCompositeOperation = 'destination-out';
    s.fillStyle = 'rgba(0,0,0,0.014)';
    s.fillRect(0, 0, this.W, this.H);
    s.restore();
    if (this.prev) {
      s.lineCap = 'round';
      s.strokeStyle = 'rgba(8,6,10,0.55)';
      s.lineWidth = 7 * this.S;
      s.beginPath();
      s.moveTo(this.prev.l.x, this.prev.l.y);
      s.lineTo(rl.x, rl.y);
      s.moveTo(this.prev.r.x, this.prev.r.y);
      s.lineTo(rr.x, rr.y);
      s.stroke();
      if (this.q.neonSkid && inten > 0.22) {
        s.globalCompositeOperation = 'lighter';
        s.lineWidth = 3.5 * this.S;
        s.strokeStyle = hexToRgba(this.accent, 0.06 * inten);
        s.beginPath();
        s.moveTo(this.prev.l.x, this.prev.l.y);
        s.lineTo(rl.x, rl.y);
        s.stroke();
        s.strokeStyle = hexToRgba(this.accent2, 0.06 * inten);
        s.beginPath();
        s.moveTo(this.prev.r.x, this.prev.r.y);
        s.lineTo(rr.x, rr.y);
        s.stroke();
        s.globalCompositeOperation = 'source-over';
      }
    }
    this.prev = { l: { x: rl.x, y: rl.y }, r: { x: rr.x, y: rr.y } };

    ctx.clearRect(0, 0, this.W, this.H);
    ctx.drawImage(this.bg, 0, 0, this.W, this.H);
    ctx.drawImage(this.skid, 0, 0, this.W, this.H);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.t += dt;
      const u = p.t / p.m;
      if (u >= 1) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const f = Math.pow(0.12, dt);
      p.vx *= f;
      p.vy *= f;
      const rad = p.r + (p.gr - p.r) * u;
      ctx.globalAlpha = (1 - u) * 0.16;
      let spr = this.sprBase;
      if (p.c && u < 0.45) spr = p.c === 'pink' ? this.sprPink : this.sprCyan;
      ctx.drawImage(spr, p.x - rad, p.y - rad, rad * 2, rad * 2);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    for (let z = this.particles.length - 1; z >= 0; z--) {
      if (this.particles[z].t / this.particles[z].m >= 1) this.particles.splice(z, 1);
    }

    this._car(ccx, ccy, carA, steer, inten);

    ctx.drawImage(this.vig, 0, 0, this.W, this.H);

    const ds = Math.hypot(p2.x - p0.x, p2.y - p0.y) / (2 * dq);
    let dTheta = (this.speedPx * spd * dt) / Math.max(ds, 1);
    if (dTheta > 0.12) dTheta = 0.12;
    this.th += dTheta;

    this.raf = requestAnimationFrame(this._frame);
  }
}
