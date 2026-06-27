/**
 * DriftSound — синтез визга шин через Web Audio (без внешних файлов).
 *
 * Звук = зацикленный белый шум → полосовой фильтр (около 1.6 кГц) →
 * усиление, которое следует за интенсивностью заноса (setIntensity).
 * Чем сильнее занос — тем громче и выше «визг». На прямых — тишина.
 *
 * Автозапуск аудио в браузерах запрещён без жеста пользователя, поэтому
 * AudioContext создаётся и резюмируется только в enable() (по клику).
 */
export class DriftSound {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.gain = null;
    this.bp = null;
    this.target = 0;
    this.maxVol = 0.22;
  }

  _build() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();

    const len = Math.floor(this.ctx.sampleRate * 2);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    this.bp = this.ctx.createBiquadFilter();
    this.bp.type = 'bandpass';
    this.bp.frequency.value = 1600;
    this.bp.Q.value = 1.3;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 700;

    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0;

    src.connect(this.bp);
    this.bp.connect(hp);
    hp.connect(this.gain);
    this.gain.connect(this.ctx.destination);
    src.start();
  }

  async enable() {
    if (!this.ctx) this._build();
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (e) {
        /* noop */
      }
    }
    this.enabled = true;
  }

  disable() {
    this.enabled = false;
    if (this.gain) this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
  }

  toggle() {
    if (this.enabled) {
      this.disable();
      return false;
    }
    this.enable();
    return true;
  }

  /** v — интенсивность заноса 0..1. */
  setIntensity(v) {
    this.target = v;
    if (!this.enabled || !this.ctx) return;
    const g = Math.max(0, Math.min(this.maxVol, v * v * this.maxVol));
    this.gain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.05);
    this.bp.frequency.setTargetAtTime(1400 + v * 1300, this.ctx.currentTime, 0.08);
  }

  destroy() {
    if (this.ctx) {
      try {
        this.ctx.close();
      } catch (e) {
        /* noop */
      }
    }
    this.ctx = null;
    this.enabled = false;
  }
}

const ICON_ON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/></svg>';
const ICON_OFF =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>';

/**
 * Кнопка-переключатель звука. Возвращает обёртку для абсолютного
 * позиционирования справа. Звук стартует выключенным.
 */
export function createSoundToggle(sound) {
  const wrap = document.createElement('div');
  wrap.className = 'snd-wrap';

  const btn = document.createElement('button');
  btn.className = 'snd-toggle';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Включить звук');
  btn.innerHTML = ICON_OFF;

  const label = document.createElement('span');
  label.className = 'snd-label';
  label.textContent = 'звук выкл';

  let on = false;
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    on = !on;
    if (on) {
      await sound.enable();
      btn.classList.add('is-on');
      btn.innerHTML = ICON_ON;
      btn.setAttribute('aria-label', 'Выключить звук');
      label.textContent = 'звук вкл';
    } else {
      sound.disable();
      btn.classList.remove('is-on');
      btn.innerHTML = ICON_OFF;
      btn.setAttribute('aria-label', 'Включить звук');
      label.textContent = 'звук выкл';
    }
  });

  wrap.appendChild(btn);
  wrap.appendChild(label);
  return wrap;
}
