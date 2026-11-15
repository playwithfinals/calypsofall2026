// Shared hand-drawn wobble math — used for the map's selection ring
// and the threshold's "dive in" badge, so the same hand-drawn feel
// shows up in both places instead of two slightly different
// implementations of the same idea living in two files.
export function wobblyCirclePath(cx, cy, r, points = 8) {
  let d = '';
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * Math.PI * 2;
    const wobble = r * (0.88 + Math.sin(i * 2.3) * 0.12);
    const x = cx + Math.cos(a) * wobble;
    const y = cy + Math.sin(a) * wobble;
    d += i === 0 ? `M${x} ${y} ` : `L${x} ${y} `;
  }
  return d + 'Z';
}
