'use strict';

const nodeWaves = document.querySelector('.basic-node-orbits');
const reducedNodeMotion = matchMedia('(prefers-reduced-motion: reduce)');

if (nodeWaves) {
  const hasTokens = nodeWaves.hasAttribute('data-token-flights');
  const badgeOnly = nodeWaves.hasAttribute('data-badge-only');
  const badgeSize = badgeOnly ? 1.46 : hasTokens ? 1.3 : 1.17;
  const stage = nodeWaves.closest('.deploy-screen');
  const launchStart = stage?.querySelector('[data-wave-start]');
  const launchEnd = stage?.querySelector('[data-wave-end]');
  const tools = ['OpenAI', 'Claude', 'Cursor', 'Gemini', 'Copilot'].map(label => ({
    label, icon: 'node-' + label.toLowerCase(), width: 68
  }));
  if (hasTokens) tools.push(
    { label: 'Tether', icon: 'node-token-usdt', width: 60 },
    { label: 'Solana', icon: 'node-token-solana', width: 75 },
    { label: 'Ethereum', icon: 'node-token-ethereum', width: 91 }
  );
  const tracks = [...nodeWaves.querySelectorAll('.basic-wave-track')].map(path => ({
    path, length: path.getTotalLength()
  }));
  const ns = 'http://www.w3.org/2000/svg';
  const particles = tools.map(({ label, icon, width }, index) => {
    const layer = document.createElementNS(ns, 'g');
    layer.classList.add('node-tool-flight');
    layer.innerHTML = `
      <path class="node-flight-trail" fill="none" stroke="#e1e8ff" stroke-linecap="round"/>
      <g class="node-flight-badge">
        <rect x="${5 - width}" y="-26" width="${width}" height="22" rx="11" fill="#101013" fill-opacity=".92" stroke="#444951" stroke-opacity=".7"/>
        <image href="/assets/${icon}.webp" x="${11 - width}" y="-22" width="14" height="14"/>
        <text x="${30 - width}" y="-11.4" font-size="10.5" font-weight="600" fill="#f3f4f7">${label}</text>
        <path d="M0 0L14 10L8 11L5 17Z" fill="#fff" stroke="#0e1014" stroke-width="1.2" stroke-linejoin="round"/>
      </g>
      <g class="node-flight-spark">
        <circle r="15" fill="url(#basic-orbit-halo)"/><circle r="3.7" fill="#fff"/>
      </g>`;
    layer.style.display = 'none';
    nodeWaves.append(layer);
    return {
      layer, badge: layer.querySelector('.node-flight-badge'),
      trail: layer.querySelector('.node-flight-trail'),
      spark: layer.querySelector('.node-flight-spark'), index, width,
      next: 0
    };
  });

  const between = (min, max) => min + Math.random() * (max - min);
  const position = (element, point, scale = 1) => {
    element.setAttribute('transform', `translate(${point.x} ${point.y}) scale(${scale})`);
  };

  function startFlight(particle, now) {
    const matrix = nodeWaves.getScreenCTM();
    const rect = nodeWaves.getBoundingClientRect();
    if (!matrix || !rect.width || !rect.height) return;
    const toWave = (x, y) => new DOMPoint(rect.left + x * rect.width, rect.top + y * rect.height)
      .matrixTransform(matrix.inverse());
    const track = tracks[Math.floor(Math.random() * tracks.length)];
    const landing = track.length * between(.26, .67);
    const end = track.path.getPointAtLength(landing);
    const origin = hasTokens
      ? chooseFreeOrigin(particle, now, rect, matrix)
      : { x: between(.27, .94), y: between(.46, .96) };
    const from = toWave(origin.x, origin.y);
    const control = hasTokens
      ? toWave(between(origin.x - .08, origin.x + .08), between(origin.y - .09, origin.y + .09))
      : toWave(between(.33, .87), between(.36, .87));
    Object.assign(particle, {
      start: now, approach: between(1900, 2700), travel: between(1500, 2200),
      track, landing, end, from, control, badgeScale: badgeSize / matrix.a,
      run: track.length * (Math.random() < .5 ? -.25 : .25)
    });
    particle.layer.style.display = '';
  }

  function chooseFreeOrigin(particle, now, rect, matrix) {
    const left = (particle.width * badgeSize + 8) / rect.width;
    const minY = launchStart ? (launchStart.getBoundingClientRect().bottom + 34 - rect.top) / rect.height : .24;
    const maxY = launchEnd ? (Math.min(launchEnd.getBoundingClientRect().top, innerHeight) - 20 - rect.top) / rect.height : .88;
    const occupied = particles
      .filter(other => other.start !== undefined && now - other.start < other.approach)
      .flatMap(other => {
        const t = (now - other.start) / other.approach;
        const current = flightPoint(other, t * t * (3 - 2 * t));
        return [other.from, current].map(point => new DOMPoint(point.x, point.y).matrixTransform(matrix));
      });
    let best;
    let bestClearance = -Infinity;
    for (let sample = 0; sample < 24; sample += 1) {
      const candidate = { x: between(Math.min(left, .92), .92), y: between(Math.min(minY, maxY), maxY) };
      const x = rect.left + candidate.x * rect.width;
      const y = rect.top + candidate.y * rect.height;
      const clearance = Math.min(...occupied.map(point => Math.hypot(x - point.x, (y - point.y) * 2)));
      if (clearance > bestClearance) {
        best = candidate;
        bestClearance = clearance;
      }
    }
    return best;
  }

  function flightPoint(particle, t) {
    const u = 1 - t;
    return {
      x: u * u * particle.from.x + 2 * u * t * particle.control.x + t * t * particle.end.x,
      y: u * u * particle.from.y + 2 * u * t * particle.control.y + t * t * particle.end.y
    };
  }

  function drawFlight(particle, now) {
    if (particle.start === undefined) {
      if (now >= particle.next) startFlight(particle, now);
      return;
    }
    const age = now - particle.start;
    const { badge, trail, spark, track } = particle;
    if (age < particle.approach) {
      const t = age / particle.approach;
      const eased = t * t * (3 - 2 * t);
      const point = flightPoint(particle, eased);
      const lag = flightPoint(particle, Math.max(0, eased - .12));
      const fade = Math.min(1, t * 8) * (1 - Math.pow(t, 2.6));
      position(badge, point, particle.badgeScale * (1 - .8 * t));
      trail.setAttribute('d', `M${lag.x},${lag.y} Q${(lag.x + point.x) / 2},${lag.y} ${point.x},${point.y}`);
      trail.setAttribute('stroke-width', 1.1 * particle.badgeScale);
      trail.setAttribute('opacity', .33 * fade);
      badge.setAttribute('opacity', fade);
      spark.setAttribute('opacity', 0);
      return;
    }
    badge.setAttribute('opacity', 0);
    const t = (age - particle.approach) / particle.travel;
    if (badgeOnly || t >= 1) {
      particle.layer.style.display = 'none';
      particle.start = undefined;
      particle.next = now + between(1400, 3900);
      return;
    }
    const distance = particle.landing + t * particle.run;
    const point = track.path.getPointAtLength(distance);
    const tail = track.path.getPointAtLength(particle.landing + Math.max(0, t - .08) * particle.run);
    const fade = (1 - t) * (.77 + .23 * Math.cos(t * 31));
    position(spark, point, 1 - t * .6);
    spark.setAttribute('opacity', fade);
    trail.setAttribute('d', `M${tail.x},${tail.y} L${point.x},${point.y}`);
    trail.setAttribute('opacity', fade * .55);
  }

  const ambient = badgeOnly ? [] : tracks.flatMap((track, index) => [0, .5].map(offset => {
    const layer = document.createElementNS(ns, 'g');
    layer.classList.add('node-ambient-spark');
    layer.innerHTML = '<circle r="13" fill="url(#basic-orbit-halo)"/><circle r="3" fill="#f1f6ff"/>';
    nodeWaves.prepend(layer);
    return { layer, track, offset: offset + index * .13, speed: 6200 + index * 1100 };
  }));

  function drawAmbient(now) {
    ambient.forEach(({ layer, track, offset, speed }) => {
      const progress = (now / speed + offset) % 1;
      const point = track.path.getPointAtLength(track.length * progress);
      const fade = Math.sin(Math.PI * progress);
      position(layer, point);
      layer.setAttribute('opacity', fade * (.72 + .24 * Math.cos(progress * 32)));
    });
  }

  let frame = 0;
  let visible = false;
  function tick(now) {
    drawAmbient(now);
    particles.forEach(particle => drawFlight(particle, now));
    frame = requestAnimationFrame(tick);
  }
  function syncMotion() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (visible && !reducedNodeMotion.matches) {
      const now = performance.now();
      particles.forEach(particle => {
        particle.layer.style.display = 'none';
        particle.start = undefined;
        particle.next = now + (hasTokens ? 100 + particle.index * 260 : 420 + particle.index * 1250);
      });
      frame = requestAnimationFrame(tick);
    }
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  }).observe(nodeWaves);
  reducedNodeMotion.addEventListener('change', syncMotion);
}
