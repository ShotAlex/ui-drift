/**
 * Точка входа.
 * Выбирает экран по ширине вьюпорта: <= 768px — отдельный мобильный,
 * иначе десктопный. При пересечении брейкпоинта старый экран
 * уничтожается (engine.destroy) и монтируется нужный.
 */
import './styles.css';
import { mountDesktop } from './desktop.js';
import { mountMobile } from './mobile.js';

const app = document.getElementById('app');
const mq = window.matchMedia('(max-width: 768px)');

let current = null;

function pickMode() {
  return mq.matches ? 'mobile' : 'desktop';
}

function mount() {
  const mode = pickMode();
  if (current && current.mode === mode) return;
  if (current) current.destroy();
  app.innerHTML = '';
  const inst = mode === 'mobile' ? mountMobile(app) : mountDesktop(app);
  current = { mode, destroy: inst.destroy };
  document.documentElement.dataset.driftMode = mode;
}

mount();

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(mount, 200);
});
if (mq.addEventListener) mq.addEventListener('change', mount);
