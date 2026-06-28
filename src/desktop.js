/**
 * Десктопная hero-секция.
 * Текст слева, восьмёрка по центру, навигация и статистика.
 * Клик по сцене (вне кнопок) — поддать газу. Справа — переключатель звука.
 */
import { DriftEngine } from './drift-engine.js';
import { animateCountUp } from './count-up.js';
import { DriftSound, createSoundToggle } from './sound.js';

export function mountDesktop(root) {
  const section = document.createElement('section');
  section.className = 'd-hero';
  section.innerHTML = `
    <canvas class="d-canvas" aria-hidden="true"></canvas>
    <div class="d-grain" aria-hidden="true"></div>
    <div class="d-scrim" aria-hidden="true"></div>
    <div class="d-ui">
      <header class="d-top">
        <span class="d-mark"><span class="d-dot"></span> apex · ночные заезды</span>
        <nav class="d-nav">
          <a href="#tracks" aria-current="page">трассы</a>
          <a href="#garage">гараж</a>
          <a href="#races">заезды</a>
        </nav>
      </header>
      <div class="d-mid">
        <p class="d-eyebrow">серия тоугэ — перевал хаконэ</p>
        <h1 class="d-title">ДРИФТ</h1>
        <p class="d-sub">
          Управляемый занос на пределе сцепления. Дым из-под колёс,
          контр-руление и чистая траектория — в одном экране.
        </p>
        <div class="d-cta">
          <a class="d-btn d-primary" href="#races">смотреть заезды</a>
          <a class="d-btn d-ghost" href="#join">записаться в гараж</a>
        </div>
      </div>
      <footer class="d-bot">
        <div class="d-stats">
          <div class="d-stat"><b data-to="900" data-suffix="+">900+</b><span>л.с. под капотом</span></div>
          <div class="d-stat"><b data-to="62" data-suffix="°">62°</b><span>угол заноса</span></div>
          <div class="d-stat"><b data-infinity>∞</b><span>дыма от резины</span></div>
        </div>
        <span class="d-hint">клик по сцене — газу в пол</span>
      </footer>
    </div>
  `;
  root.appendChild(section);

  const sound = new DriftSound();
  const canvas = section.querySelector('.d-canvas');
  const engine = new DriftEngine(canvas, {
    quality: 'high',
    orientation: 'landscape',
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
