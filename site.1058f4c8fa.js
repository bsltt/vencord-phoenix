"use strict";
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
let lang = (localStorage.getItem("lang") || (navigator.language || "en")).toLowerCase().startsWith("es") ? "es" : "en";
const OS = {
  win: { file: "Pyra-Setup.exe", name: "Windows" },
  mac: { file: "Pyra-Setup.dmg", name: "macOS" },
  linux: { file: "Pyra-Setup-x86_64.AppImage", name: "Linux" },
};
const order = ["win", "mac", "linux"];
const ua = navigator.userAgent;
let cur = /Mac/.test(ua) && !/iPhone|iPad/.test(ua) ? "mac" : /Linux|X11/.test(ua) && !/Android/.test(ua) ? "linux" : "win";
let info = null, LOG = [];
try { LOG = JSON.parse(document.body.dataset.log); } catch {}

const $ = id => document.getElementById(id);
const group = document.querySelector(".group"), stage = $("stage");

function list(os) {
  const ol = document.createElement("ol");
  ol.className = "steps";
  ol.innerHTML = T[lang][os].map(s => `<li><span>${s}</span></li>`).join("");
  return ol;
}

function meta(os) {
  const f = info && info.files.find(x => x.name === OS[os].file);
  $("dl").setAttribute("aria-disabled", info && !f ? "true" : "false");
  $("meta").textContent = f ? `v${info.version} · ${(f.size / 1048576).toFixed(1)} MB` : info ? T[lang].soon : "";
}

function show(os, animate) {
  const dir = order.indexOf(os) >= order.indexOf(cur) ? 1 : -1;
  cur = os;
  group.style.setProperty("--i", order.indexOf(os));
  group.querySelectorAll("button").forEach(b => {
    const on = b.dataset.os === os;
    b.setAttribute("aria-selected", on);
    b.tabIndex = on ? 0 : -1;
  });
  $("dl").href = "downloads/" + OS[os].file;
  $("dl").setAttribute("download", "");
  $("dl-label").textContent = `${T[lang].get} ${OS[os].name}`;
  if (animate && !still.matches) {
    $("dl-label").animate([{ opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], { duration: 364, easing: "cubic-bezier(.23,1,.32,1)" });
    document.querySelector(".dl .ico").animate([{ transform: "scale(.92)" }, { transform: "none" }], { duration: 390, easing: "cubic-bezier(.23,1,.32,1)" });
  }
  $("note").innerHTML = T[lang][os + "Note"];
  if (animate && !still.matches) $("note").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
  meta(os);

  const next = list(os);
  stage.style.setProperty("--dir", dir);
  if (animate) {
    // old list leaves while the new one enters in the same grid cell: no layout jump
    stage.querySelectorAll(".steps:not(.out)").forEach(old => {
      old.classList.add("out");
      old.addEventListener("animationend", () => old.remove(), { once: true });
    });
    next.classList.add("in");
  } else {
    stage.replaceChildren();
  }
  stage.append(next);
}

group.querySelectorAll("button").forEach(b => b.addEventListener("click", () => b.dataset.os !== cur && show(b.dataset.os, true)));
$("dl").addEventListener("click", () => {
  const r = $("dl").getBoundingClientRect();
  document.dispatchEvent(new CustomEvent("pyra:flare", { detail: { x: r.left + r.width / 2, y: r.top + r.height / 2 } }));
});
group.addEventListener("keydown", e => {
  const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  if (!d) return;
  const os = order[(order.indexOf(cur) + d + 3) % 3];
  show(os, false); // keyboard: instant
  group.querySelector(`[data-os="${os}"]`).focus();
});

const still = matchMedia("(prefers-reduced-motion: reduce)");
// headline: wrap each word in a span so the words can rise in one after another
function words(el) {
  let i = 0;
  const walk = n => [...n.childNodes].forEach(c => {
    if (c.nodeType === 3) {
      const frag = document.createDocumentFragment();
      c.textContent.split(/(\s+)/).forEach(w => {
        if (!w) return;
        if (/^\s+$/.test(w)) return frag.append(w);
        const s = document.createElement("span");
        s.className = "wd"; s.style.setProperty("--i", i++); s.textContent = w;
        frag.append(s);
      });
      c.replaceWith(frag);
    } else walk(c);
  });
  walk(el);
}

function setLang(l) {
  lang = l;
  document.documentElement.lang = l;
  document.querySelectorAll("[data-t]").forEach(e => (e.innerHTML = T[l][e.dataset.t]));
  words(document.querySelector(".lede"));
  // changelog: site/changelog.json, baked into the page by tools/build_site.py
  // the newest version open, the rest folded into one line
  const entry = r => `<li><h3>${r.version}<time datetime="${r.date}">${new Date(r.date + "T12:00").toLocaleDateString(l, { day: "numeric", month: "short", year: "numeric" })}</time></h3><ul>${r[l].map(x => `<li>${x}</li>`).join("")}</ul></li>`;
  const [top, ...rest] = LOG;
  $("log").innerHTML = (top ? entry(top) : "") + (rest.length ? `<li class="old"><details><summary>${T[l].older}</summary><ol>${rest.map(entry).join("")}</ol></details></li>` : "");
  $("lang").textContent = T[l].other;
  show(cur, false);
}
$("lang").addEventListener("click", () => {
  const l = lang === "es" ? "en" : "es";
  localStorage.setItem("lang", l);
  setLang(l);
});


setLang(lang);
// reveal once the (preloaded, ~20 KB) font is ready so nothing jumps; never wait more than 400ms
Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 400))])
  .then(() => document.documentElement.classList.add("ready"));
// file sizes + version are baked into the page at publish time (tools/build_site.py): no extra request
try { const r = JSON.parse(document.body.dataset.files || "{}"); if (r.version) { info = r; meta(cur); } } catch {}

"use strict";
// The headline heats up like an ember near the pointer (or under a tap) and cools when it leaves.
// Idle, a slow spark crosses it now and then. Colour only: the letters never move, and every colour
// in the ramp reads on the dark page. Runs only while something is warm.
(() => {
  const el = document.querySelector(".lede"), still = matchMedia("(prefers-reduced-motion: reduce)");
  const REACH = 260;
  let words = [], at = null, to = null, want = 0, heat = 0, raf = 0, last = 0, idle = 0, visible = true, sweep = null;

  const measure = () => { const b = el.getBoundingClientRect(); words = [...el.querySelectorAll(".wd")].map(w => { const r = w.getBoundingClientRect(); return [w, r.left - b.left, r.top - b.top]; }); };
  const frame = ms => {
    raf = 0;
    const dt = last ? Math.min(.05, (ms - last) / 1000) : .016;
    last = ms;
    if (sweep) { // idle spark: left to right in 2.6 s, warm in the middle, cold at both ends
      sweep.t += dt / 2.6;
      to = [sweep.w * (sweep.t * 1.3 - .15), sweep.h * (.5 + .3 * Math.sin(sweep.t * 5))]; at = at || to.slice();
      want = .8 * Math.sin(Math.PI * Math.min(1, sweep.t));
      if (sweep.t >= 1) { sweep = null; want = 0; }
    }
    const k = 1 - Math.exp(-dt / .09), q = 1 - Math.exp(-dt / (want > heat ? .16 : .55)); // heats fast, cools slowly
    if (to) { at[0] += (to[0] - at[0]) * k; at[1] += (to[1] - at[1]) * k; }
    heat += (want - heat) * q;
    if (heat < .01 && !want) { heat = 0; at = null; last = 0; el.classList.remove("hot"); return rest(); }
    el.classList.add("hot");
    el.style.setProperty("--heat", heat.toFixed(3));
    for (const [w, x, y] of words) { w.style.setProperty("--x", (at[0] - x).toFixed(1) + "px"); w.style.setProperty("--y", (at[1] - y).toFixed(1) + "px"); }
    raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf) { if (!heat) measure(); raf = requestAnimationFrame(frame); } };
  const rest = () => { clearTimeout(idle); idle = setTimeout(spark, 7000); };
  const spark = () => {
    if (still.matches || document.hidden || !visible || want) return rest();
    sweep = { t: 0, w: el.offsetWidth, h: el.offsetHeight }; kick();
  };
  const point = e => {
    if (still.matches || !visible) return;
    const b = el.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    const far = Math.hypot(Math.max(0, -x, x - b.width), Math.max(0, -y, y - b.height));
    if (far > REACH) { if (!sweep) want = 0; return; }
    sweep = null; to = [x, y]; at = at || to.slice(); want = 1 - far / REACH;
    kick();
  };
  addEventListener("pointermove", point, { passive: true });
  addEventListener("pointerdown", point, { passive: true });
  addEventListener("pointerup", e => { if (e.pointerType !== "mouse") want = 0; }, { passive: true }); // a tap glows, then cools
  addEventListener("pointercancel", () => (want = 0), { passive: true });
  document.documentElement.addEventListener("pointerleave", () => (want = 0));
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(el);
  new MutationObserver(measure).observe(el, { childList: true }); // language switch
  addEventListener("resize", measure, { passive: true });
  idle = setTimeout(spark, 2600);
})();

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

  // pointing at the mark feeds the fire: more sparks, hotter core
  let hover = false;
  const mark = document.querySelector(".mark");
  if (mark) { mark.addEventListener("pointerenter", () => (hover = true)); mark.addEventListener("pointerleave", () => (hover = false)); }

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
    const fps = kind === "phoenix" ? 10 : 6.2;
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

"use strict";
// Pixel-art ember water. Every <canvas data-water> gets one WebGL context and three small passes:
//   water  caustics, depth and dither, redrawn 12 times a second (the expensive one, cached in a texture)
//   field  heat left by the pointer: stamped as a line between samples, spreads and cools by time
//   mix    palette + field -> screen, at display rate only while there is heat to show
// data-water = palette   data-px = CSS px per art pixel (so cost never grows with the DPR)
// The first frame is the same picture as the CSS poster (site/posters.json, tools/site_posters.py),
// so WebGL takes over without a flash. No WebGL, or a lost context: the poster simply stays.
(() => {
  const LOOKS = {
    abyss: { c: ["#120b0e", "#1c1015", "#22131a", "#2a161c", "#4a1d17", "#8a3519", "#c46a4a"], scale: 1, speed: 1 },
    button: { c: ["#ee5c35", "#f0603a", "#f2643f", "#f46a44", "#f87750", "#ff8d63", "#ffb48e"], scale: 1.4, speed: .77 },
  };
  const FPS = 12, STEP = 1 / 60, HORIZON = 72; // art px from the bottom where the sea has fully dissolved

  const VS = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  const HEAD = "precision highp float;uniform vec2 res;";
  const WATER = HEAD + `
uniform float t, scale, hz;
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return .5 * n(p) + .3 * n(p * 2.03 + 3.1) + .2 * n(p * 4.01 + 7.7); }
void main(){
  vec2 px = floor(gl_FragCoord.xy);
  float v = px.y / ${HORIZON}.;
  float b = fract(h(px) * .55 + fbm(px * .08 + t * .05) * .9);
  if (hz > .5 && v > 1.) { gl_FragColor = vec4(0., 1., b, 1.); return; }
  vec2 uv = px / scale + 200.;
  vec2 w = vec2(fbm(uv * .045 + t * .05), fbm(uv * .045 - t * .04 + 5.2));
  vec2 p = uv * .1 + w * 1.6 + vec2(t * .03, t * .02), i = floor(p), f = fract(p);
  float d1 = 9., d2 = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), o = .5 + .42 * sin(t * .7 + 6.2831 * h2(i + g));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
  float edge = d2 - d1, depth = fbm(uv * .045 + vec2(t * .02, -t * .015));
  float k = depth < .4 ? 0. : depth < .5 ? 1. : depth < .6 ? 2. : 3.;
  if (edge < .13) k = 4.;
  if (edge < .05) k = 5.;
  float gone = 0.;
  if (hz > .5) { // bright tones calm down first, then the water dissolves into the page
    if (b < clamp((v - .1) / .65, 0., 1.)) k = k > 3.5 ? 2. : min(k, 1.);
    gone = clamp((v - .35) / .65, 0., 1.);
    if (b < gone) k = 0.;
  }
  gl_FragColor = vec4(k / 8., min(edge, 1.), b, gone);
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
uniform sampler2D w, f; uniform float heat, hz, burst; uniform vec3 c[7];
void main(){
  vec4 a = texture2D(w, gl_FragCoord.xy / res), q = texture2D(f, gl_FragCoord.xy / res);
  float k = floor(a.r * 8. + .5), b = a.b - .5, s = q.r + q.g / 255.;
  if (heat > .02 && k > 3.5 && a.g < .05 + .06 * heat) k = max(k, 5.);
  // the crust cools before the cracks: as heat fades only the caustic lines keep glowing
  // only the cracks catch the ember: a thin glowing seam, the crust barely warms
  float glow = s * 1.5 - min(a.g, .5) * 1.4 + b * .18 * step(.02, s);
  if (s > .02) {
    if (glow > 1.) k = 6.; else if (glow > .6) k = max(k, 5.); else if (glow > .3) k = max(k, 4.);
    if (hz > .5 && a.a > .99) k = s + b * .5 > .4 ? (s > .6 ? 2. : 1.) : 0.;
    if (burst > .01 && hz > .5 && a.a > .99) k = max(k, floor(s * (a.g < .12 ? 6.5 : 3.) * burst)); // download: the cracks flare up around it // faint over the page, text stays readable
    else if (a.b < a.a * .8) k = min(k, 3.);
  }
  vec3 o = c[0];
  if (k > 5.5) o = c[6]; else if (k > 4.5) o = c[5]; else if (k > 3.5) o = c[4]; else if (k > 2.5) o = c[3]; else if (k > 1.5) o = c[2]; else if (k > .5) o = c[1];
  gl_FragColor = vec4(o, 1.);
}`;

  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const hot = document.querySelector(".dl");

  function start(canvas) {
    const look = LOOKS[canvas.dataset.water], horizon = "horizon" in canvas.dataset, px = +canvas.dataset.px;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power" });
    if (!gl) return;
    const program = fs => {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); });
      gl.bindAttribLocation(p, 0, "a");
      gl.linkProgram(p);
      return p;
    };
    const progs = [WATER, FIELD, MIX].map(program); // all compile in parallel, checked afterwards
    if (progs.some(p => !gl.getProgramParameter(p, gl.LINK_STATUS))) return;
    const [water, field, mix] = progs.map(p => { const u = {}; return { p, u: k => (k in u ? u[k] : (u[k] = gl.getUniformLocation(p, k))) }; });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(water.p); gl.uniform1f(water.u("scale"), look.scale); gl.uniform1f(water.u("hz"), +horizon);
    gl.useProgram(mix.p); gl.uniform3fv(mix.u("c"), look.c.flatMap(rgb)); gl.uniform1i(mix.u("w"), 0); gl.uniform1i(mix.u("f"), 1); gl.uniform1f(mix.u("hz"), +horizon);
    gl.uniform1f(mix.u("heat"), 0);

    const target = () => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
      return { tex, fb };
    };
    const base = target();
    let A = target(), B = target(), W = 0, H = 0;
    const draw = (p, fb) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };

    function resize() {
      const w = Math.max(8, Math.ceil(canvas.clientWidth / px)), h = Math.max(8, Math.ceil(canvas.clientHeight / px));
      if (w === W && h === H) return false;
      canvas.width = W = w; canvas.height = H = h;
      gl.viewport(0, 0, w, h);
      for (const x of [base, A, B]) {
        gl.bindTexture(gl.TEXTURE_2D, x.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, x.fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x.tex, 0);
        gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      }
      for (const { p, u } of [water, field, mix]) { gl.useProgram(p); gl.uniform2f(u("res"), w, h); }
      box = null;
      return true;
    }

    // pointer in art pixels (GL y runs bottom-up); the box is cached, reading layout per event is not free
    let box = null, to = null, at = null, cool = 0, heat = 0;
    addEventListener("scroll", () => (box = null), { passive: true });
    const aim = (e, jump) => {
      if (still.matches || lost) return;
      box = box || canvas.getBoundingClientRect();
      const p = [(e.clientX - box.left) / px, (box.bottom - e.clientY) / px];
      const m = horizon ? 12 : 1; // far from this canvas: nothing to draw
      if (p[0] < -m || p[1] < -m || p[0] > W + m || p[1] > H + m) return void (to = at = null);
      to = p;
      if (jump || !at) at = p.slice();
      cool = 2.2; // seconds until the last heat is gone
      kick();
    };
    // download pressed: a burst of heat where the button is, like the launcher finding an update
    let burst = 0, burstAt = null;
    document.addEventListener("pyra:flare", e => {
      if (still.matches || lost) return;
      box = box || canvas.getBoundingClientRect();
      burstAt = [(e.detail.x - box.left) / px, (box.bottom - e.detail.y) / px];
      burst = 1; cool = 2.6; kick();
    });
    addEventListener("pointermove", e => aim(e), { passive: true });
    addEventListener("pointerdown", e => aim(e, true), { passive: true });
    document.documentElement.addEventListener("pointerleave", () => (to = at = null));

    let hot4 = null; // x0 y0 x1 y1 of everything still warm: the field pass touches only that
    const ease = 1 - Math.exp(-STEP / .045); // the ember glides after the pointer, same speed at 60 or 144 Hz
    function stepField() {
      let ink = 0, a = [0, 0], b = [0, 0];
      if (to) {
        a = at; b = [at[0] + (to[0] - at[0]) * ease, at[1] + (to[1] - at[1]) * ease];
        const moved = Math.hypot(b[0] - a[0], b[1] - a[1]);
        ink = Math.min(.75, moved * 1.1); // standing still adds no heat
        at = b;
      }
      let size = horizon ? 3.2 : 3.;
      if (burst > 0) { // grows out from the button and fades
        a = b = burstAt; ink = Math.max(ink, burst * .95); size += horizon ? (1 - burst) * 26 + 6 : (1 - burst) * 60 + 8;
        burst = Math.max(0, burst - STEP / .7);
        hot4 = [Math.min(hot4 ? hot4[0] : W, a[0] - size), Math.min(hot4 ? hot4[1] : H, a[1] - size), Math.max(hot4 ? hot4[2] : 0, a[0] + size), Math.max(hot4 ? hot4[3] : 0, a[1] + size)];
      }
      hot4 = hot4 ? [hot4[0] - 1, hot4[1] - 1, hot4[2] + 1, hot4[3] + 1] : [W, H, 0, 0];
      if (ink) hot4 = [Math.min(hot4[0], a[0] - 6, b[0] - 6), Math.min(hot4[1], a[1] - 6, b[1] - 6), Math.max(hot4[2], a[0] + 6, b[0] + 6), Math.max(hot4[3], a[1] + 6, b[1] + 6)];
      const x = Math.max(0, Math.floor(hot4[0])), y = Math.max(0, Math.floor(hot4[1])), w = Math.min(W, Math.ceil(hot4[2])) - x, h = Math.min(H, Math.ceil(hot4[3])) - y;
      if (w <= 0 || h <= 0) return;
      gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, w, h);
      gl.useProgram(field.p);
      gl.uniform2f(field.u("p0"), a[0], a[1]); gl.uniform2f(field.u("p1"), b[0], b[1]);
      gl.uniform1f(field.u("ink"), ink); gl.uniform1f(field.u("size"), size);
      bind(0, A.tex); draw(field, B.fb); gl.disable(gl.SCISSOR_TEST);
      [A, B] = [B, A];
    }

    let clock = 0, last = 0, tick = -1, owed = 0, raf = 0, visible = true, lost = false, warm = 0;
    function frame(ms) {
      raf = 0;
      if (lost) return;
      const dt = last ? Math.min(.1, (ms - last) / 1000) : 0;
      last = ms; clock += dt * look.speed;
      let paint = resize();
      const now = Math.floor(clock * FPS);
      if (paint || now !== tick) {
        tick = now; paint = true;
        gl.useProgram(water.p); gl.uniform1f(water.u("t"), 40 + now / FPS); draw(water, base.fb);
        heat += ((hot && hot.matches(":hover") ? 1 : 0) - heat) * .25;
      }
      if (cool > 0) {
        cool -= dt; owed = Math.min(owed + dt, STEP * 4); paint = true;
        while (owed >= STEP) { owed -= STEP; stepField(); }
        if (cool <= 0) { hot4 = null; for (const x of [A, B]) { gl.bindFramebuffer(gl.FRAMEBUFFER, x.fb); gl.clear(gl.COLOR_BUFFER_BIT); } }
      }
      if (paint) {
        gl.useProgram(mix.p); gl.uniform1f(mix.u("heat"), heat); gl.uniform1f(mix.u("burst"), Math.max(burst, Math.min(1, cool / 2.6)) * (burstAt ? 1 : 0));
        bind(0, base.tex); bind(1, A.tex); draw(mix, null);
      }
      if (!warm++) canvas.classList.add("live");
      next();
    }
    // heat on screen: every display frame. Otherwise sleep until the next 12 fps tick.
    let nap = 0;
    const running = () => visible && !document.hidden && !still.matches && !lost;
    function next() {
      if (!running()) { last = 0; return; }
      if (cool > 0) return kick();
      nap = nap || setTimeout(() => { nap = 0; kick(); }, 1000 / FPS - 8);
    }
    const kick = () => { if (nap) { clearTimeout(nap); nap = 0; } if (!raf && !lost) raf = requestAnimationFrame(frame); };
    const wake = () => { last = 0; if (running()) kick(); };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(canvas);
    document.addEventListener("visibilitychange", wake);
    still.addEventListener("change", wake);
    new ResizeObserver(() => { box = null; if (Math.ceil(canvas.clientWidth / px) !== W || Math.ceil(canvas.clientHeight / px) !== H) kick(); }).observe(canvas);
    canvas.addEventListener("webglcontextlost", () => { lost = true; canvas.classList.remove("live"); });
    frame(performance.now()); // also the one frame reduced motion gets
  }

  document.querySelectorAll("canvas[data-water]").forEach(start);
})();
