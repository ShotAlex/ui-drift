/**
 * Анимация счётчиков: твин 0 → значение при появлении в зоне видимости.
 *
 * Разметка:
 *   <b data-to="900" data-suffix="+">900+</b>   — число с суффиксом
 *   <b data-infinity>∞</b>                       — «бесконечность»
 *
 * Для ∞ обычный отсчёт невозможен, поэтому цифры быстро «прокручиваются»
 * вверх, а в финале сменяются символом ∞ с лёгким pop-эффектом — читается
 * как «больше, чем можно посчитать».
 *
 * Возвращает функцию-отписку (для вызова в destroy при ремоунте экрана).
 */
export function animateCountUp(root, opts = {}) {
  const duration = opts.duration || 1300;
  const reduce =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const els = Array.from(root.querySelectorAll('b[data-to], b[data-infinity]'));
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);

  function runNumber(el) {
    const to = parseFloat(el.dataset.to);
    const suffix = el.dataset.suffix || '';
    if (reduce || !isFinite(to)) {
      el.textContent = to + suffix;
      return;
    }
    const start = performance.now();
    el.textContent = '0' + suffix;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      el.textContent = Math.round(to * easeOut(p)) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function runInfinity(el) {
    if (reduce) {
      el.textContent = '∞';
      return;
    }
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      if (p < 1) {
        el.textContent = String(Math.round(easeOut(p) * 999));
        requestAnimationFrame(tick);
      } else {
        el.textContent = '∞';
        el.classList.add('is-pop');
        setTimeout(() => el.classList.remove('is-pop'), 460);
      }
    };
    requestAnimationFrame(tick);
  }

  const run = (el) => (el.hasAttribute('data-infinity') ? runInfinity(el) : runNumber(el));

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            run(en.target);
            obs.unobserve(en.target);
          }
        });
      },
      { threshold: 0.35 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }

  els.forEach(run);
  return () => {};
}
