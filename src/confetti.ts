const colors = [
  "#b01c10",
  "#ffc333",
  "#fff5dc",
  "#1f9d3a",
  "#2f6fd0",
  "#8a3fc0",
];
const pieces = 180;
/** In seconds. */
const lasts = 3;

/** Shoots confetti out of something, over the whole page. */
export function shootConfetti(from: Element) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;
  const { left, top, width, height } = from.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + height / 2];
  const pixel =
    parseFloat(getComputedStyle(from).getPropertyValue("--osrs-px")) || 1;
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  canvas.className = "confetti";
  canvas.ariaHidden = "true";
  document.body.appendChild(canvas);

  const all = Array.from({ length: pieces }, (_, i) => {
    // Mostly up, to both sides.
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const speed = (200 + Math.random() * 750) * pixel;
    return {
      color: colors[i % colors.length],
      size: (3 + Math.floor(Math.random() * 4)) * pixel,
      right: Math.cos(angle) * speed,
      down: Math.sin(angle) * speed,
      turns: 1 + Math.random() * 3,
      turned: Math.random(),
    };
  });
  // It slows down in the air, and falls at the same speed after a while.
  const drag = 2.6;
  const fall = 260 * pixel;
  const start = performance.now();
  function draw(now: number) {
    const t = Math.max(0, now - start) / 1000;
    if (t >= lasts || !context) return canvas.remove();
    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    context.clearRect(0, 0, innerWidth, innerHeight);
    context.globalAlpha = Math.min(1, (lasts - t) * 2);
    const slowed = (1 - Math.exp(-drag * t)) / drag;
    for (const { color, size, right, down, turns, turned } of all) {
      // Seen from the side, a piece is thin.
      const seen = Math.abs(Math.cos((turned + turns * t) * Math.PI));
      const tall = Math.max(pixel, size * seen);
      context.fillStyle = color;
      context.fillRect(
        x + right * slowed - size / 2,
        y + down * slowed + fall * (t - slowed) - tall / 2,
        size,
        tall,
      );
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
