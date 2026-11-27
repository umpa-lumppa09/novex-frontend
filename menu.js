'use strict';

const drawer = document.querySelector('#novex-menu');
const menuOpener = document.querySelector('.menu-toggle');

const wavePaths = [
  { path: 'M0 88 C185 73 289 159 458 277 C636 401 775 391 1000 230', duration: 6.8, delay: -1.3 },
  { path: 'M1000 244 C793 397 642 405 458 283 C289 171 183 82 0 100', duration: 8.4, delay: -4.2 },
  { path: 'M0 430 C214 239 342 276 485 347 C680 443 800 495 1000 450', duration: 9.2, delay: -3.1 },
];

function playMenuSparks() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const sparks = wavePaths.map(({ path, duration, delay }) => `
    <g opacity="0">
      <ellipse rx="22" ry="8" cx="-9" fill="url(#menu-spark-glow)"/>
      <circle r="3.6" fill="#fff"/>
      <animateMotion path="${path}" rotate="auto" begin="${delay}s" dur="${duration}s" repeatCount="indefinite"/>
      <animate attributeName="opacity" values="0;.95;.68;1;0" keyTimes="0;.16;.48;.81;1" begin="${delay}s" dur="${duration}s" repeatCount="indefinite"/>
    </g>`).join('');
  drawer.insertAdjacentHTML('afterbegin', `
    <svg class="menu-wave-sparks" viewBox="0 0 1000 563" aria-hidden="true" focusable="false">
      <defs><radialGradient id="menu-spark-glow">
        <stop stop-color="#f4f6ff"/>
        <stop offset="1" stop-color="#bdcaff" stop-opacity="0"/>
      </radialGradient></defs>
      ${sparks}
    </svg>`);
}

menuOpener.addEventListener('click', () => {
  if (drawer.open) return;
  drawer.showModal();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const enter = drawer.getAnimations().find(animation => animation.animationName === 'drawer-enter');
  function startEffects() {
    if (!drawer.open || drawer.classList.contains('is-closing')) return;
    drawer.classList.add('effects-ready');
    playMenuSparks();
  }
  if (enter) enter.finished.then(startEffects, () => {});
  else startEffects();
});

drawer.addEventListener('close', () => {
  drawer.classList.remove('effects-ready');
  drawer.querySelector('.menu-wave-sparks')?.remove();
});

function closeMenu() {
  if (!drawer.open || drawer.classList.contains('is-closing')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    drawer.close();
    return;
  }
  drawer.classList.add('is-closing');
  const exit = drawer.getAnimations().find(animation => animation.animationName === 'drawer-exit');
  function finishClose() {
    drawer.close();
    drawer.classList.remove('is-closing');
  }
  if (exit) exit.finished.then(finishClose, finishClose);
  else finishClose();
}

drawer.querySelector('[data-menu-deposit][data-profile-funds]')?.addEventListener('click', () => drawer.close());

drawer.addEventListener('cancel', event => {
  event.preventDefault();
  closeMenu();
});
drawer.querySelector('form[method="dialog"]').addEventListener('submit', event => {
  event.preventDefault();
  closeMenu();
});
drawer.addEventListener('click', event => {
  if (event.target !== drawer) return;
  const bounds = drawer.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) {
    closeMenu();
  }
});

const nodesLink = drawer.querySelector('nav a[href="/screens/06.html"]');
if (nodesLink) {
  const isMyNodes = [23, 24, 25, 26, 27].includes(Number(document.body.dataset.screen));
  const row = document.createElement('div');
  row.className = 'menu-node-row';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'menu-node-toggle';
  toggle.setAttribute('aria-label', 'Подразделы раздела «Ноды»');
  toggle.setAttribute('aria-controls', 'novex-node-submenu');
  const submenu = document.createElement('div');
  submenu.id = 'novex-node-submenu';
  submenu.className = 'menu-node-submenu';
  const link = document.createElement('a');
  link.className = 'menu-item';
  link.href = '/screens/23.html';
  link.textContent = 'Мои ноды';
  if (isMyNodes) {
    nodesLink.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'page');
  }
  function setExpanded(expanded) {
    toggle.setAttribute('aria-expanded', String(expanded));
    submenu.hidden = !expanded;
  }
  nodesLink.replaceWith(row, submenu);
  row.append(nodesLink, toggle);
  submenu.append(link);
  setExpanded(isMyNodes);
  toggle.addEventListener('click', () => setExpanded(submenu.hidden));
}

const balanceToggle = drawer.querySelector('.menu-eye');
const balanceAmount = drawer.querySelector('.menu-amount');

balanceToggle.addEventListener('click', () => {
  const hidden = balanceToggle.getAttribute('aria-pressed') === 'false';
  balanceToggle.setAttribute('aria-pressed', String(hidden));
  balanceToggle.setAttribute('aria-label', hidden ? 'Показать баланс' : 'Скрыть баланс');
  balanceAmount.textContent = hidden ? '••••' : (balanceAmount.dataset.visibleBalance || '—');
});

document.addEventListener('gesturestart', event => event.preventDefault(), { passive: false });

if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  const reveals = new IntersectionObserver(entries => {
    let delay = 0;
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.style.setProperty('--reveal-delay', Math.min(delay, 180) + 'ms');
      target.classList.add('content-reveal');
      reveals.unobserve(target);
      delay += 55;
    }
  }, { threshold: .06 });
  document.querySelectorAll('.app > .content > :not(.overlay)').forEach(element => reveals.observe(element));
}

let lastTap;
document.addEventListener('touchend', event => {
  if (event.touches.length || event.changedTouches.length !== 1) {
    lastTap = undefined;
    return;
  }
  const touch = event.changedTouches[0];
  const now = performance.now();
  if (lastTap && now - lastTap.time < 330 &&
      Math.hypot(lastTap.x - touch.clientX, lastTap.y - touch.clientY) < 24 &&
      !event.target.closest('input, textarea, select, [contenteditable]')) {
    if (event.cancelable) event.preventDefault();
    lastTap = undefined;
    return;
  }
  lastTap = { time: now, x: touch.clientX, y: touch.clientY };
}, { passive: false });
