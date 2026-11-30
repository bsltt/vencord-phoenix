"use strict";
const SB = '<a href="https://sunbird.tools/" rel="noopener noreferrer">sunbird.tools</a>';
const SRC = '<a href="https://sunbird.tools/" rel="noopener noreferrer">Sunbird</a> (<a href="https://github.com/sunbird-tools/sunbird" rel="noopener noreferrer">EUPL-1.2</a>)';
const T = {
  es: {
    lede: "Tus plugins, <em>otra vez en Discord.</em>", how: "Cómo se instala",
    foot: `Usa ${SRC}. Sin relación con Discord.`, other: "English",
    get: "Descargar para", soon: "Disponible en unos minutos",
    win: ["Abre el instalador.", "Elige tus plugins e instala.", "Abre <b>Discord Phoenix (Vencord)</b>."],
    winNote: `¿No tienes Discord Phoenix? Está en ${SB}.`,
    mac: ["Arrastra la app a <b>Aplicaciones</b>.", "La primera vez: <b>clic derecho → Abrir</b>.", "Instala y abre <b>Sunbird</b>."],
    macNote: `Hace falta Discord Phoenix (${SB}) y un Mac M1 o más nuevo.`,
    linux: ["Hazlo ejecutable: <code>chmod +x</code>", "Ábrelo e instala.", "Abre <b>Sunbird</b> desde el menú."],
    linuxNote: `Hace falta el AppImage de Discord Phoenix (${SB}).`,
  },
  en: {
    lede: "Your plugins, <em>back in Discord.</em>", how: "How to install",
    foot: `Built on ${SRC}. Not affiliated with Discord.`, other: "Español",
    get: "Download for", soon: "Ready in a few minutes",
    win: ["Open the installer.", "Pick your plugins and install.", "Open <b>Discord Phoenix (Vencord)</b>."],
    winNote: `No Discord Phoenix yet? Get it at ${SB}.`,
    mac: ["Drag the app to <b>Applications</b>.", "First time: <b>right-click → Open</b>.", "Install, then open <b>Sunbird</b>."],
    macNote: `Needs Discord Phoenix (${SB}) and an M1 Mac or newer.`,
    linux: ["Make it executable: <code>chmod +x</code>", "Open it and install.", "Open <b>Sunbird</b> from your app menu."],
    linuxNote: `Needs the Discord Phoenix AppImage (${SB}).`,
  },
};
let lang = (localStorage.getItem("lang") || (navigator.language || "en")).toLowerCase().startsWith("es") ? "es" : "en";
const OS = {
  win: { file: "VencordPhoenix-Setup.exe", name: "Windows" },
  mac: { file: "VencordPhoenix-Setup.dmg", name: "macOS" },
  linux: { file: "VencordPhoenix-Setup-x86_64.AppImage", name: "Linux" },
};
const order = ["win", "mac", "linux"];
const ua = navigator.userAgent;
let cur = /Mac/.test(ua) && !/iPhone|iPad/.test(ua) ? "mac" : /Linux|X11/.test(ua) && !/Android/.test(ua) ? "linux" : "win";
let info = null;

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
  $("meta").textContent = f ? `${(f.size / 1048576).toFixed(1)} MB · v${info.version}` : info ? T[lang].soon : "";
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
    $("dl-label").animate([{ opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "cubic-bezier(.23,1,.32,1)" });
    document.querySelector(".dl .ico").animate([{ transform: "scale(.92)" }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.23,1,.32,1)" });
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
  $("lang").textContent = T[l].other;
  show(cur, false);
}
$("lang").addEventListener("click", () => {
  const l = lang === "es" ? "en" : "es";
  localStorage.setItem("lang", l);
  setLang(l);
});

// Title: one span per letter so it can rise in, with the delay running across both words
let li = 0;
document.querySelectorAll("#title .w").forEach(w => {
  w.innerHTML = [...w.textContent].map(ch => `<span class="c" style="--i:${li++}">${ch}</span>`).join("");
});
document.getElementById("title").setAttribute("aria-label", "Vencord Phoenix");

setLang(lang);
// reveal once the font is ready so nothing jumps; never wait more than 700ms
Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 700))])
  .then(() => requestAnimationFrame(() => document.documentElement.classList.add("ready")));
fetch("downloads/latest.json", { cache: "no-store" })
  .then(r => (r.ok ? r.json() : Promise.reject()))
  .then(r => { if (r.version) { info = r; meta(cur); } })
  .catch(() => {});
