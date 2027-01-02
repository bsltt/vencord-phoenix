"use strict";
const still = matchMedia("(prefers-reduced-motion: reduce)");
// Calls fn `fps` times a second while el is on screen, the tab is showing and motion is allowed.
// Returns what stops it for good.
function every(fps, el, fn) {
  let seen = false, timer = 0, over = false;
  const check = () => {
    clearInterval(timer);
    timer = !over && seen && !document.hidden && !still.matches ? setInterval(fn, 1000 / fps) : 0;
  };
  const eye = new IntersectionObserver(([e]) => { seen = e.isIntersecting; check(); });
  eye.observe(el);
  document.addEventListener("visibilitychange", check);
  still.addEventListener("change", check);
  return () => { over = true; eye.disconnect(); check(); };
}

const SB = '<a href="https://sunbird.tools/" rel="noopener noreferrer">sunbird.tools</a>';
const SRC = '<a href="https://sunbird.tools/" rel="noopener noreferrer">Sunbird</a> (<a href="https://github.com/sunbird-tools/sunbird" rel="noopener noreferrer">EUPL-1.2</a>)';
const T = {
  es: {
    lede: "Tus plugins, <em>otra vez en Discord.</em>", how: "Cómo se instala", log: "Novedades", older: "Versiones anteriores",
    foot: `Usa ${SRC}. Sin relación con Discord.`, other: "English",
    get: "Descargar para", soon: "Disponible en unos minutos",
    win: ["Abre el instalador.", "Elige tus plugins e instala.", "Abre <b>Pyra</b> (en el Escritorio)."],
    winNote: `¿No tienes Discord Phoenix? Está en ${SB}.`,
    mac: ["Arrastra la app a <b>Aplicaciones</b>.", "La primera vez: <b>Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente</b>.", "Instala y abre <b>Sunbird</b>."],
    macNote: `Hace falta Discord Phoenix (${SB}) y un Mac M1 o más nuevo.`,
    linux: ["Hazlo ejecutable: <code>chmod +x</code>", "Ábrelo e instala.", "Abre <b>Sunbird</b> desde el menú."],
    linuxNote: `Hace falta el AppImage de Discord Phoenix (${SB}).`,
  },
  en: {
    lede: "Your plugins, <em>back in Discord.</em>", how: "How to install", log: "What's new", older: "Earlier versions",
    foot: `Built on ${SRC}. Not affiliated with Discord.`, other: "Español",
    get: "Download for", soon: "Ready in a few minutes",
    win: ["Open the installer.", "Pick your plugins and install.", "Open <b>Pyra</b> on your Desktop."],
    winNote: `No Discord Phoenix yet? Get it at ${SB}.`,
    mac: ["Drag the app to <b>Applications</b>.", "First time: <b>System Settings → Privacy & Security → Open Anyway</b>.", "Install, then open <b>Sunbird</b>."],
    macNote: `Needs Discord Phoenix (${SB}) and an M1 Mac or newer.`,
    linux: ["Make it executable: <code>chmod +x</code>", "Open it and install.", "Open <b>Sunbird</b> from your app menu."],
    linuxNote: `Needs the Discord Phoenix AppImage (${SB}).`,
  },
};
const OS = {
  win: { file: "Pyra-Setup.exe", name: "Windows" },
  mac: { file: "Pyra-Setup.dmg", name: "macOS" },
  linux: { file: "Pyra-Setup-x86_64.AppImage", name: "Linux" },
};
const order = Object.keys(OS);
const $ = id => document.getElementById(id);
const group = document.querySelector(".group"), tabs = [...group.querySelectorAll("button")], dl = $("dl"), steps = $("steps");
// baked into the page by tools/build_site.py: no request at load
const LOG = JSON.parse(document.body.dataset.log), FILES = JSON.parse(document.body.dataset.files);

const ua = navigator.userAgent;
let os = /Macintosh/.test(ua) ? "mac" : /Linux|X11/.test(ua) && !/Android/.test(ua) ? "linux" : "win";
let lang = (localStorage.getItem("lang") || navigator.language).startsWith("es") ? "es" : "en";

function show(next, animate) {
  const dir = Math.sign(order.indexOf(next) - order.indexOf(os)), t = T[lang], { file, name } = OS[next];
  os = next;
  group.style.setProperty("--i", order.indexOf(os));
  tabs.forEach(b => { b.ariaSelected = b.dataset.os === os; b.tabIndex = b.dataset.os === os ? 0 : -1; });
  const f = FILES.files && FILES.files.find(x => x.name === file);
  dl.href = "downloads/" + file;
  dl.ariaDisabled = !!FILES.files && !f;
  $("label").textContent = `${t.get} ${name}`;
  $("meta").textContent = f ? `v${FILES.version} · ${(f.size / 1048576).toFixed(1)} MB` : FILES.files ? t.soon : "";
  $("note").innerHTML = t[os + "Note"];
  steps.ariaLabel = t.how;
  steps.innerHTML = t[os].map(s => `<li><span>${s}</span></li>`).join("");
  if (!animate || still.matches) return;
  const enter = (el, transform, delay = 0) => el.animate([{ opacity: 0, transform }, {}], { duration: 360, delay, fill: "backwards", easing: "cubic-bezier(.23,1,.32,1)" });
  enter($("label"), "translateY(5px)");
  enter($("note"), "none");
  [...steps.children].forEach((li, i) => enter(li, `translateX(${dir * 8}px)`, i * 40));
}

// headline: each word in a span, so they rise one after another and warm up one by one (ember.js)
function words(el) {
  let i = 0;
  for (const part of [el, ...el.children]) for (const n of [...part.childNodes]) {
    if (n.nodeType !== 3) continue;
    n.replaceWith(...n.textContent.split(/(\s+)/).filter(Boolean).map(w => {
      if (!w.trim()) return w;
      const s = document.createElement("span");
      s.className = "wd"; s.style.setProperty("--i", i++); s.textContent = w;
      return s;
    }));
  }
}

function setLang(l) {
  document.documentElement.lang = lang = l;
  document.querySelectorAll("[data-t]").forEach(e => (e.innerHTML = T[l][e.dataset.t]));
  words(document.querySelector(".lede"));
  const date = d => new Date(d + "T12:00").toLocaleDateString(l, { day: "numeric", month: "short", year: "numeric" });
  const entry = r => `<article><h3>${r.version} <time datetime="${r.date}">${date(r.date)}</time></h3><ul>${r[l].map(x => `<li>${x}</li>`).join("")}</ul></article>`;
  const [top, ...rest] = LOG.map(entry);
  $("log").innerHTML = top + (rest.length ? `<details><summary>${T[l].older}</summary>${rest.join("")}</details>` : "");
  $("lang").textContent = T[l].other;
  show(os);
}

tabs.forEach(b => b.addEventListener("click", () => b.dataset.os !== os && show(b.dataset.os, true)));
group.addEventListener("keydown", e => {
  const d = { ArrowRight: 1, ArrowLeft: 2 }[e.key];
  if (!d) return;
  show(order[(order.indexOf(os) + d) % 3]); // keyboard: instant
  tabs[order.indexOf(os)].focus();
});
dl.addEventListener("click", () => {
  const r = dl.getBoundingClientRect();
  document.dispatchEvent(new CustomEvent("pyra:flare", { detail: { x: r.left + r.width / 2, y: r.top + r.height / 2 } }));
});
$("lang").addEventListener("click", () => {
  setLang(lang === "es" ? "en" : "es");
  localStorage.setItem("lang", lang);
});
setLang(lang);

// now and then a light crosses the button and the step numbers glow like coals; nothing runs in between
every(1 / 9, dl, () => {
  dl.animate([{ transform: "translateX(0) skewX(-18deg)" }, { transform: "translateX(1250%) skewX(-18deg)" }], { duration: 1350, easing: "cubic-bezier(.45,0,.55,1)", pseudoElement: "::after" });
  [...steps.children].forEach((li, i) => li.animate([{}, { background: "#7a2f1b", color: "#ffd2b0" }, {}], { duration: 1400, delay: 1200 + i * 400, easing: "ease-in-out", pseudoElement: "::before" }));
});

// reveal once the preloaded font is ready so nothing jumps; never wait more than 400 ms
Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 400))]).then(() => document.documentElement.classList.add("ready"));

"use strict";
// The headline heats up like an ember near the pointer (or under a tap) and cools when it leaves.
// Idle, a slow spark crosses it now and then. Colour only: the letters never move, and every colour
// in the ramp reads on the dark page. Runs only while something is warm.
(() => {
  const el = document.querySelector(".lede"), REACH = 260;
  let words = [], at = null, to = null, want = 0, heat = 0, raf = 0, last = 0, spark = -1;

  function frame(ms) {
    const dt = Math.min(.05, (ms - last) / 1000);
    last = ms;
    if (spark >= 0) { // left to right in 2.6 s, warm in the middle, cold at both ends
      spark += dt / 2.6;
      to = [el.offsetWidth * (spark * 1.3 - .15), el.offsetHeight * (.5 + .3 * Math.sin(spark * 5))];
      want = .8 * Math.sin(Math.PI * Math.min(1, spark));
      if (spark >= 1) { spark = -1; want = 0; }
    }
    at = at || to;
    const k = 1 - Math.exp(-dt / .09);
    at = at.map((v, i) => v + (to[i] - v) * k);
    heat += (want - heat) * (1 - Math.exp(-dt / (want > heat ? .16 : .55))); // heats fast, cools slowly
    const cold = heat < .01 && !want;
    el.classList.toggle("hot", !cold);
    if (cold) { raf = heat = 0; at = null; return; }
    el.style.setProperty("--heat", heat.toFixed(3));
    for (const [w, x, y] of words) { w.style.setProperty("--x", (at[0] - x).toFixed(1) + "px"); w.style.setProperty("--y", (at[1] - y).toFixed(1) + "px"); }
    raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (raf) return;
    const b = el.getBoundingClientRect();
    words = [...el.querySelectorAll(".wd")].map(w => { const r = w.getBoundingClientRect(); return [w, r.left - b.left, r.top - b.top]; });
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function point(e) {
    if (still.matches) return;
    const b = el.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    const far = Math.hypot(Math.max(0, -x, x - b.width), Math.max(0, -y, y - b.height));
    if (far > REACH) { if (spark < 0) want = 0; return; }
    spark = -1; to = [x, y]; want = 1 - far / REACH;
    kick();
  }
  const cool = () => (want = 0);
  addEventListener("pointermove", point, { passive: true });
  addEventListener("pointerdown", point, { passive: true });
  addEventListener("pointerup", e => e.pointerType !== "mouse" && cool(), { passive: true }); // a tap glows, then cools
  addEventListener("pointercancel", cool, { passive: true });
  document.documentElement.addEventListener("pointerleave", cool);
  every(1 / 9, el, () => { if (!raf) { spark = 0; to = [0, 0]; kick(); } });
})();

"use strict";
// Tiny pixel sprites drawn on 2D canvases, stepped at a pixel-art frame rate.
//   <canvas data-sprite="phoenix">  hand-drawn flame silhouette filled by a live heat field, embers leave the tips
//   <canvas data-sprite="arrow">    download arrow with a light band sweeping down
(() => {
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

  // pointing at the mark feeds the fire: more sparks, hotter core
  let hover = false;
  const mark = document.querySelector(".mark");
  mark.addEventListener("pointerenter", () => (hover = true));
  mark.addEventListener("pointerleave", () => (hover = false));

  // download pressed: the flame burns white-hot and throws a burst of embers, then calms
  let flare = 0;
  document.addEventListener("pyra:flare", () => (flare = 1));

  function phoenix() {
    const S = 16, ox = 4, oy = 6, field = new Float32Array(S * S), embers = [];
    return (ctx, W, H, f) => {
      // heat field: hot fuel along the bottom, climbing one row per step with drift and cooling
      for (let x = 0; x < S; x++) field[(S - 1) * S + x] = (hover ? 7.4 : 5.4) + flare * 5 + Math.random() * 1.2;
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
      if (Math.random() < (hover ? .95 : .4)) embers.push({ x: ox + 6 + Math.floor(Math.random() * 7), y: oy + 3, life: 0 });
      for (let i = 0; i < flare * 4; i++) embers.push({ x: ox + 3 + Math.floor(Math.random() * 13), y: oy + 2 + Math.floor(Math.random() * 4), life: -3, dx: Math.random() < .5 ? -1 : 1 });
      flare = Math.max(0, flare - .07);
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        e.y -= 1; e.life++;
        if (e.dx && Math.random() < .6) e.x += e.dx; else if (Math.random() < .3) e.x += Math.random() < .5 ? -1 : 1;
        if (e.y < 0 || e.x < 0 || e.x >= W || e.life > 6) { embers.splice(i, 1); continue; }
        ctx.fillStyle = HEAT[Math.max(2, Math.min(6, 6 - e.life))];
        ctx.fillRect(e.x, e.y, 1, 1);
      }
    };
  }

  function arrow(ctx, W, H, f) {
    ctx.clearRect(0, 0, W, H);
    const bob = f % 4 > 1 ? 1 : 0, band = f % 12; // the arrow dips while a light band sweeps down it
    ARROW.forEach((row, y) => [...row].forEach((c, x) => {
      if (c !== "#") return;
      ctx.fillStyle = y === 10 ? "#ffd2b0" : Math.abs(y - band) <= 1 ? "#fff4e8" : "#eed0bf";
      ctx.fillRect(x, y + (y < 9 ? bob : 0), 1, 1);
    }));
  }

  function start(kind, W, H, fps, paint, warmup) {
    const c = document.querySelector(`[data-sprite=${kind}]`), ctx = c.getContext("2d");
    c.width = W; c.height = H;
    let f = 0;
    const step = () => paint(ctx, W, H, f++);
    while (f < warmup) step();
    every(fps, c, step);
  }
  start("phoenix", 24, 24, 10, phoenix(), 17); // the heat field needs a few steps to fill
  start("arrow", 9, 12, 6.2, arrow, 1);
})();

"use strict";
// The living part of the page. Every <canvas data-water> gets one WebGL context and three small passes:
//   water  the picture, redrawn 12 times a second (the expensive one, cached in a texture)
//   field  heat left by the pointer: stamped as a line between samples, spreads and cools by time
//   mix    picture + field -> screen, at display rate only while there is heat to show or the page scrolls
// "scene" is the landscape: site/scene.png (tools/site_scene.py) with its lava running, smoke, stars and
// the lake under it. Its place comes from the CSS poster behind it, the same PNG, so WebGL takes over
// without a flash. "button" is the download button's lava.
// Only what shows and moves is redrawn: the lake in view and the column with river and smoke; the rest of
// the sky, whose stars blink slowly, every 4th time. A slow machine gets half the frames or a still
// picture. No WebGL, drawn by the CPU, or a lost context: the posters stay.
(() => {
  const LOOKS = {
    scene: { c: ["#170b0d", "#210e10", "#2f1213", "#4a1d17", "#8a3519", "#d9502a", "#ff9a66"], scale: 1, speed: 1 },
    button: { c: ["#ee5c35", "#f0603a", "#f2643f", "#f46a44", "#f87750", "#ff8d63", "#ffb48e"], scale: 1.4, speed: .77 },
  };
  const FPS = 12, STEP = 1 / 60;
  const LIVE = [392, 240], SPARE = 8; // the moving column (x, width), rows drawn past the view so a scroll has them
  const ART = [640, 176], PAN = 90; // the PNG's landscape (rows below it are the lake), rows the view can sink on scroll

  const VS = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  const HEAD = "precision highp float;uniform vec2 res;";
  const NOISE = HEAD + `
uniform float t;
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return .5 * n(p) + .3 * n(p * 2.03 + 3.1) + .2 * n(p * 4.01 + 7.7); }
float crack(vec2 p){ // distance to the border between two drifting plates
  vec2 i = floor(p), f = fract(p);
  float d1 = 9., d2 = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), o = .5 + .42 * sin(t * .7 + 6.2831 * h2(i + g));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
  return d2 - d1; }`;
  const WATER = NOISE + `
void main(){
  vec2 px = floor(gl_FragCoord.xy), uv = px / 1.4 + 200.;
  float b = fract(h(px) * .55 + fbm(px * .08 + t * .05) * .9);
  vec2 w = vec2(fbm(uv * .045 + t * .05), fbm(uv * .045 - t * .04 + 5.2));
  float edge = crack(uv * .1 + w * 1.6 + vec2(t * .03, t * .02)), depth = fbm(uv * .045 + vec2(t * .02, -t * .015));
  float k = depth < .4 ? 0. : depth < .5 ? 1. : depth < .6 ? 2. : 3.;
  if (edge < .13) k = 4.;
  if (edge < .05) k = 5.;
  gl_FragColor = vec4(k / 8., min(edge, 1.), b, 1.);
}`;
  // colour with alpha 0 for land and sky; tone, crack and dither with alpha 1 for the lake
  const SCENE = NOISE + `
uniform sampler2D art; uniform vec2 at;
const vec2 A = vec2(${ART[0]}., ${ART[1]}.), VENT = vec2(438., 31.);
float bay(vec2 p){ p = mod(p, 4.); vec2 a = mod(p, 2.), c = floor(p / 2.);
  return (mod(a.x * 2. + a.y * 3. - a.x * a.y * 4., 4.) * 4. + mod(c.x * 2. + c.y * 3. - c.x * c.y * 4., 4.)) / 16. + .03; }
vec3 hex(float r, float g, float b){ return vec3(r, g, b) / 255.; }
void main(){
  vec2 p = floor(vec2(gl_FragCoord.x, res.y - gl_FragCoord.y)) - at; // art pixels, y down
  float b = bay(p + 1024.);
  if (p.y >= A.y) { // the lake: plates in perspective, bright where the river feeds it, crusted over near us
    float d = p.y - A.y, z = 90. / (d + 20.), x = p.x - 416.;
    vec2 q = vec2(x * z * .021, z * 2.7) + vec2(40.);
    q += (vec2(fbm(q * .5 + t * .04), fbm(q * .5 - t * .03 + 5.2)) - .5) * 1.5 + vec2(t * .03, t * .05);
    float e = crack(q), feed = exp(-abs(x) / (12. + d * .9)) * exp(-d / 46.);
    float far = exp(-d / 20.), v = fbm(q * .7 + 9.) * 2.4 - .7 + far * 1.3 + feed * 2.4;
    float k = clamp(floor(v + b * .9), 0., 4.), w = .035 + .035 * far + .09 * feed;
    if (e < w * 2.4) k = max(k, 3.);
    if (e < w * 1.5 && d < 150. * b + 40.) k = max(k, 4.);
    if (e < w * (d < 60. ? .8 : .3)) k = 5.;
    if (feed > .5 + b * .4 && e < .3) k = 6.;
    gl_FragColor = vec4(k / 8., min(e, 1.), b, 1.); return;
  }
  float mx = abs(mod(p.x + A.x, A.x * 2.) - A.x);
  vec3 c = p.y < 0. ? hex(18., 11., 14.) : texture2D(art, (vec2(mx, p.y) + .5) / vec2(A.x, float(${ART[1] + 90}))).rgb;
  if (c.r > .99 && c.g > .59 && c.g < .62) { // the river runs: slower and wider as it nears the lake
    float f = n(vec2(p.x * .45, p.y * .3 - t * 2.4)) * .65 + n(vec2(p.x * .9 + 7., p.y * .6 - t * 4.)) * .35 + (b - .5) * .12;
    c = f < .34 ? hex(217., 80., 42.) : f < .5 ? hex(242., 100., 63.) : f < .66 ? hex(255., 154., 102.) : hex(255., 210., 176.);
  }
  float dv = abs(p.x - VENT.x);
  if (p.y < 74. && p.y < 20. + dv * .8) { // stars: few, dim, each with its own slow blink
    float s = h(p + 77.);
    if (s > .9972) { float tw = sin(t * (.5 + s * 300. - floor(s * 300.)) + s * 4e4); if (tw > -.55) c = s > .9992 && tw > .2 ? hex(214., 198., 204.) : hex(109., 74., 92.); }
  }
  if (p.y < VENT.y + 4. && p.x > VENT.x - 40. && p.x < VENT.x + 190.) { // smoke: puffs that swell, lean with the wind and thin out
    vec2 q = p + (vec2(fbm(p * .09 + vec2(0., t * .25)), fbm(p * .09 + vec2(9., t * .25))) - .5) * 22. * clamp((VENT.y - 6. - p.y) / 34., 0., 1.) + (vec2(n(p * .3 + vec2(0., t * .5)), n(p * .3 + vec2(7., t * .5))) - .5) * 3.;
    float top = -1e3, lit = 0., old = 0.;
    for (int i = 0; i < 20; i++) {
      float s = float(i), a = fract(s / 20. + t * .012), r = (5.5 + 24. * pow(a, .8)) * smoothstep(1., .72, a);
      vec2 o = q - VENT - vec2(118. * pow(a, 1.5) + sin(s * 2.4) * r * .45 * min(1., a * 5.), -92. * pow(a, .85) + cos(s * 3.7) * r * .2);
      float m = 1. - dot(o, o) / (r * r);
      if (m > 0.) { float z = sqrt(m) * r + sin(s * 5.) * 4.; if (z > top) { top = z; old = a; lit = .5 + .5 * dot(vec3(o / r, sqrt(m)), vec3(-.62, -.5, .6)); } }
    }
    if (top > -1e3) {
      float warm = exp(-old * 9.) * (1.15 - lit * .5), v = lit * 1.2 - old * .62 + (b - .5) * .1;
      c = warm > .8 ? hex(217., 80., 42.) : warm > .5 ? hex(138., 53., 25.) : warm > .27 ? hex(74., 29., 23.) : v < .2 ? hex(29., 16., 25.) : v < .42 ? hex(40., 24., 37.) : v < .68 ? hex(56., 35., 52.) : hex(78., 51., 70.);
    }
    for (int i = 0; i < 9; i++) { // sparks thrown out of the crater
      float s = float(i), a = fract(s * .37 + t * (.16 + .03 * mod(s, 3.))), id = floor(s * .37 + t * (.16 + .03 * mod(s, 3.)));
      vec2 r = h2(vec2(s, id)), o = VENT + vec2((r.x - .4) * 46. * a, -(26. + 26. * r.y) * a + 30. * a * a);
      if (all(equal(floor(o), p)) && a < .85) c = a < .3 ? hex(255., 210., 176.) : a < .6 ? hex(242., 100., 63.) : hex(138., 53., 25.);
    }
  }
  gl_FragColor = vec4(c, 0.);
}`;
  // 16-bit heat packed in RG, so slow cooling never gets stuck on 8-bit steps
  const FIELD = HEAD + `
uniform sampler2D f; uniform vec2 p0, p1; uniform float ink, size;
float g(vec2 o){ vec4 c = texture2D(f, (gl_FragCoord.xy + o) / res); return c.r + c.g / 255.; }
void main(){
  float s = g(vec2(0)), around = (g(vec2(1, 0)) + g(vec2(-1, 0)) + g(vec2(0, 1)) + g(vec2(0, -1))) * .25;
  s = mix(s, around, .3) * .958 - .002;
  vec2 q = gl_FragCoord.xy - p0, d = p1 - p0;
  float l = length(q - d * clamp(dot(q, d) / max(dot(d, d), 1e-4), 0., 1.));
  s = clamp(max(s, ink * (1. - smoothstep(size * .35, size, l))), 0., .999);
  float hi = floor(s * 255.) / 255.;
  gl_FragColor = vec4(hi, (s - hi) * 255., 0., 1.);
}`;
  const MIX = HEAD + `
uniform sampler2D w, f; uniform float heat, burst, sink, tall; uniform vec3 c[7];
void main(){
  vec4 a = texture2D(w, vec2(gl_FragCoord.x / res.x, (gl_FragCoord.y + tall - res.y - sink) / tall)), q = texture2D(f, gl_FragCoord.xy / res);
  float s = q.r + q.g / 255.;
  if (a.a < .5) { // land and sky: the pointer is a small fire that lights them, in three hard steps
    vec2 m = mod(floor(gl_FragCoord.xy), 2.);
    float g = floor(min(.99, s * (.7 + burst * .5)) * 4. + (m.x * 2. + m.y * 3. - m.x * m.y * 4.) * .25);
    gl_FragColor = vec4(a.rgb * (1. + g * vec3(.42, .2, .14)) + (s > .02 ? g : 0.) * vec3(.022, .006, .003), 1.); return;
  }
  float k = floor(a.r * 8. + .5), b = a.b - .5;
  if (heat > .02 && k > 3.5 && a.g < .05 + .06 * heat) k = max(k, 5.);
  // only the cracks catch the ember: a thin glowing seam, the crust barely warms
  float glow = s * 1.5 - min(a.g, .5) * 1.4 + b * .18 * step(.02, s);
  if (s > .02) { if (glow > 1.) k = 6.; else if (glow > .6) k = max(k, 5.); else if (glow > .3) k = max(k, 4.); }
  vec3 o = c[0];
  for (int i = 1; i < 7; i++) if (k > float(i) - .5) o = c[i];
  gl_FragColor = vec4(o, 1.);
}`;

  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const button = document.querySelector(".dl");

  async function start(canvas, art) {
    const look = LOOKS[canvas.dataset.water], scene = !!art, poster = document.querySelector(".poster");
    let px = 4;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
    if (!gl) return;
    const off = new AbortController(), on = (el, type, fn) => el.addEventListener(type, fn, { passive: true, signal: off.signal });
    const program = fs => {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); });
      gl.linkProgram(p);
      return p;
    };
    const progs = [scene ? SCENE : WATER, FIELD, MIX].map(program); // all compile in parallel, off the main thread
    const async = gl.getExtension("KHR_parallel_shader_compile"); // asking for the result too early would freeze the page
    while (async && !gl.isContextLost() && !progs.every(p => gl.getProgramParameter(p, async.COMPLETION_STATUS_KHR))) await new Promise(r => setTimeout(r, 30));
    if (progs.some(p => !gl.getProgramParameter(p, gl.LINK_STATUS))) return;
    const [water, field, mix] = progs.map(p => ({ p, u: name => gl.getUniformLocation(p, name) }));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(water.p); gl.uniform1i(water.u("art"), 2);
    gl.useProgram(mix.p); gl.uniform3fv(mix.u("c"), look.c.flatMap(rgb)); gl.uniform1i(mix.u("f"), 1);
    const T = water.u("t"), HEAT = mix.u("heat"), BURST = mix.u("burst"), SINK = mix.u("sink"), TALL = mix.u("tall"), AT = water.u("at"), [P0, P1, INK, SIZE] = ["p0", "p1", "ink", "size"].map(field.u);

    const target = () => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      return { tex, fb };
    };
    const base = target();
    let A = target(), B = target(), W = 0, H = 0, tall = 0, sink = 0, left = 0, shore = 0, top = 0, end = 0;
    if (scene) {
      gl.activeTexture(gl.TEXTURE2); target();
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
    }
    const draw = fb => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
    const clear = ({ fb }) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clear(gl.COLOR_BUFFER_BIT); };

    // The picture is taller than the view: scrolling only moves the window over it, nothing is redrawn.
    let n = 0, hover = 0;
    function flow(all) {
      gl.viewport(0, 0, W, tall);
      gl.useProgram(water.p); gl.uniform1f(T, 40 + n / FPS);
      if (scene) {
        top = Math.max(0, sink - SPARE);
        end = Math.min(tall, sink + H + SPARE);
        const part = (x, y, w, to) => { if (to > y) { gl.scissor(x, tall - to, w, to - y); draw(base.fb); } };
        gl.enable(gl.SCISSOR_TEST);
        if (all || n % 4 === 0) part(0, top, W, end);
        else { part(left + LIVE[0], top, LIVE[1], Math.min(shore, end)); part(0, Math.max(top, shore), W, end); }
        gl.disable(gl.SCISSOR_TEST);
      } else draw(base.fb);
      gl.viewport(0, 0, W, H);
    }
    function paint() {
      gl.useProgram(mix.p); gl.uniform1f(HEAT, hover); gl.uniform1f(SINK, sink); gl.uniform1f(BURST, burstAt ? Math.max(burst, Math.min(1, cool / 2.6)) : 0);
      bind(1, A.tex); bind(0, base.tex); draw(null);
    }
    function resize() {
      if (scene) px = parseFloat(getComputedStyle(poster).getPropertyValue("--px"));
      const w = Math.max(8, Math.ceil(canvas.clientWidth / px)), h = Math.max(8, Math.ceil(canvas.clientHeight / px));
      box = null;
      if (scene) {
        const at = getComputedStyle(poster).backgroundPosition.split(" ").map(v => Math.round(parseFloat(v) / px));
        gl.useProgram(water.p); gl.uniform2f(AT, ...at);
        left = at[0]; shore = at[1] + ART[1];
      }
      if (w !== W || h !== H) {
        canvas.width = W = w; canvas.height = H = h; tall = scene ? h + PAN : h;
        for (const x of [base, A, B]) {
          bind(0, x.tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, x === base ? tall : h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, x.fb);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x.tex, 0);
        }
        for (const { p, u } of [water, field, mix]) { gl.useProgram(p); gl.uniform2f(u("res"), w, p === water.p ? tall : h); }
        gl.uniform1f(TALL, tall);
      }
      scroll(); flow(true); paint();
    }
    const scroll = () => (sink = scene && !still.matches ? Math.min(PAN, Math.round(scrollY * .3 / px)) : 0);

    // Heat: pointer in art pixels (GL y runs bottom-up). The box is cached, reading layout per event is not free.
    let box = null, to = null, at = null, cool = 0, burst = 0, burstAt = null, raf = 0, last = 0, owed = 0;
    const local = (x, y) => { box = box || canvas.getBoundingClientRect(); return [(x - box.left) / px, (box.bottom - y) / px]; };
    const warm = seconds => {
      cool = Math.max(cool, seconds); // until the last heat is gone
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(glow); }
    };
    const aim = (e, jump) => {
      if (still.matches) return;
      const p = local(e.clientX, e.clientY), m = scene ? 12 : 1;
      if (p[0] < -m || p[1] < -m || p[0] > W + m || p[1] > H + m) return void (to = at = null); // far from this canvas
      to = p;
      if (jump || !at) at = p;
      warm(2.2);
    };
    const ease = 1 - Math.exp(-STEP / .045); // the ember glides after the pointer, same speed at 60 or 144 Hz
    function spread() {
      let a = [0, 0], b = a, ink = 0, size = 3.2;
      if (to) {
        a = at; b = at = at.map((v, i) => v + (to[i] - v) * ease);
        ink = Math.min(.75, Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.1); // standing still adds no heat
      }
      if (burst > 0) { // grows out from the button and fades
        a = b = burstAt; ink = burst * .95; size += scene ? (1 - burst) * 26 + 6 : (1 - burst) * 60 + 8;
        burst = Math.max(0, burst - STEP / .7);
      }
      gl.useProgram(field.p);
      gl.uniform2f(P0, ...a); gl.uniform2f(P1, ...b); gl.uniform1f(INK, ink); gl.uniform1f(SIZE, size);
      bind(0, A.tex); draw(B.fb);
      [A, B] = [B, A];
    }
    function glow(ms) { // every display frame, only while there is heat to show
      const dt = Math.min(.1, (ms - last) / 1000);
      last = ms; cool -= dt; owed = Math.min(owed + dt, STEP * 4);
      while (owed >= STEP) { owed -= STEP; spread(); }
      if (cool <= 0) { burstAt = null; clear(A); clear(B); }
      paint();
      raf = cool > 0 ? requestAnimationFrame(glow) : 0;
    }
    let due = 0;
    on(window, "scroll", () => {
      box = null;
      const was = sink;
      if (scroll() === was) return;
      if (sink < top || sink + H > end) flow(true); // past the rows already drawn
      if (!raf && !due) due = requestAnimationFrame(() => { due = 0; paint(); });
    });
    on(window, "pointermove", e => aim(e));
    on(window, "pointerdown", e => aim(e, true));
    on(document.documentElement, "pointerleave", () => (to = at = null));
    // download pressed: a burst of heat where the button is, like the launcher finding an update
    on(document, "pyra:flare", e => {
      if (still.matches) return;
      burstAt = local(e.detail.x, e.detail.y); burst = 1; warm(2.6);
    });

    resize(); // the first frame, and the only one with reduced motion
    canvas.classList.add("live");
    const size = new ResizeObserver(resize);
    size.observe(canvas);
    canvas.addEventListener("webglcontextlost", e => {
      e.preventDefault(); rest(); size.disconnect(); off.abort();
      cancelAnimationFrame(raf); cancelAnimationFrame(due);
      canvas.classList.remove("live");
    }, { once: true });
    canvas.addEventListener("webglcontextrestored", () => start(canvas, art), { once: true });
    // What a redraw really costs: one pixel read back makes the GPU finish. Five samples spread over the
    // first 5 s; a slow machine gets half the frames, a very slow one keeps the picture it has.
    const costs = [], probe = new Uint8Array(4);
    let half = false;
    function timed() {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe); // what was pending is not ours
      const from = performance.now();
      flow(true); paint();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
      costs.push(performance.now() - from);
      if (costs.length < 5) return;
      const cost = costs.sort((a, b) => a - b)[2];
      half = cost > 14;
      if (cost > 40) rest();
    }
    const rest = every(FPS * look.speed, canvas, () => {
      n++;
      if (half && n % 2) return;
      if (button) hover += (button.matches(":hover") - hover) * .25;
      if (costs.length < 5 && n % FPS === 0) return timed();
      flow();
      if (!raf) paint();
    });
  }

  // the page paints first, the posters already look right; then the living parts arrive, button before scene
  const art = new Image();
  art.src = "scene.png"; // already here: it is the poster
  document.fonts.ready.then(() => requestAnimationFrame(() => setTimeout(async () => {
    await start(document.querySelector("[data-water=button]"));
    const scene = document.querySelector("[data-water=scene]");
    if (scene) art.decode().then(() => start(scene, art), () => {});
  }, 380))); // once the page has faded in
})();
