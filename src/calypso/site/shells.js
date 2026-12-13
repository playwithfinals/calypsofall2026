// Small seashells on the waves at the top and bottom of the home page. They
// drift and bob with the water; when the pointer comes near they tumble away
// and settle back. Only drawn while the waves are on screen.

// Outline and ribs, on a 24 by 24 square.
const SHELLS = [
  // a scallop
  ['M12 21C6.5 19.5 3 14.5 3 9.8 3 8 4.6 7 6.1 7.7 6.6 5.6 8.5 4.6 9.9 5.7c.9-1.8 3.3-1.8 4.2 0 1.4-1.1 3.3-.1 3.8 2C19.4 7 21 8 21 9.8c0 4.7-3.5 9.7-9 11.2Z', 'M12 20V6.5M11.6 20 8 8M12.4 20 16 8M11 19.5 5 10.5M13 19.5l6-9'],
  // a moon snail
  ['M20 12.5c0 4.5-3.6 7.5-8 7.5H5.2C3.6 20 3 18.600 4 17.400A8.500 8.500 0 1 1 20 12.500Z', 'M16.500 12.500a4.800 4.800 0 1 1-4.800-4.800 3.600 3.600 0 0 1 2.400 6.300 2.200 2.200 0 1 1-2.600-2.800'],
  // a turret shell
  ['M12 2c.9 4.500 5 10.500 5 15 0 2.800-2.200 5-5 5s-5-2.200-5-5C7 12.500 11.100 6.500 12 2Z', 'M10.700 7.200c.9.6 2 .5 2.900-.2M9.100 11.500c1.700 1.100 4.300.9 6-.4M7.500 15.900c2.600 1.600 6.500 1.300 9-.5'],
];
const REACH = 140; // px from the pointer

export function wireShells(sea) {
  if (!sea) return () => {};
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = document.createElement('div');
  layer.className = 'oa-shells';
  sea.appendChild(layer);

  let { width, height } = sea.getBoundingClientRect();
  const many = Math.max(5, Math.min(11, Math.round(width / 130)));
  const shells = Array.from({ length: many }, (_, i) => {
    const el = document.createElement('div');
    const [outline, ribs] = SHELLS[i % SHELLS.length];
    const size = 15 + ((i * 7) % 5) * 2;
    el.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path class="oa-shell" d="${outline}"/><path class="oa-shell-ribs" d="${ribs}"/></svg>`;
    layer.appendChild(el);
    // Where it floats: along the sea (0 to 1) and how far down in the front
    // wave; then how far it has been pushed from there, and how it's turning.
    return {
      el, size, along: (i + 0.5 + 0.28 * Math.sin(i * 5.1)) / many, down: ((i * 5) % 7) / 7,
      rest: ((i * 47) % 70) - 35, dx: 0, dy: 0, vx: 0, vy: 0, turn: 0, spin: 0,
    };
  });

  const pointer = { x: 0, y: 0, vx: 0, vy: 0, at: -1 };
  function draw(now, dt) {
    for (const s of shells) {
      s.along = (s.along + (dt * 5) / width) % 1;
      const x = s.along * (width + 60) - 30;
      // The front wave: its top is at 85% of the height, a crest every quarter
      // of the width being 300 of the 1,200 units the waves are drawn in.
      const swell = Math.sin((x / width) * 4 * Math.PI + now / 1900) * height * 0.022;
      const y = height * (0.875 + s.down * 0.07) + swell;
      if (now - pointer.at < 120) {
        const [ax, ay] = [x + s.dx - pointer.x, y + s.dy - pointer.y];
        const d = Math.hypot(ax, ay) || 1;
        if (d < REACH) {
          const push = (1 - d / REACH) * dt;
          s.vx += ((ax / d) * 1500 + pointer.vx * 2.2) * push;
          s.vy += ((ay / d) * 900 + pointer.vy * 1.4) * push;
          s.spin += (ax > 0 ? 1 : -1) * 1600 * push;
        }
      }
      // A soft spring back to its place, with the drag of the water.
      const drag = Math.exp(-2.6 * dt);
      s.vx = (s.vx - 11 * s.dx * dt) * drag;
      s.vy = (s.vy - 15 * s.dy * dt) * drag;
      s.spin = (s.spin - 13 * s.turn * dt) * drag;
      s.dx += s.vx * dt;
      s.dy += s.vy * dt;
      s.turn += s.spin * dt;
      const sway = still ? 0 : Math.sin(now / 1400 + s.rest) * 6;
      const top = Math.min(height - s.size, y + s.dy - s.size / 2);
      s.el.style.transform = `translate(${(x + s.dx - s.size / 2).toFixed(1)}px,${top.toFixed(1)}px) rotate(${(s.rest + sway + s.turn).toFixed(1)}deg)`;
    }
  }

  let frame = 0;
  let before = 0;
  const loop = (now) => {
    draw(now, Math.min(0.04, (now - before) / 1000));
    before = now;
    frame = requestAnimationFrame(loop);
  };
  const seen = new IntersectionObserver(([e]) => {
    cancelAnimationFrame(frame);
    if (!e.isIntersecting || still) return;
    before = performance.now();
    frame = requestAnimationFrame(loop);
  });
  const sized = new ResizeObserver(() => {
    ({ width, height } = sea.getBoundingClientRect());
    if (width) draw(0, 0);
  });
  // The waves let clicks through, so the pointer is watched on the page.
  const onMove = (e) => {
    const r = sea.getBoundingClientRect();
    const now = performance.now();
    const dt = Math.max(8, now - pointer.at) / 1000;
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const speed = (v) => Math.max(-900, Math.min(900, v));
    const fresh = now - pointer.at > 120;
    Object.assign(pointer, { vx: fresh ? 0 : speed((x - pointer.x) / dt), vy: fresh ? 0 : speed((y - pointer.y) / dt), x, y, at: now });
  };
  draw(0, 0);
  sized.observe(sea);
  if (!still) {
    seen.observe(sea);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
  }
  return () => {
    cancelAnimationFrame(frame);
    seen.disconnect();
    sized.disconnect();
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onMove);
    layer.remove();
  };
}
