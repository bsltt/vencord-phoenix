"use strict";
// Pixel-art water: animated cellular caustics, depth bands and ring foam, drawn at low
// resolution and scaled up with nearest-neighbour. Every <canvas data-water> gets one.
//   data-water="ember|ocean|flame"  palette     data-px="4"   CSS pixels per art pixel
//   data-res="16"                   fixed art resolution (instead of data-px)
(() => {
  const PALETTES = {
    // deep -> shallow, caustic, caustic hot, foam
    abyss: ["#120b0e", "#1c1015", "#22131a", "#2a161c", "#4a1d17", "#8a3519", "#c46a4a"],
    ember: ["#1a0f13", "#251319", "#341920", "#4a2122", "#8a3219", "#f2643f", "#ffe1d2"],
    ocean: ["#1b2f56", "#1b345f", "#18467e", "#1e579c", "#0098db", "#0cdbee", "#ffffff"],
    button: ["#ee5c35", "#f0603a", "#f2643f", "#f46a44", "#f87750", "#ff8d63", "#ffb48e"],
    flame: ["#8c2f17", "#a8381a", "#c4441f", "#de5427", "#f2643f", "#ffb38a", "#fff1e6"],
  };
  const SETTINGS = { abyss: { scale: 1.0, foam: 0. }, button: { scale: 1.4, foam: 0. }, ember: { scale: 1.0, foam: 0.75 }, ocean: { scale: 1.6, foam: 0.8 }, flame: { scale: 2.6, foam: 0.35 } };

  const VS = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  const FS = `precision mediump float;
uniform vec2 res; uniform float t, scale, foam, hz, heat; uniform vec3 cbg; uniform vec3 tr[28];
uniform vec3 c0, c1, c2, c3, c4, c5, c6;
float b2(vec2 a){ a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
float bayer(vec2 a){ return b2(.5 * a) * .25 + b2(a); }
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 h2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return .5 * n(p) + .3 * n(p * 2.03 + 3.1) + .2 * n(p * 4.01 + 7.7); }
vec2 cells(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), o = h2(i + g);
    o = .5 + .42 * sin(t * .7 + 6.2831 * o);
    float d = length(g + o - f);
    if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  return vec2(a, b); }
void main(){
  vec2 px = floor(gl_FragCoord.xy);
  vec2 uv = px / scale;
  vec2 w = vec2(fbm(uv * .045 + t * .05), fbm(uv * .045 - t * .04 + 5.2));
  vec2 c = cells(uv * .1 + w * 1.6 + vec2(t * .03, t * .02));
  float edge = c.y - c.x;
  float depth = fbm(uv * .045 + vec2(t * .02, -t * .015));
  float fm = fbm(uv * .05 + vec2(-t * .04, t * .03) + 9.);
  vec3 col = depth < .4 ? c0 : depth < .5 ? c1 : depth < .6 ? c2 : c3;
  if (edge < .13) col = c4;
  if (edge < .05) col = c5;
  if (foam > 0. && fm > 1. - foam * .5) {
    vec2 q = (px + vec2(t * 3., t * 2.)) / 4.;
    vec2 k = floor(q);
    float r = length(fract(q) - .5);
    if (h(k) > .3 && r > .2 && r < .5) col = c6; else if (edge < .2) col = c5;
  }
  if (heat > 0. && edge < .06 + .04 * heat) col = c5;
  float b = fract(h(px) * .55 + fbm(px * .08 + t * .05) * .9), v = gl_FragCoord.y / res.y, k2 = 0.;
  if (hz > .5) {
    // horizon in two passes: bright tones calm down first, then the water dissolves into the page
    float k1 = clamp((v - .04) / .26, 0., 1.);
    if (b < k1) col = (col == c6 || col == c5 || col == c4) ? c2 : col == c3 ? c1 : col;
    k2 = clamp((v - .14) / .26, 0., 1.);
    if (b < k2) col = cbg;
  }
  // boat wake: every trail point spreads and fades, so together they open into a V
  // with churned foam along the path and two foam arms at the spreading edge
  float s = 0.;
  for (int i = 0; i < 28; i++) {
    float a = t - tr[i].z;
    if (a >= 0. && a < 2.) {
      float r = 1. + a * 7., d = length((px - tr[i].xy) * vec2(1., 1.6)), f = 1. - a / 2.;
      float rim = 1. - abs(d - r) / 1.5, core = 1. - d / (r * .55);
      s = max(s, max(rim * f, core * f * .9));
    }
  }
  if (s > 0. && b >= k2) {
    float bub = h(floor(px * .5) + floor(t * 8.));
    if (s > .72 && bub > .3) col = c6;
    else if (s > .42 + b * .3) col = bub > .55 ? c6 : c5;
    else if (s > .12 + b * .4) col = c4;
  }
  gl_FragColor = vec4(col, 1.);
}`;

  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const FPS = 12; // stepped like pixel animation; also keeps the GPU cost tiny

  function start(canvas) {
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) return canvas.classList.add("no-gl");
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return canvas.classList.add("no-gl");
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const name = canvas.dataset.water in PALETTES ? canvas.dataset.water : "abyss";
    const u = k => gl.getUniformLocation(prog, k);
    PALETTES[name].forEach((hex, i) => gl.uniform3fv(u("c" + i), rgb(hex)));
    gl.uniform1f(u("scale"), SETTINGS[name].scale);
    gl.uniform1f(u("foam"), SETTINGS[name].foam);
    gl.uniform1f(u("hz"), "horizon" in canvas.dataset ? 1 : 0);
    gl.uniform3fv(u("cbg"), rgb(canvas.dataset.bg || "#120b0e"));
    const uRes = u("res"), uT = u("t"), uHeat = u("heat"), uTr = u("tr");
    const seed = Math.random() * 100;
    let now = seed, heat = 0, prev = null, ti = 0;
    const N = 28, tr = new Float32Array(N * 3).fill(-999); // wake trail: x, y, birth time
    const dl = document.querySelector(".dl");

    // pointer -> art pixels (GL y runs bottom-up)
    const toArt = e => {
      const r = canvas.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * canvas.width, (1 - (e.clientY - r.top) / r.height) * canvas.height];
    };
    // the pointer is the boat: drop a trail point every ~1.5 art px it travels
    const move = e => {
      const p = toArt(e);
      if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 1.5) return;
      prev = p;
      tr.set([p[0], p[1], now], (ti++ % N) * 3);
      kick();
    };
    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerdown", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => (prev = null));

    function size() {
      const fixed = +canvas.dataset.res;
      const px = +canvas.dataset.px || 4;
      const w = fixed || Math.max(8, Math.round(canvas.clientWidth / px));
      const h = fixed || Math.max(8, Math.round(canvas.clientHeight / px));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      gl.uniform2f(uRes, w, h);
    }
    function draw(ms) {
      size();
      now = seed + Math.floor((ms / 1000) * FPS) / FPS;
      // the download button heats the water while hovered
      heat += ((dl && dl.matches(":hover") ? 1 : 0) - heat) * 0.25;
      gl.uniform1f(uT, now);
      gl.uniform1f(uHeat, heat);
      gl.uniform3fv(uTr, tr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    let visible = true, raf = 0, last = -1;
    const loop = ms => {
      raf = 0;
      const step = Math.floor(ms / (1000 / FPS));
      if (step !== last) { last = step; draw(ms); }
      if (visible && !document.hidden && !still.matches) raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }).observe(canvas);
    document.addEventListener("visibilitychange", kick);
    still.addEventListener("change", kick);
    new ResizeObserver(() => draw(performance.now())).observe(canvas);
    draw(0); // reduced motion still gets one frame
    kick();
  }

  document.querySelectorAll("canvas[data-water]").forEach(start);
})();
