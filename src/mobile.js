/**
 * Отдельный мобильный экран.
 * Вертикальная компоновка под большой палец: контент по центру,
 * крупная кнопка-CTA внизу, статистика в ряд. Трасса вытянута
 * по вертикали (portrait), движок в облегчённом режиме (low).
 * Тап по сцене — поддать газу. Справа сверху — переключатель звука.
 */
import { DriftEngine } from './drift-engine.js';
import { animateCountUp } from './count-up.js';
import { DriftSound, createSoundToggle } from './sound.js';

export function mountMobile(root) {
  const section = document.createElement('section');
  section.className = 'm-hero';
  section.innerHTML = `
    <canvas class="m-canvas" aria-hidden="true"></canvas>
    <div class="m-grain" aria-hidden="true"></div>
    <div class="m-scrim" aria-hidden="true"></div>
    <div class="m-ui">
      <header class="m-top">
        <span class="m-mark"><span class="m-dot"></span> apex</span>
      </header>

      <div class="m-mid">
        <p class="m-eyebrow">перевал хаконэ</p>
        <h1 class="m-title">ДРИФТ</h1>
        <p class="m-sub">Управляемый занос на пределе сцепления.</p>
      </div>

      <footer class="m-bot">
        <div class="m-stats">
          <div class="m-stat"><b data-to="900" data-suffix="+">900+</b><span>л.с.</span></div>
          <div class="m-stat"><b data-to="62" data-suffix="°">62°</b><span>занос</span></div>
          <div class="m-stat"><b data-infinity>∞</b><span>дыма</span></div>
        </div>
        <a class="m-btn m-primary" href="#races">смотреть заезды</a>
        <a class="m-btn m-secondary" href="#join">записаться в гараж</a>
        <span class="m-hint">тап по сцене — газу в пол</span>
      </footer>
    </div>
  `;
  root.appendChild(section);

  const sound = new DriftSound();
  const canvas = section.querySelector('.m-canvas');
  const engine = new DriftEngine(canvas, {
    quality: 'low',
    orientation: 'portrait',
    accent: '#ff2d6f',
    accent2: '#36e3ff',
    onDrift: (v) => sound.setIntensity(v),
  });
  engine.start();
  const stopStats = animateCountUp(section);
  section.appendChild(createSoundToggle(sound));

  const onBoost = (e) => {
    if (e.target.closest('a, button')) return;
    engine.boost();
  };
  section.addEventListener('pointerdown', onBoost);

  return {
    destroy() {
      section.removeEventListener('pointerdown', onBoost);
      stopStats();
      engine.destroy();
      sound.destroy();
      section.remove();
    },
  };
}
