"use strict";
// Tiny pixel sprites drawn on 2D canvases, stepped at a pixel-art frame rate.
//   <canvas data-sprite="phoenix">  hand-drawn flame silhouette filled by a live heat field, embers leave the tips
//   <canvas data-sprite="arrow">    download arrow with a light band sweeping down
(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  // Silhouette: 4 hand-drawn tongue frames over one body (the original mark)
  const TONGUES = [
    [".......#........", ".......##.......", "......###.......", "......####...#..", ".....#####..##..", "....######.###.."],
    ["........#.......", "......###.......", "......###...#...", ".....#####..##..", ".....#####.###..", "....######.###.."],
    [".......#........", "......##.....#..", "......###....#..", "......####..##..", ".....#####..##..", "....######.###.."],
    ["......#.........", "......##........", ".....####...#...", "......####..#...", ".....#####.###..", "....##########.."],
  ];
  const BODY = ["....##########..", "...###########..", "..####..#####...", "..###....####...", ".###......###...", ".###..##..###...",
    ".###.####.###...", "..##.####.##....", "...########.....", ".....####......."];
  const FRAMES = TONGUES.map(top => top.concat(BODY));
  // dark rim -> white-hot core
  const HEAT = ["#7a2414", "#a8381a", "#d9502a", "#f2643f", "#ff9a66", "#ffd2b0", "#fff4e8"];

  const ARROW = [
    "...###...", "...###...", "...###...", "...###...", "#########", ".#######.", "..#####..", "...###...", "....#....",
    ".........", "#########",
  ];

  function phoenix() {
    const S = 16, ox = 4, oy = 6, field = new Float32Array(S * S), embers = [];
    return (ctx, W, H, f) => {
      // heat field: hot fuel along the bottom, climbing one row per step with drift and cooling
      for (let x = 0; x < S; x++) field[(S - 1) * S + x] = 5.4 + Math.random() * 1.2;
      for (let y = 0; y < S - 1; y++) for (let x = 0; x < S; x++) {
        const sx = Math.min(S - 1, Math.max(0, x + Math.round(Math.random() * 2 - 1)));
        field[y * S + x] = Math.max(0, field[(y + 1) * S + sx] - Math.random() * .7);
      }
      ctx.clearRect(0, 0, W, H);
      const m = FRAMES[(f >> 1) % 4]; // tongues change every other frame: calmer than the flicker inside
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        if (m[y][x] !== "#") continue;
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (m[y + dy] || "")[x + dx] !== "#");
        const wave = Math.sin((y + f * .6) * .9 + x * .35) * .5 + .5;
        const shape = 1.6 + (y / 15) * 2.2 + wave * 1.2 - Math.abs(x - 7.5) * .1;
        let k = Math.round(shape * .55 + field[y * S + x] * .5);
        if (edge) k = Math.min(k, y > 10 ? 2 : 1);
        ctx.fillStyle = HEAT[Math.max(0, Math.min(6, k))];
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
      // embers: born at the tips, drift up and cool through the palette
      if (Math.random() < .4) embers.push({ x: ox + 6 + Math.floor(Math.random() * 7), y: oy + 3, life: 0 });
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        e.y -= 1; e.life++;
        if (Math.random() < .3) e.x += Math.random() < .5 ? -1 : 1;
        if (e.y < 0 || e.life > 6) { embers.splice(i, 1); continue; }
        ctx.fillStyle = HEAT[Math.max(2, 6 - e.life)];
        ctx.fillRect(e.x, e.y, 1, 1);
      }
    };
  }

  function arrow(ctx, W, H, f) {
    ctx.clearRect(0, 0, W, H);
    const bob = [0, 0, 1, 1][f % 4];
    const band = f % 12; // a light band sweeps down the arrow
    for (let y = 0; y < ARROW.length; y++) for (let x = 0; x < 9; x++) {
      if (ARROW[y][x] !== "#") continue;
      const lit = y < 9 && Math.abs(y - band) <= 1;
      ctx.fillStyle = y >= 10 ? "#ffd2b0" : lit ? "#fff4e8" : "#ffe1cf";
      ctx.globalAlpha = y >= 10 ? 1 : lit ? 1 : 0.92;
      ctx.fillRect(x, y + (y < 9 ? bob : 0), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  document.querySelectorAll("canvas[data-sprite]").forEach(c => {
    const kind = c.dataset.sprite;
    const [W, H] = kind === "phoenix" ? [24, 24] : [9, 12];
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const paint = kind === "phoenix" ? phoenix() : arrow;
    if (kind === "phoenix") for (let i = 0; i < 16; i++) paint(ctx, W, H, i); // warm up the heat field
    const fps = kind === "phoenix" ? 10 : 8;
    let f = 0, last = 0, raf = 0, visible = true;
    const loop = t => {
      raf = 0;
      if (t - last >= 1000 / fps) { last = t; paint(ctx, W, H, f++); }
      if (visible && !document.hidden && !still.matches) raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }).observe(c);
    document.addEventListener("visibilitychange", kick);
    still.addEventListener("change", kick);
    paint(ctx, W, H, f++);
    kick();
  });
})();
