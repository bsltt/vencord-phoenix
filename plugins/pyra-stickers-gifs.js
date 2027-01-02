// @description Pyra: stickers & GIFs: Every sticker and GIF you like in one panel: click the flame in the chat bar, or type ;;word to send your best match
// @version 4.1.0
// @author Pyra
// @permissions gateway discord http messages
"use strict";
(() => {
  /* ── shared: base ── */
  const { gateway } = phoenix;
  const log = (m) => phoenix.log.info(`[Pyra] ${m}`);
  const sw = (title, description, def = true, onChange) => ({ type: "switch", title, description, default: def, onChange });
  // what a cached row holds; a damaged one is skipped, the rest still load
  const parsed = (v) => { try { return JSON.parse(v); } catch { return null; } };
  const reqPath = (r) => String(r?.path ?? r?.url ?? "").replace(/^https?:\/\/[^/]+(\/api\/v\d+)?/, "");

  /* ── shared: api ── */
  /* Anti-ban: every request this plugin makes goes through one serial queue, spaced like
     a human-driven client, honours 429 retry_after, and gives up instead of hammering. */
  const GAP_MS = 450;
  let chain = Promise.resolve();
  let lastAt = 0;
  let coolUntil = 0;
  const api = (method, path, body) => {
    const run = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const wait = Math.max(lastAt + GAP_MS, coolUntil) - Date.now();
        if (wait > 0) await phoenix.sleep(wait);
        lastAt = Date.now();
        const res = await (body === undefined ? phoenix.discord[method](path) : phoenix.discord[method](path, body));
        if (res.status !== 429) return res;
        let after = 5;
        try { after = Math.min(60, Number(res.json()?.retry_after) || 5); } catch {}
        coolUntil = Date.now() + after * 1000 + 300;
        log(`rate limited on ${path}, backing off ${after}s`);
      }
      return { ok: false, status: 429, json: () => null };
    };
    const p = chain.then(run, run);
    chain = p.catch(() => {});
    return p;
  };

  /* ── shared: me ── */
  /* Your real account, asked from Discord's server: what Phoenix keeps on
     this PC can be overridden, and trusting it sends stickers Discord then refuses. */
  let premium = null; // null = not known yet: treated as no Nitro (links always work)
  let me = null;
  const readMe = () =>
    api("get", "/users/@me").then((r) => { const u = r?.ok === false ? null : r?.json?.(); if (u?.id) { premium = u.premium_type ?? 0; me = u.id; if (u.locale && u.locale !== phoenix.storage.get("lang")) phoenix.storage.set("lang", u.locale); } }).catch(() => {});
  if (gateway.readySupplemental) phoenix.on(gateway.readySupplemental, readMe);
  phoenix.onAccountSwitch?.(readMe);
  readMe();

  /* ── shared: stickers ── */
  /* Every server sticker you can see (from the local cache + live guild events). */
  const stickers = new Map(); // id -> {id,name,format_type,guild,tags,description}
  const unpad = (s) => s.replace(/^0+/, "");
  let stickerIndex = null;
  const addStickers = (guild, list) => {
    for (const s of list ?? []) if (s?.id) stickers.set(s.id, { id: s.id, name: s.name, format_type: s.format_type, guild: s.guild_id ?? guild, tags: s.tags ?? "", description: s.description ?? "" });
    stickerIndex = null;
  };
  const loadStickers = () =>
  phoenix.stores
    .sql("SELECT k AS g, json_extract(CAST(v AS TEXT),'$.stickers') AS s FROM guilds")
    .then((rows) => { for (const { g, s } of rows) if (s) addStickers(unpad(g), parsed(s)); })
    .catch(() => {});
  if (gateway.guildCreate) phoenix.on(gateway.guildCreate, (g) => addStickers(g?.id, g?.stickers));
  if (gateway.readySupplemental) phoenix.on(gateway.readySupplemental, loadStickers);
  loadStickers();
  // Lottie (format 3) can't be shown as an image; everything else can.
  // The CDN refuses .gif for APNG stickers (415) but serves animated WebP: ~3x smaller than
  // the APNG and every client animates it like a GIF. GIF stickers stay GIF; Lottie can't.
  const stickerLink = (id, f) =>
    f === 4
      ? `https://media.discordapp.net/stickers/${id}.gif?size=160`
      : f === 3
        ? `https://media.discordapp.net/stickers/${id}.json`
        : `https://media.discordapp.net/stickers/${id}.webp?size=160${f === 2 ? "&animated=true" : ""}`;

  // Masked link: the chat shows only the animated image, not a long URL.
  const maskSticker = (s) => `[${(s.name || "sticker").replace(/[\[\]()]/g, "")}](${stickerLink(s.id, s.format_type)})`;

  /* ── Pyra: stickers & GIFs ── */
  // Your Discord's language, known once it has answered (see parts/me.js): the settings follow it from the next start.
  const LANG = { es: 0, de: 2 }[String(phoenix.storage.get("lang")).slice(0, 2)] ?? 1;
  const t = (...said) => said[LANG];
  // Until 4.0.3 the buttons to hide were one list. Read it once, so what you chose there carries over.
  const hideWas = phoenix.storage.get("hide_split") ? null : phoenix.settings.define({ hide: { type: "multiselect", title: "-", options: ["gift", "gif", "sticker"].map((value) => ({ value })), default: ["gift", "gif", "sticker"] } }).hide;
  // Every group opens with a card that says what it is for; below it, one line per control.
  const group = (title, description) => ({ type: "notice", title, description });
  // Sunbird writes a button's first line on the left and its title on the button itself
  const act = (title, label, about, onPress) => ({ type: "button", title: label, description: `${title}\n${about}`, onPress });
  const S = phoenix.settings.define({
    on_panel: group(t("Panel de Pyra", "Pyra's panel", "Pyras Panel"), t("Tus stickers y GIFs, a un clic.", "Your stickers and GIFs, one click away.", "Deine Sticker und GIFs, einen Klick entfernt.")),
    button: sw(t("Mostrar la llama", "Show the flame", "Flamme zeigen"), t("El botón del chat que abre el panel", "The button in the chat bar that opens the panel", "Der Knopf in der Chatleiste, der das Panel öffnet"), true, () => settle()),
    button_color: { type: "color", title: t("Color de la llama", "Flame color", "Farbe der Flamme"), default: "#F2643F", onChange: () => flare() },
    shortcut: { type: "text", title: t("Atajo de teclado", "Keyboard shortcut", "Tastenkürzel"), description: t("Por ejemplo ctrl+shift+g. Vacío: ninguno", "For example ctrl+shift+g. Empty: none", "Zum Beispiel ctrl+shift+g. Leer: keins"), default: "", onChange: () => bindShortcut() },

    on_bar: group(t("Botones de Discord", "Discord's buttons", "Discords Knöpfe"), t("Quita del chat los que no usas. Con un tema de Sunbird puesto, GIF y Stickers se quedan.", "Take the ones you don't use out of the chat bar. GIF and Stickers stay while a Sunbird theme is on.", "Nimm aus der Chatleiste, was du nicht brauchst. GIF und Sticker bleiben, solange ein Sunbird-Theme an ist.")),
    hide_gift: sw(t("Ocultar Regalo", "Hide Gift", "Geschenk ausblenden"), undefined, true, () => settle(true)),
    hide_gif: sw(t("Ocultar GIF", "Hide GIF", "GIF ausblenden"), undefined, true, () => settle(true)),
    hide_sticker: sw(t("Ocultar Stickers", "Hide Stickers", "Sticker ausblenden"), undefined, true, () => settle(true)),

    on_words: group(t("Buscar sin abrir el panel", "Search without the panel", "Suchen ohne Panel"), t("Escribe ;;triste y Enter: se manda tu mejor opción. ;;triste 3 manda la tercera.", "Type ;;sad and Enter: your best match is sent. ;;sad 3 sends the third one.", "Tippe ;;sad und Enter: dein bester Treffer wird geschickt. ;;sad 3 schickt den dritten.")),
    words: sw(t("Usar ;;palabra", "Use ;;word", ";;wort benutzen")),
    gif_search: sw(t("Los tuyos primero", "Yours first", "Deine zuerst"), t("También al buscar en los GIFs de Discord", "In Discord's own GIF search too", "Auch in Discords eigener GIF-Suche")),
    style: {
      type: "select",
      title: t("Estilo preferido", "Preferred style", "Bevorzugter Stil"),
      default: "auto",
      options: [{ value: "auto", label: t("El que mejor quede", "Best match", "Was am besten passt") }, { value: "cute", label: t("Tierno", "Cute", "Süß") }, { value: "general", label: t("Juegos, anime y memes", "Games, anime, memes", "Spiele, Anime, Memes") }]
    },

    on_learn: group(t("Lo que aprende", "What it learns", "Was es lernt"), t("Para acertar más con tu humor. Nada sale de tu PC.", "To match your humor better. Nothing leaves your PC.", "Um deinen Humor besser zu treffen. Nichts verlässt deinen PC.")),
    learn_mine: sw(t("De los GIFs que mandas", "From the GIFs you send", "Aus GIFs, die du schickst")),
    learn_friends: sw(t("De los GIFs que te mandan", "From the GIFs you get", "Aus GIFs, die du bekommst")),
    forget: act(t("Empezar de cero", "Start over", "Neu anfangen"), t("Olvidar", "Forget", "Vergessen"), t("Tus favoritos se quedan. Pulsa dos veces", "Your favorites stay. Press twice", "Deine Favoriten bleiben. Zweimal drücken"), () => forget()),
    bring_back: act(t("Sugerencias borradas", "Deleted suggestions", "Gelöschte Vorschläge"), t("Recuperar", "Bring back", "Zurückholen"), t("Vuelven a salir al buscar", "They show up in searches again", "Sie tauchen wieder in der Suche auf"), () => bringBack()),

    on_fix: group(t("¿Algo no está en su sitio?", "Something out of place?", "Etwas nicht an seinem Platz?"), t("Pyra lo revisa sola. Este botón lo hace ahora mismo.", "Pyra checks by itself. This button does it right now.", "Pyra prüft das von selbst. Dieser Knopf tut es sofort.")),
    repair: act(t("Llama, botones y favoritos", "Flame, buttons and favorites", "Flamme, Knöpfe und Favoriten"), t("Reparar", "Repair", "Reparieren"), t("Los pone otra vez como los elegiste", "Puts them back the way you chose", "Stellt sie wieder so ein, wie du sie gewählt hast"), () => repair())
  });
  if (hideWas) {
    for (const k of ["gift", "gif", "sticker"]) if (!hideWas.includes(k)) S[`hide_${k}`] = false;
    phoenix.storage.set("hide_split", 1);
  }
  /* ───────────────────────── ";;word" ─────────────────────────
     Say what you feel, get the best of YOUR stickers / starred GIFs / GIFs you've sent. */
  const DICT = /*DICT*/{"syn":[["sad","triste","cry","llorar","llorando","crying","sob","tears","depre","😢","😭","depresion","sadge","pain","dolor","bajon","deprimido","llorón","llorona","snif",";-;",":c"],["happy","feliz","alegre","yay","contento","😄","😊","contenta","smile","sonrisa","sonreir","glad","joy","alegria","genial","wiii"],["laugh","laughing","risa","reir","jaja","lol","lmao","lmfao","xd","funny","dead","crying laughing","haha","😂","🤣","💀","riendo","jajaja","jsjs","xdd","gracioso","chistoso","kek","kekw","icant","ded","hahaha","omegalul"],["angry","enojado","mad","rage","furioso","😡","😠","enojada","furiosa","enojo","bravo","molesto","molesta","irritado","grr","hate","odio","annoyed","pissed"],["love","amor","te amo","heart","corazon","❤️","🥰","😍","teamo","kiss","beso","besos","hug","abrazo","abrazos","crush","enamorado","enamorada","cariño","mwah","ily"],["shock","shocked","sorpresa","sorprendido","omg","wow","what","wtf","que","stare","😱","😮","sorprendida","queee","noway","shook","asombro","impactado"],["scared","miedo","terror","fear","😨","susto","asustado","asustada","panico","aterrado","spooky"],["sleep","dormir","sueño","tired","cansado","😴","sueno","cansada","zzz","gn","buenasnoches","mimir","mimimi","sleepy","nap","siesta"],["dance","bailar","baile","party","fiesta","💃","bailando","perreo","vibe","vibing","groove"],["hi","hola","hello","hey","wave","saludo","👋","saludos","buenas","wenas","holi","hii","yo","sup"],["bye","adios","chao","goodbye","👋","chau","bai","nos vemos","cya","hasta luego"],["thanks","gracias","thank you","ty","🙏","thank","thx","agradecido","grateful","arigato"],["yes","si","ok","okay","sure","👍","dale","vale","bueno","simon","claro","yep","yeah","yup","obvio","facts","real","true"],["no","nope","nah","hell nah","never","👎","nel","nunca","jamas","nao"],["cringe","verguenza","awkward","eww","ew","asco","gross","disgust","😬","🤢","incomodo","guacala","yikes"],["sus","sospechoso","suspicious","🤨","sussy","hmmm","sideeye","side eye"],["bruh","bro","hermano","brother","😐","bruv","dude","wey","weon","wn","mano"],["dead","muerto","rip","💀","muerta","skull","morido","me mori","xdead"],["eat","comer","hungry","hambre","food","comida","🍔","yum","rico","delicioso","munch","nom","money","dinero","plata","rich","millonario","cash","bag","paid"],["cool","chido","nice","genial","😎","facha","drip","swag","fire","god","goat","bacan","chevere","padre"],["think","pensar","hmm","thinking","🤔","pensando","think about it","idk","nose"],["cute","lindo","tierno","aww","🥺","linda","tierna","kawaii","uwu","adorable","precioso","cutie"],["crazy","loco","loca","insane","locura","demente","unhinged","psycho"],["win","ganar","gane","winner","victory","gg","ez","lets go","vamos"],["lose","perder","perdi","loser","fail","L","ratio"],["bored","aburrido","aburrida","meh","boring"],["sorry","perdon","lo siento","perdona","disculpa","sowwy"],["please","porfa","porfavor","pls","plz","plis"],["hype","emocionado","excited","pog","poggers","letsgo","lessgo","hyped"],["cool down","calm","calma","chill","relax","tranqui","tranquilo"],["confused","confundido","confundida","huh","que cosa","eh","what the"],["nervous","nervioso","nerviosa","ansioso","ansiedad","sweating"],["proud","orgulloso","orgullosa","proud of you","bien hecho","good job"]],"emo":{"laugh":"laugh laughing lol lmao lmfao jaja jeje haha hehe xd risa reir funny kek 😂 🤣 jsjsjs xdd kekw icant ded omegalul riendo gracioso chistoso hahaha jajaja","sad":"sad triste cry crying llorar llorando sob depre tears pain 😢 😭 sadge depresion bajon deprimido snif llorón","angry":"angry mad enojado rage furioso enojo grr grrr 😡 😠 bravo molesto molesta irritado hate odio annoyed pissed","shock":"shock shocked omg wow what wtf sorprendido noway como queee 😱 😮 shook asombro impactado sorprendida","love":"love amor teamo heart corazon kiss beso hug abrazo 🥰 ❤️ 😍 crush enamorado enamorada mwah ily besos abrazos","disgust":"eww ew asco gross cringe disgust disgusting guacala 🤢 yikes asqueroso","stare":"stare mirada sus sospechoso sideeye side eye ojo watching 🤨 👀 hmmm juzgando judging","confused":"huh confused confundido que what eh hmm ??? ❓ confundida","scared":"scared miedo susto fear terror 😨 😱 asustado asustada panico aterrado spooky","sleep":"sleep dormir sueno tired cansado gn noches zzz 😴 mimir sleepy nap siesta","happy":"happy feliz yay contento smile sonrisa alegre 😊 😄 glad joy alegria wiii contenta","hype":"hype letsgo vamos pog yeah lessgo emocionado excited 🔥 poggers hyped lets_go","dance":"dance bailar baile party fiesta 💃 perreo vibe vibing","wave":"hi hola hello hey wave adios bye chao saludo 👋 buenas wenas holi hii sup","yes":"yes si ok okay sure dale vale bien approved deal 👍 simon claro yep yup obvio facts real true","no":"no nope nah nel never nunca 👎 jamas nao","think":"think hmm pensar thinking pensando 🤔 idk nose","cool":"cool chido nice genial facha drip swag 😎 fire goat bacan chevere padre","dead":"dead muerto rip skull ded 💀 morido me_mori","eat":"eat comer hungry hambre food comida yum rico delicioso munch nom","smug":"smug devious evil malvado hehe sly presumido creido","plead":"please porfa porfavor pls plead plz 🥺 plis","bruh":"bruh bro brother hermano really fr seriously serio 😐 bruv dude wey weon","sorry":"sorry perdon losiento perdona disculpa sowwy","nervous":"nervous nervioso awkward incomodo 😅 nerviosa ansioso ansiedad sweating","pray":"pray gracias thanks thank ty grateful 🙏 agradecido arigato"},"alias":{"speed":"ishowspeed","ishow":"ishowspeed","kai":"kai cenat","cenat":"kai cenat","flight":"flight reacts","duke":"duke dennis","miku":"hatsune miku","teto":"kasane teto","pika":"pikachu","gato":"cat","gatos":"cat","perro":"dog","mono":"monkey","pokemon":"pokemon","chiikawa":"chiikawa","kirbo":"kirby","perrito":"dog","gatito":"cat","michi":"cat","michis":"cat","kitty":"cat","perros":"dog","doggo":"dog","monke":"monkey","chango":"monkey","bob":"spongebob","esponja":"spongebob","patricio":"patrick","hellokitty":"hello kitty","kuromi":"kuromi sanrio","melody":"my melody sanrio","cinnamoroll":"cinnamoroll sanrio","usagi":"chiikawa usagi","hachiware":"chiikawa","poke":"pokemon","rana":"frog","sapo":"frog","pato":"duck","conejo":"bunny","oso":"bear","capy":"capybara","carpincho":"capybara","gojo":"gojo jujutsu","luffy":"luffy one piece","goku":"goku dragon ball","adin":"adin ross","auron":"auronplay"},"stop":["gif","gifs","view","media","tenor","klipy","giphy","com","www","https","http","cdn","discordapp","net","attachments","images","image","png","jpg","jpeg","webp","mp4","the","a","an","of","to","and","in","is","my","me","you","i","de","la","el","en"]}/*END_DICT*/;
  const SYN = DICT.syn;
  const synOf = new Map();
  for (const group of SYN) for (const w of group) synOf.set(w, group);
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const words = (s) => norm(s).split(/[^\p{L}\p{N}\p{Extended_Pictographic}]+/u).filter(Boolean);
  // fuzzy: "lmfaoo" = "lmfao", "brooo" = "bro", "jajajaj" = "jaja", 1 typo allowed (2 on long words)
  const sqMemo = new Map();
  const squeeze = (w) => {
    let r = sqMemo.get(w);
    if (r === undefined) { r = squeezeRaw(w); if (sqMemo.size > 3000) sqMemo.clear(); sqMemo.set(w, r); }
    return r;
  };
  const squeezeRaw = (w) => {
    const x = w.replace(/(.)\1+/gu, "$1");
    if (/^(?:[jh][aeiou]){2,}[jh]?$/.test(x) || /^(?:ja|je|ha|he|ka|js|sj)+[jhs]?$/.test(x)) return "jaja";
    if (/^l+m+f*a+o+$/.test(w) || /^lmf?ao+$/.test(x)) return "lmao";
    if (/^x+d+$/.test(w)) return "xd";
    return x;
  };
  const lev = (a, b) => {
    if (Math.abs(a.length - b.length) > 2) return 9;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < low) low = cur[j]; }
      if (low > 2) return 9; // only distances 0..2 matter
      prev = cur;
    }
    return prev[b.length];
  };
  // 1 = same word, 0.6 = close (typo / prefix), 0 = different. Memoized: the same few query
  // words get compared against the same few thousand tokens, so repeats are a Map lookup.
  const fzCache = new Map();
  const fuzzy = (a, b) => {
    const k = a + "" + b;
    let r = fzCache.get(k);
    if (r === undefined) {
      r = fuzzyRaw(a, b);
      if (fzCache.size > 8000) fzCache.clear();
      fzCache.set(k, r);
    }
    return r;
  };
  const fuzzyRaw = (a, b) => {
    if (a === b) return 1;
    const x = squeeze(a), y = squeeze(b);
    if (x === y) return 1;
    const n = Math.min(x.length, y.length);
    if (n < 3 || (x[0] !== y[0] && Math.abs(x.length - y.length) > 0 && n < 7)) return 0; // cheap reject
    if (n >= 4 && lev(x, y) <= (n >= 7 ? 2 : 1)) return 0.6;
    if (n >= 3 && (x.startsWith(y) || y.startsWith(x))) return 0.6;
    return 0;
  };
  const synFor = (q) => {
    const direct = synOf.get(q);
    if (direct) return direct;
    for (const [w, g] of synOf) if (w.length > 1 && fuzzy(q, w) === 1) return g;
    for (const [w, g] of synOf) if (w.length > 3 && fuzzy(q, w)) return g;
    return [];
  };

  /* ── Your pool: GIFs you starred in the picker (synced from your account), GIFs you send
     yourself, and the stickers you use most. ";;word" only ever picks from YOUR stuff, so it is
     instant (no search, no extra request) and it's your humor, not random web memes. ── */
  // a damaged entry (another kind of value than expected) counts as missing
  const st = (k, d) => { const v = phoenix.storage.get(k); return v != null && typeof v === typeof d && Array.isArray(v) === Array.isArray(d) ? v : d; };
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const b64bytes = (s) => {
    const clean = s.replace(/[^A-Za-z0-9+/]/g, "");
    const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
    let buf = 0, bits = 0, o = 0;
    for (let i = 0; i < clean.length; i++) {
      buf = (buf << 6) | B64.indexOf(clean[i]);
      bits += 6;
      if (bits >= 8) { bits -= 8; out[o++] = (buf >> bits) & 255; }
    }
    return out.subarray(0, o);
  };
  const utf8 = (b) => {
    let s = "";
    for (let i = 0; i < b.length; ) {
      const c = b[i++];
      if (c < 128) s += String.fromCharCode(c);
      else if (c < 224) s += String.fromCharCode(((c & 31) << 6) | (b[i++] & 63));
      else if (c < 240) s += String.fromCharCode(((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63));
      else { const cp = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63); s += String.fromCodePoint(cp); }
    }
    return s;
  };
  // minimal protobuf reader: [{f, t, v}] where v is a number/BigInt or a byte slice
  const pb = (b) => {
    const out = [];
    let i = 0;
    const varint = () => { let r = 0n, sh = 0n; for (;;) { const x = b[i++]; r |= BigInt(x & 127) << sh; if (x < 128) return r; sh += 7n; } };
    while (i < b.length) {
      const key = Number(varint());
      const f = key >> 3, t = key & 7;
      if (t === 0) out.push({ f, t, v: varint() });
      else if (t === 1) { let r = 0n; for (let k = 7; k >= 0; k--) r = (r << 8n) | BigInt(b[i + k]); i += 8; out.push({ f, t, v: r }); }
      else if (t === 2) { const n = Number(varint()); out.push({ f, t, v: b.subarray(i, i + n) }); i += n; }
      else if (t === 5) { i += 4; }
      else break;
    }
    return out;
  };
  const fixed64s = (fields) => {
    const ids = [];
    for (const x of fields) {
      if (x.t === 1) ids.push(x.v.toString());
      else if (x.t === 2) for (let k = 0; k + 8 <= x.v.length; k += 8) {
        let r = 0n; for (let j = 7; j >= 0; j--) r = (r << 8n) | BigInt(x.v[k + j]); ids.push(r.toString());
      }
    }
    return ids;
  };
  // `partial`: Discord sent only the parts that changed, so only those come back
  const decodeFrecency = (b64, partial = false) => {
    const top = pb(b64bytes(b64));
    const gifs = [], favStickers = [], stickerUses = {};
    for (const x of top) {
      if (x.f === 2 && x.t === 2) {
        for (const e of pb(x.v)) if (e.f === 1 && e.t === 2) {
          let url = "", src = "", order = 0, width = 0, height = 0;
          for (const y of pb(e.v)) {
            if (y.f === 1 && y.t === 2) url = utf8(y.v);
            if (y.f === 2 && y.t === 2) for (const z of pb(y.v)) {
              if (z.f === 2 && z.t === 2) src = utf8(z.v);
              if (z.f === 5 && z.t === 0) order = Number(z.v);
              if (z.f === 3 && z.t === 0) width = Number(z.v);
              if (z.f === 4 && z.t === 0) height = Number(z.v);
            }
          }
          if (url) gifs.push({ url, src, order, width, height });
        }
      } else if (x.f === 3 && x.t === 2) favStickers.push(...fixed64s(pb(x.v).filter((y) => y.f === 1)));
      else if (x.f === 4 && x.t === 2) {
        for (const e of pb(x.v)) if (e.f === 1 && e.t === 2) {
          let id = null, uses = 0;
          for (const y of pb(e.v)) {
            if (y.f === 1) id = y.v.toString();
            if (y.f === 2 && y.t === 2) for (const z of pb(y.v)) if (z.f === 1 && z.t === 0) uses = Number(z.v);
          }
          if (id) stickerUses[id] = uses;
        }
      }
    }
    const has = (f) => !partial || top.some((x) => x.f === f);
    return { ...(has(2) && { gifs }), ...(has(3) && { favStickers }), ...(has(4) && { stickerUses }) };
  };

  const GIF_STOP = new Set(DICT.stop);
  const urlToks = (...urls) => {
    const out = new Set();
    for (const u of urls) {
      if (!u) continue;
      let path = u.replace(/^https?:\/\/[^/]+/, "").replace(/\?.*$/, "");
      try { path = decodeURIComponent(path); } catch {}
      for (const w of words(path.replace(/[-_.+/]/g, " "))) if (!GIF_STOP.has(w) && !/^\d+$/.test(w) && w.length > 1 && !/^[a-z0-9]{12,}$/.test(w)) out.add(w);
    }
    return [...out];
  };
  // pool: url -> {url, toks, w}
  const favsAcc = st("sense_favs_acc", {});
  { const old = phoenix.storage.get("sense_favs"); if (old?.gifs && !Object.keys(favsAcc).length) favsAcc.old = old; }
  let favs = { gifs: [], favStickers: [], stickerUses: {} };
  // GIFs oldest first, by Discord's own `order` (its list comes in no order at all); this account's last = newest
  const mergeFavs = () => {
    const gifs = new Map(), favStickers = new Set(), stickerUses = {};
    const accs = Object.entries(favsAcc).sort(([a, x], [b, y]) => (a === me) - (b === me) || (x.at || 0) - (y.at || 0)).map((e) => e[1]);
    for (const f of accs) for (const g of [...(f.gifs ?? [])].sort((a, b) => (a.order || 0) - (b.order || 0))) { gifs.delete(g.url); gifs.set(g.url, g); }
    for (const f of accs.reverse()) {
      for (const id of f.favStickers ?? []) favStickers.add(id);
      for (const [id, n] of Object.entries(f.stickerUses ?? {})) stickerUses[id] = (stickerUses[id] || 0) + n;
    }
    favs = { gifs: [...gifs.values()], favStickers: [...favStickers], stickerUses };
  };
  const setFavs = (f) => {
    const id = me || "unknown";
    favsAcc[id] = { ...favsAcc[id], ...f, at: Date.now() };
    // lists from before the account was known: they'd keep what you un-starred forever
    if (me) { delete favsAcc.old; delete favsAcc.unknown; }
    phoenix.storage.set("sense_favs_acc", favsAcc);
    mergeFavs();
    buildPool();
  };
  mergeFavs();
  const mine = st("sense_mine", []); // [{url, n}] GIFs you sent yourself
  const bad = new Set(st("sense_bad", []));
  const recent = st("sense_recent", []);
  const seen = st("sense_seen", []); // [{url, n}] GIFs friends sent you: your circle's humor
  const TESTS = new Set(st("sense_tests", [])); // GIFs sent only to try things: never learned from
  const isTest = (url) => TESTS.has(url.split("/").pop());
  /* Pins come packed (see vision/inject_pins.py): "<hash><ext> <style><cute><furry><h> ~emo:% tags|..." */
  const PIN_STYLE = { m: "meme", r: "real", p: "pokemon", a: "animal", n: "anime", c: "cute", t: "cartoon", g: "game", f: "furry", l: "logo" };
  const PIN_EXT = { j: "jpg", p: "png", g: "gif", w: "webp" };
  const unpackPins = (s) => (s ? s.split("|").map((r) => {
    const f = r.split(" "), h = f[0].slice(0, 32), m = f[1] || "";
    const o = { u: `https://i.pinimg.com/564x/${h.slice(0, 2)}/${h.slice(2, 4)}/${h.slice(4, 6)}/${h}.${PIN_EXT[f[0][32]] || "jpg"}`,
      w: 564, h: +m.slice(5) || 564, s: PIN_STYLE[m[0]] || "", cute: +m.slice(1, 3) / 100, furry: +m.slice(3, 5) / 100, e: [], t: [] };
    for (const w of f.slice(2)) if (w[0] === "~") { const [k, v] = w.slice(1).split(":"); o.e.push([k, +v / 100]); } else o.t.push(w);
    return o;
  }) : []);
  const PINS = unpackPins(st("sense_pins", "")); // public Pinterest reaction pics, tagged offline by vision/pinterest.py
  const pinMeta = new Map(PINS.map((x) => [x.u, x]));
  let pool = [];
  let poolDirty = true;
  let poolIdx = { byTok: new Map(), vocab: [], sq: new Map(), byEmo: new Map(), emoReady: false };
  const put = (map, k, v) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); };
  const buildPool = () => { poolDirty = true; };
  const rebuildPool = () => {
    poolDirty = false;
    const m = new Map();
    for (const g of favs.gifs) m.set(g.url, { url: g.url, toks: urlToks(g.url, g.src), w: 2 });
    for (const g of mine) {
      const cur = m.get(g.url);
      if (cur) cur.w += Math.min(2, 0.3 * g.n);
      else m.set(g.url, { url: g.url, toks: urlToks(g.url), w: 1 + Math.min(2, 0.3 * (g.n - 1)) });
    }
    for (const g of seen) if (!m.has(g.url)) m.set(g.url, { url: g.url, toks: urlToks(g.url), w: 0.6 + Math.min(1, 0.2 * (g.n - 1)) });
    for (const x of PINS) if (!m.has(x.u)) m.set(x.u, { url: x.u, toks: x.t, w: 1.1, pin: true });
    pool = [...m.values()].filter((x) => x.toks.length && !bad.has(x.url) && !isTest(x.url));
    const byTok = new Map(), byEmo = new Map();
    for (const it of pool) {
      it.tokSet = new Set(it.toks);
      for (const t of it.tokSet) put(byTok, t, it);
    }
    poolIdx = { byTok, vocab: [...byTok.keys()], sq: new Map([...byTok.keys()].map((t) => [t, squeeze(t)])), byEmo, emoReady: false };
  };
  buildPool();
  let favLoading = false;
  const loadFavs = async (force = false) => {
    if (favLoading || (!force && Date.now() - (favsAcc[me || "unknown"]?.at || 0) < 30 * 60e3)) return;
    favLoading = true;
    try {
      const res = await api("get", "/users/@me/settings-proto/2");
      const b64 = res.ok ? res.json()?.settings : null;
      if (b64) {
        setFavs(decodeFrecency(b64));
        log(`${favs.gifs.length} favorite GIFs, ${favs.favStickers.length} favorite stickers (all accounts)`);
      } else phoenix.storage.set("sense_favs_err", { at: Date.now(), status: res.status });
    } catch (e) {
      phoenix.storage.set("sense_favs_err", { at: Date.now(), err: String(e) });
    } finally { favLoading = false; }
  };
  if (gateway.userSettingsProtoUpdate) phoenix.on(gateway.userSettingsProtoUpdate, (e) => {
    if (e?.settings?.type === 2 && typeof e.settings.proto === "string") {
      try { setFavs(decodeFrecency(e.settings.proto, !!e.partial)); } catch {}
    }
  });

  const favStickerSet = () => new Set(favs.favStickers);
  const bank = st("sense_stickers", {}); // id -> [name, tags, format, description]
  const saveBank = () => {
    let changed = false;
    for (const x of stickers.values()) {
      if (x.format_type === 3 || bank[x.id]) continue;
      bank[x.id] = [x.name || "", x.tags || "", x.format_type, (x.description || "").slice(0, 60)];
      changed = true;
    }
    if (changed) phoenix.storage.set("sense_stickers", bank);
  };
  // stickers you can see now + ones remembered from servers you were in
  const allStickers = function* () {
    yield* stickers.values();
    for (const [id, [name, tags, format_type, description]] of Object.entries(bank)) if (!stickers.has(id)) yield { id, name, tags, format_type, description };
  };
  let sIdx = null, sIdxN = -1;
  const stickerIdx = () => {
    const n = stickers.size + Object.keys(bank).length;
    if (sIdx && sIdxN === n) return sIdx;
    const byTok = new Map(), byName = new Map(), byId = new Map(), bags = new Map(), byEmo = new Map();
    for (const s of allStickers()) {
      if (s.format_type === 3 || byId.has(s.id)) continue;
      byId.set(s.id, s);
      const bag = new Set([...words(s.name || ""), ...words(s.tags || ""), ...words(s.description || "")]);
      bags.set(s.id, bag);
      for (const t of bag) put(byTok, t, s.id);
      put(byName, squeeze(norm(s.name || "")), s.id);
      for (const [e, p] of VIS[s.id]?.e || []) if (p >= 0.3) put(byEmo, e, s.id);
    }
    sIdx = { vocab: [...byTok.keys()], sq: new Map([...byTok.keys()].map((t) => [t, squeeze(t)])), byTok, byName, byId, bags, byEmo };
    sIdxN = n;
    return sIdx;
  };
  const remember = (id) => {
    recent.push(id);
    while (recent.length > 8) recent.shift();
    phoenix.storage.set("sense_recent", recent);
  };
  // style: "cute" (kawaii, animals, blush, hearts...) vs "general" (Pokemon, games, memes...)
  const CUTE_RE = /\b(?:cute|kawaii|uwu|owo|blush\w*|love|lovely|heart\w*|hug\w*|pat|pats|kiss\w*|smile\w*|happy|yippie|yay|silly|bunny|bunnies|bear|cat|cats|kitty|kitten|neko|nya|puppy|doggy|chick|bmo|bocchi|nezuko\w*|cozy|aww+|cinnamoroll|kuromi|sanrio|melody|pusheen|mochi|goma|shy|sleepy|nap|tea|bun|capybara|panda|hamster|frog)\b|[🥺💕💖💗🩷❤😊🥰☺🌸✨🐱🐰🐻]/iu;
  const isCute = (text) => CUTE_RE.test(text);
  /* Vision tags: a local CLIP model looked at every sticker / starred GIF once and stored what it
     SHOWS (emotion + style), so "cutey" that is actually a furry, or a "LOL" sticker that is really
     a crying face, get judged by the picture, not the name. Written to storage by vision/tag.py. */
  const VIS = st("sense_vision", {});
  for (const x of PINS) VIS[x.u] = x;
  const EMO_WORDS = DICT.emo;
  const emoWords = Object.entries(EMO_WORDS).map(([k, v]) => [k, v.split(" ")]);
  const emoOfWord = new Map(emoWords.flatMap(([k, list]) => list.map((w) => [norm(w), k])));
  const feelingFit = (toks, emos) => {
    if (!emos.size) return 1;
    let other = false;
    for (const t of toks) { const k = emoOfWord.get(t); if (!k) continue; if ((emos.get(k) || 0) >= 0.6) return 1.15; other = true; }
    return other ? 0.3 : 1;
  };
  const emotionsFor = (q) => {
    const out = new Map();
    const qs = [q, ...words(q)];
    for (const [k, list] of emoWords) for (const w of list) for (const x of qs) {
      const f = fuzzy(x, norm(w));
      if (f > (out.get(k) || 0)) out.set(k, f);
    }
    return out;
  };
  const visScore = (key, emos) => {
    const v = VIS[key];
    if (!v || !emos.size) return 0;
    let sc = 0;
    for (const [e, p] of v.e || []) if (emos.has(e)) sc = Math.max(sc, p * emos.get(e));
    return sc;
  };
  const styleMul = (cute, style, key) => {
    const v = VIS[key];
    let m = 1;
    if (v) {
      if (v.furry >= 0.3 || v.s === "furry") m *= 0.04; // no furries
      else if (v.furry >= 0.2) m *= style === "cute" ? 0 : 0.35;
      if (v.s === "logo") m *= 0.1; // ads / server logos
      const c = v.cute ?? (cute ? 0.6 : 0.1);
      if (style === "cute") m *= v.s === "furry" ? 0 : 0.3 + 2.2 * c;
      else if (style === "general") m *= 1.25 - 0.8 * c;
      return m;
    }
    return style === "cute" ? (cute ? 2.2 : 0.45) : style === "general" ? (cute ? 0.55 : 1.3) : 1;
  };
  // every candidate for a word, best first: your stickers + your GIFs, on one scale
  const ALIAS = DICT.alias;
  const expandQ = (q) => words(q).map((w) => ALIAS[w] ? `${w} ${ALIAS[w]}` : w).join(" ");
  const isFeeling = (w) => { const e = emotionsFor(w); for (const v of e.values()) if (v === 1) return true; return synOf.has(w) || ["c", "g"].includes(w); };
  const subjectHit = (toks, subj) => { for (const w of subj) for (const t of toks) if (fuzzy(w, t)) return true; return false; };
  // token -> 75 same word, 50 typo/prefix, 60 synonym. Per-word results are memoized per
  // vocabulary, so typing ";;totod" -> ";;totodile happy" only scans for the new word.
  const wordHits = new WeakMap();
  const hitsFor = (vocab, sqMap, w) => {
    let memo = wordHits.get(vocab);
    if (!memo) wordHits.set(vocab, (memo = new Map()));
    let r = memo.get(w);
    if (r) return r;
    r = new Map();
    const a = squeeze(w);
    for (const t of vocab) {
      const ts = sqMap.get(t);
      if (w === t || a === ts) { r.set(t, 75); continue; }
      const n = Math.min(a.length, ts.length);
      if (n < 3 || Math.abs(a.length - ts.length) > 2 || (a[0] !== ts[0] && a[1] !== ts[1])) continue;
      if (ts.startsWith(a) || a.startsWith(ts) || (n >= 4 && lev(a, ts) <= (n >= 7 ? 2 : 1))) r.set(t, 50);
    }
    if (memo.size > 400) memo.clear();
    memo.set(w, r);
    return r;
  };
  const scoreVocab = (vocab, sqMap, qw, synSet) => {
    const res = new Map();
    for (const w of qw) for (const [t, v] of hitsFor(vocab, sqMap, w)) if (v > (res.get(t) || 0)) res.set(t, v);
    if (synSet) for (const t of synSet) if (sqMap.has(t) && (res.get(t) || 0) < 60) res.set(t, 60);
    if (synSet) for (const t of vocab) if ((res.get(t) || 0) < 60 && synSet.has(sqMap.get(t))) res.set(t, 60);
    return res;
  };
  const candidates = (q0, style) => {
    if (poolDirty) rebuildPool();
    const q = expandQ(q0);
    const out = [];
    const subj = words(q0).filter((w) => w.length > 2 && !isFeeling(w));
    const subjWords = subj.flatMap((w) => (ALIAS[w] ? words(ALIAS[w]) : [w]));
    const qSyn = synFor(q);
    const fav = favStickerSet();
    const emos = emotionsFor(q);
    const idx = stickerIdx();
    // fuzzy only against the unique vocabulary (a few thousand words), once per query
    const qw = words(q), qn = norm(q0), sq = squeeze(qn);
    const synN = qSyn.map(norm);
    const synSet = new Set(synN.flatMap((w) => [w, squeeze(w)]));
    const tokScore = scoreVocab(idx.vocab, idx.sq, qw, synSet);
    const hitIds = new Set(idx.byName.get(sq) || []);
    for (const t of tokScore.keys()) for (const id of idx.byTok.get(t)) hitIds.add(id);
    for (const e of emos.keys()) for (const id of idx.byEmo.get(e) || []) hitIds.add(id);
    for (const id of hitIds) {
      const s = idx.byId.get(id);
      if (!s || s.format_type === 3 || bad.has(s.id)) continue;
      if (subj.length && !subjectHit(idx.bags.get(id), subjWords)) continue; // asked for a character/topic: must be it
      let name = 0;
      if ((idx.byName.get(sq) || []).includes(id)) name = 100;
      else for (const t of idx.bags.get(id)) { const v = tokScore.get(t); if (v > name) name = v; }
      const vis = visScore(s.id, emos); // 0..1: how much the picture shows that feeling
      // name match and picture agree = best; picture alone can carry it; name alone gets less if the picture disagrees
      let sc = Math.max(name >= 45 ? name : 0, 0) * (VIS[s.id] && emos.size && !vis ? 0.7 : 1) + 70 * vis;
      if (sc < 45) continue;
      if (fav.has(s.id)) sc += 15;
      sc += Math.min(10, (favs.stickerUses[s.id] || 0) / 2);
      sc = (sc / 10) * feelingFit(idx.bags.get(id), emos) * styleMul(isCute(`${s.name} ${s.tags} ${s.description || ""}`), style, s.id);
      if (recent.includes(s.id)) sc *= 0.5;
      if (sc > 0.5) out.push({ kind: "sticker", id: s.id, s, sc });
    }
    // pool (starred GIFs, sent GIFs, Pinterest pics): token index + vision, no per-item fuzzy
    if (!poolIdx.emoReady) {
      for (const it of pool) for (const [e, pr] of VIS[it.url]?.e || []) if (pr >= 0.3) put(poolIdx.byEmo, e, it);
      poolIdx.emoReady = true;
    }
    const pScores = scoreVocab(poolIdx.vocab, poolIdx.sq, qw, synSet);
    const N = pool.length + 1, idf = (t) => Math.min(1, Math.max(0.2, Math.log(N / poolIdx.byTok.get(t).length) / Math.log(N / 8)));
    const subjToks = subj.length ? scoreVocab(poolIdx.vocab, poolIdx.sq, subjWords, null) : null;
    const pc = new Set();
    for (const t of pScores.keys()) for (const it of poolIdx.byTok.get(t)) pc.add(it);
    if (!subj.length) for (const e of emos.keys()) for (const it of poolIdx.byEmo.get(e) || []) pc.add(it);
    for (const it of pc) {
      if (subjToks) { let ok = false; for (const t of it.tokSet) if (subjToks.has(t)) { ok = true; break; } if (!ok) continue; }
      let base = 0;
      for (const t of it.tokSet) { const v = pScores.get(t); if (v) base += (v / 25) * idf(t); }
      const vis = visScore(it.url, emos);
      const w = it.pin ? 1.6 : it.w;
      const sc = (base * w + 7 * vis * w) * feelingFit(it.tokSet, emos) * styleMul(false, style, it.url) * (recent.includes(it.url) ? 0.5 : 1);
      if (sc > 0.5) out.push({ kind: "gif", id: it.url, url: it.url, sc });
    }
    const seenIds = new Set();
    return out.sort((a, b) => b.sc - a.sc).filter((c) => !seenIds.has(c.id) && seenIds.add(c.id)).slice(0, 25);
  };
  // first pick: weighted among the top 4 (variety, but always relevant); the rest stay in order for "Next option"
  const orderPicks = (cands, forced) => {
    if (!cands.length) return cands;
    if (forced) return [...cands.slice(forced - 1), ...cands.slice(0, forced - 1)];
    const top = cands.slice(0, 4);
    const total = top.reduce((a, b) => a + b.sc * b.sc, 0);
    let r = Math.random() * total, first = top[0];
    for (const c of top) if ((r -= c.sc * c.sc) <= 0) { first = c; break; }
    return [first, ...cands.filter((c) => c !== first)];
  };
  const render = (c) => (c.kind === "sticker" ? maskSticker(c.s) : c.url);
  // GIFs you send yourself join your pool; deleting one we picked removes it from the pool
  const GIF_URL = /https?:\/\/(?:www\.)?(?:tenor\.com\/view\/[\w%-]+|klipy\.com\/gifs\/[\w%-]+|giphy\.com\/gifs\/[\w%-]+|media\d*\.giphy\.com\/\S+?\.gif|media\.tenor\.com\/\S+?\.gif|(?:cdn|media)\.discordapp\.(?:com|net)\/attachments\/\S+?\.gif)/i;
  const count = (list, url, max) => {
    const cur = list.find((x) => x.url === url);
    if (cur) cur.n++;
    else { list.push({ url, n: 1 }); if (list.length > max) list.shift(); }
  };
  const learnNative = (text) => {
    const m = GIF_URL.exec(text || "");
    if (!m) return;
    const url = m[0];
    count(mine, url, 300);
    phoenix.storage.set("sense_mine", mine);
    buildPool();
  };
  let seenSaved = 0;
  const addSeen = (url) => { if (!isTest(url)) count(seen, url, 400); };
  const GIF_URL_G = new RegExp(GIF_URL.source, "gi");
  const seedSeen = async () => {
    if (!S.learn_friends || st("sense_seeded", 0)) return;
    try {
      const rows = await phoenix.stores.sql("SELECT CAST(v AS TEXT) AS v FROM messages WHERE CAST(v AS TEXT) LIKE '%tenor.com/view%' OR CAST(v AS TEXT) LIKE '%klipy.com/gifs%' OR CAST(v AS TEXT) LIKE '%giphy.com/gifs%'");
      for (const { v } of rows) {
        let m; try { m = JSON.parse(v); } catch { continue; }
        if (!m?.content || m.author?.bot || (me && m.author?.id === me)) continue;
        for (const u of m.content.match(GIF_URL_G) || []) addSeen(u);
      }
      phoenix.storage.set("sense_seen", seen);
      phoenix.storage.set("sense_seeded", Date.now());
      buildPool();
    } catch (e) { phoenix.storage.set("sense_seed_err", String(e)); }
  };
  const sentById = new Map(); // message id -> {cands, idx, rest, channel}
  const pendingPick = new Map(); // content -> same record, until Discord gives us the id
  if (gateway.messageCreate) phoenix.on(gateway.messageCreate, (m) => {
    if (S.learn_friends && m?.content && me && m.author?.id !== me && !m.author?.bot && m.content.includes("/")) {
      const urls = m.content.match(GIF_URL_G);
      if (urls) {
        urls.forEach(addSeen);
        // storage is one big file, rewritten whole every time: a busy chat's GIFs go in together
        if (Date.now() - seenSaved > 300000) { seenSaved = Date.now(); phoenix.storage.set("sense_seen", seen); buildPool(); }
      }
    }
    if (!m?.id || !pendingPick.size || (me && m.author?.id !== me)) return;
    const rec = pendingPick.get(m.content);
    if (rec) { pendingPick.delete(m.content); sentById.set(m.id, rec); while (sentById.size > 40) sentById.delete(sentById.keys().next().value); }
  });
  phoenix.discord.onRequest({ method: "DELETE", pathPrefix: "/channels/" }, (req) => {
    const rec = sentById.get(reqPath(req).split("/")[4]);
    if (!rec) return;
    const cur = rec.cands[rec.idx];
    if (!cur) return;
    bad.add(cur.id); // deleted = never suggest it again (sticker or GIF)
    phoenix.storage.set("sense_bad", [...bad].slice(-200));
    buildPool();
  });
  const warm = async () => { await phoenix.sleep(8000); saveBank(); stickerIdx(); await loadFavs(true); await seedSeen(); };

  // ";;word c" = cute, ";;word g" = general
  const ssStyle = (raw) => {
    const opt = /^(.*?)\s+([cg])$/i.exec(raw.trim());
    return opt ? [opt[1], opt[2].toLowerCase() === "c" ? "cute" : "general"] : [raw.trim(), S.style || "auto"];
  };
  const SENSE_RE = /(^|\s);;([^\s;][^;\n]{0,40}?)(?:\s+(\d{1,2}))?\s*$/u;
  const senseMemo = new Map(); // channel|text -> {at, content}: Phoenix retries get the same pick
  const senseOut = new Set(); // contents we produced: their POSTs get enforce_nonce (server dedupe)
  phoenix.messages.onSend((text, ctx) => {
    if (!S.words || !text.includes(";;")) return;
    const m = SENSE_RE.exec(text);
    if (!m) return;
    loadFavs(); // refresh in the background at most every 30 min
    const key = `${ctx?.channelId}|${text}`;
    const memo = senseMemo.get(key);
    if (memo && Date.now() - memo.at < 30000) return memo.content;
    const rest = text.slice(0, m.index + m[1].length).trim();
    const [word, style] = ssStyle(m[2]);
    const cands = orderPicks(candidates(norm(word), style), m[3] ? Number(m[3]) : 0);
    if (!cands.length) return [rest, word].filter(Boolean).join(" "); // no match: the plain word, sent normally
    const content = [rest, render(cands[0])].filter(Boolean).join("\n");
    remember(cands[0].id);
    pendingPick.set(content, { cands, idx: 0, rest, channel: ctx?.channelId });
    while (pendingPick.size > 20) pendingPick.delete(pendingPick.keys().next().value);
    for (const [k, v] of senseMemo) if (Date.now() - v.at > 30000) senseMemo.delete(k);
    senseMemo.set(key, { at: Date.now(), content });
    senseOut.add(content);
    while (senseOut.size > 50) senseOut.delete(senseOut.values().next().value);
    return content;
  });
  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/" }, (req) => {
    const parts = reqPath(req).split("/"); // ["", "channels", id, "messages"]
    if (parts.length !== 4 || parts[3] !== "messages") return;
    const body = req.json();
    const text = typeof body?.content === "string" ? body.content : "";
    if (senseOut.has(text)) return body.nonce && !body.enforce_nonce ? { body: { ...body, enforce_nonce: true } } : undefined;
    if (S.learn_mine && !text.includes(";;")) learnNative(text);
  });

  /* In-app search without the overlay (Sunbird 0.8 commands API): "/ss sad" lists your best
     matches live in Discord's command autocomplete (text only: Sunbird gives JS no image rows
     there); picking one and pressing Enter sends it. */
  const ssLabel = (c, q) => {
    const slug = (c.url || "").split(/[/?#]/).filter(Boolean).pop() || "gif";
    const what = c.kind === "sticker" ? `sticker · ${c.s.name || "?"}`
      : [...new Set(slug.replace(/\.\w{3,4}$/, "").split(/[-_\s]+/).filter((w) => w && !/^\d{5,}$|^[0-9a-f]{16,}$|^gif$/i.test(w)))].join(" ").slice(0, 70) || "gif";
    return `${q} · ${what}`.slice(0, 100); // starts with what you typed so Discord's own filter keeps every row
  };
  if (phoenix.commands?.register) {
    phoenix.commands.register({
      name: "ss",
      description: "Pyra: find one of your stickers or GIFs (same as ;;word)",
      options: [{
        name: "word", description: "what you feel like: sad, bruh, cat c…", required: true,
        autocomplete: (typed) => {
          if (!typed?.trim()) return [];
          const [w, style] = ssStyle(typed);
          return candidates(norm(w), style).slice(0, 25).map((c) => ({ name: ssLabel(c, typed.trim()), value: render(c) }));
        }
      }],
      execute: (args, ctx) => {
        const v = String(ctx?.options?.word ?? args ?? "").trim();
        if (!v) return;
        if (/^https?:\/\/\S+$|^\[[^\]]*\]\(https?:\/\/[^)]+\)$/.test(v)) return v; // picked from the list
        const [w, style] = ssStyle(v);
        const c = orderPicks(candidates(norm(w), style), 0)[0];
        if (!c) { ctx?.reply?.(`Pyra: nothing for "${w}"`); return; }
        remember(c.id);
        return render(c);
      }
    });
  }

  /* Visible picker: Discord's own GIF picker. When you search there, YOUR best matches
     (stickers + starred GIFs, ranked by name + vision tags) come first, then Discord's results
     minus what you deleted before. Tap one = sent like any GIF. Zero extra requests. */
  const gifMeta = new Map();
  let metaOf = null;
  const favMeta = () => { if (metaOf !== favs) { metaOf = favs; gifMeta.clear(); for (const g of favs.gifs) gifMeta.set(g.url, g); } return gifMeta; };
  const asPickerItem = (c) => {
    if (c.kind === "sticker") {
      const anim = c.s.format_type === 2 || c.s.format_type === 4;
      const u = stickerLink(c.s.id, c.s.format_type);
      const still = `https://media.discordapp.net/stickers/${c.s.id}.png?size=160`;
      return { id: `s${c.s.id}`, title: c.s.name || "sticker", url: u, src: anim ? u : still, gif_src: u, preview: still, width: 160, height: 160 };
    }
    const m = favMeta().get(c.url);
    const pm = pinMeta.get(c.url);
    const src = m?.src || c.url;
    return { id: `g${c.url.length}${c.url.slice(-24)}`, title: "", url: c.url, src, gif_src: src, preview: src, width: m?.width || pm?.w || 220, height: m?.height || pm?.h || 220 };
  };
  phoenix.discord.onResponse({ method: "GET", pathPrefix: "/gifs/search" }, (res) => {
    if (!S.gif_search || res.status !== 200) return;
    const qm = /[?&]q=([^&]*)/.exec(reqPath(res));
    if (!qm) return;
    let raw = "";
    try { raw = decodeURIComponent(qm[1].replace(/\+/g, " ")).trim(); } catch { return; }
    if (!raw) return;
    const [word, style] = ssStyle(raw);
    const mine = candidates(norm(word), style).slice(0, 24).map(asPickerItem);
    const theirs = (res.json() || []).filter((g) => g?.url && !bad.has(g.url));
    const seenU = new Set(mine.map((g) => g.url));
    return { body: [...mine, ...theirs.filter((g) => !seenU.has(g.url))] };
  });

  /* ── The panel: a program of Pyra's that opens with Discord. The flame asks it to show itself
     (127.0.0.1 only) and hands it your favorite GIFs, which only Discord knows. ── */
  const FLAME = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5c.6 3-2.2 4.6-3.9 7A7 7 0 0 0 12 21.5h1.5"/><path d="M12 2.5c3.2 2.4 7 6.1 7 11.1 0 .5 0 1-.1 1.4"/><path d="M13.5 21.5 18.9 15"/><path d="M13.5 21.5V18a3 3 0 0 1 3-3h2.4"/><path d="M10.5 12.5c-1 1.1-1.5 2.1-1.5 3.3A3 3 0 0 0 11 18.6"/></svg>';
  const PORTS = [47391, 47392, 47393];
  const MARK = { "X-Pyra": "2" };
  const REFUSED = {
    es: ["Pyra no pudo abrir el panel", (why) => `Motivo: ${why}. Haz clic en la llama otra vez.`],
    de: ["Pyra konnte das Panel nicht öffnen", (why) => `Grund: ${why}. Klick noch einmal auf die Flamme.`],
    en: ["Pyra couldn't open the panel", (why) => `Reason: ${why}. Click the flame again.`]
  };
  const say = (title, body) => (phoenix.ui.notify ? phoenix.ui.notify({ title, body, durationMs: 7000 }) : phoenix.ui.toast(title));
  let port = PORTS[0]; // the one that answered last goes first
  const openPanel = async () => {
    for (const p of [port, ...PORTS.filter((x) => x !== port)]) {
      const at = `http://127.0.0.1:${p}`;
      let res;
      try { res = await phoenix.fetch(`${at}/open`, { headers: MARK }); } catch { continue; }
      if (res.status === 204) {
        port = p;
        const body = JSON.stringify(favs.gifs.map((g) => [g.url, g.src || g.url, g.width | 0, g.height | 0]));
        return void phoenix.fetch(`${at}/favs`, { method: "POST", headers: { ...MARK, "Content-Type": "application/json" }, body }).catch(() => {});
      }
      const no = res.status === 503 ? parsed(await res.text()) : null;
      if (!no?.pyra) continue; // some other program's port
      const [title, why] = REFUSED[String(no.lang).slice(0, 2)] ?? REFUSED.en;
      return say(title, why(no.why));
    }
    say("Pyra isn't open", "Open Pyra with its shortcut (no need to close Discord) and click the flame again.\n\nPyra no está abierto: ábrelo con su acceso directo (no hace falta cerrar Discord) y vuelve a hacer clic en la llama.");
  };
  let asking = false;
  const togglePanel = () => {
    if (asking) return;
    asking = true;
    flare();
    settle(); // a theme may have come or gone
    openPanel().catch((e) => log(`panel: ${e}`)).then(() => { asking = false; });
  };
  let button = null;
  const rgbOf = (c) => { const n = parseInt(String(c).replace("#", ""), 16); return Number.isNaN(n) ? 0xf2643f : n; };
  // `lit` 0..1: how far it glows towards its hottest shade
  const tintOf = (rgb, lit) => [16, 8, 0].reduce((out, at) => { const c = (rgb >> at) & 255; return out + (Math.round(c + ([150, 226, 255][at / 8] - c) * lit) << at >>> 0); }, 0xff000000) >>> 0;
  const paintButton = (lit = 0) => {
    const tint = tintOf(rgbOf(S.button_color), lit);
    if (!S.button) { button?.(); button = null; }
    else if (button) button.update({ tint });
    else button = phoenix.ui.addComposerButton?.({ icon: FLAME, label: "Pyra: stickers & GIFs", tint, onPress: togglePanel }) ?? null;
  };
  // The flame flares up and dies down, twice, the second one softer; it does nothing the rest of the time.
  const FLARE = Array.from({ length: 28 }, (_, i) => { const x = i / 28; return Math.sin(Math.PI * ((x * 2) % 1)) ** 2 * (x < 0.5 ? 0.85 : 0.4); });
  let burning = 0;
  const flare = async () => {
    const me = ++burning; // a new one takes over
    for (const lit of [...FLARE, 0]) {
      if (me !== burning) return;
      paintButton(lit);
      if (!button) return;
      await phoenix.sleep(33);
    }
  };
  /* ── Discord's own buttons ──
     Each of these answers whether it is how you chose it. Discord may not be ready for them when the
     plugin starts, and a theme can come or go later: settle() is asked again until all is in place. */
  const hides = (what) => S[`hide_${what}`];
  let giftBack = null;
  const hideGift = () => {
    if (!hides("gift")) { giftBack?.(); giftBack = null; return true; }
    try { giftBack ??= phoenix.ui.hide?.("composer.gift") ?? null; } catch (e) { log(`gift button: ${e}`); return false; }
    return true;
  };
  // Sunbird can't hide these two by name, a style rule can (the ids both of Discord's chat bars give them).
  // A rule takes the place of a theme, so with a theme on this stays out of it; your quick CSS goes along.
  // Which box carries the id depends on the bar, so what's inside goes too: an empty button takes no room.
  const PICKERS = { gif: ["gif-prefetch", "gif", "gif-button-pulse-*"], sticker: ["sticker"] };
  const inside = (id) => ["", " div", " svg", " > node"].map((s) => `#${id}${s}`);
  let rule = ""; // the style of ours that is on
  const hidePickers = (told, again) => {
    const ids = S.button ? Object.keys(PICKERS).filter(hides).flatMap((k) => PICKERS[k]).flatMap(inside).join(", ") : "";
    const { themes } = phoenix;
    if (!ids && !rule) return true;
    try {
      if (!themes?.supported()) { rule = ""; return false; }
      if (themes.list().some((x) => x.active)) {
        rule = "";
        if (told) say(t("GIF y Stickers siguen ahí", "GIF and Stickers are still there", "GIF und Sticker sind noch da"), t("Hay un tema puesto y solo cabe un estilo a la vez. Si lo quitas en Sunbird > Themes, se ocultan solos.", "Discord has a theme on, and only one style fits at a time. Turn it off in Sunbird > Themes and they hide by themselves.", "Ein Theme ist an, und nur ein Stil passt auf einmal. Schalte es unter Sunbird > Themes aus, dann verschwinden sie von selbst."));
        return true;
      }
      const css = ids && [themes.quickCss?.(), `${ids} { display: none; }`].filter(Boolean).join("\n");
      if (css === rule && !again) return true;
      if (!css) themes.clear();
      else if (!themes.setCss(css)) { rule = ""; return false; }
      rule = css;
      return true;
    } catch (e) { rule = ""; log(`GIF and sticker buttons: ${e}`); return false; }
  };
  // all three, none skipped because another failed
  const settle = (told = false, again = false) => {
    settledAt = Date.now();
    if (!S.button || !button) paintButton();
    return [!S.button || !!button, hideGift(), hidePickers(told, again)].every(Boolean);
  };
  let settledAt = 0;
  // Discord moved on (you got a message, it reconnected, you changed accounts): look again, now and then.
  const resettle = () => { if (Date.now() - settledAt > 15000) settle(); };
  if (gateway.messageCreate) phoenix.on(gateway.messageCreate, resettle);
  if (gateway.readySupplemental) phoenix.on(gateway.readySupplemental, resettle);
  phoenix.onAccountSwitch?.(resettle);
  const settleIn = async () => { for (const s of [0, 1, 2, 5, 15, 30, 60]) { if (s) await phoenix.sleep(s * 1000); if (settle()) return; } };
  const repair = async () => {
    giftBack?.();
    giftBack = null;
    const fine = settle(true, true);
    await loadFavs(true);
    phoenix.ui.toast(fine ? t("Todo en su sitio", "Everything is in place", "Alles an seinem Platz") : t("Discord aún no está listo. Pyra lo sigue intentando", "Discord isn't ready yet. Pyra keeps trying", "Discord ist noch nicht bereit. Pyra versucht es weiter"));
    if (!fine) settleIn();
  };
  let unbind = null;
  const bindShortcut = () => {
    unbind?.();
    unbind = null;
    const keys = String(S.shortcut ?? "").toLowerCase().split("+").map((k) => k.trim()).filter(Boolean);
    const key = keys.pop();
    if (!key || !(keys.includes("ctrl") || keys.includes("alt"))) return; // Discord needs one of them
    try { unbind = phoenix.ui.addShortcut?.({ key, ctrl: keys.includes("ctrl"), shift: keys.includes("shift"), alt: keys.includes("alt"), run: togglePanel }) ?? null; } catch (e) { log(`shortcut: ${e}`); }
  };
  const bringBack = () => {
    const n = bad.size;
    bad.clear();
    phoenix.storage.set("sense_bad", []);
    buildPool();
    phoenix.ui.toast(n ? t(`${n} de vuelta`, `${n} back`, `${n} wieder da`) : t("No había nada borrado", "Nothing was deleted", "Nichts war gelöscht"));
  };
  let forgetAt = 0;
  const forget = () => {
    if (Date.now() - forgetAt > 8000) { forgetAt = Date.now(); return phoenix.ui.toast(t("Pulsa otra vez para olvidarlo todo", "Press again to forget it all", "Noch einmal drücken, um alles zu vergessen")); }
    forgetAt = 0;
    for (const [key, list] of [["sense_mine", mine], ["sense_seen", seen], ["sense_recent", recent]]) { list.length = 0; phoenix.storage.set(key, list); }
    buildPool();
    phoenix.ui.toast(t("Olvidado. Tus favoritos siguen ahí", "Forgotten. Your favorites are still there", "Vergessen. Deine Favoriten sind noch da"));
  };
  bindShortcut();
  settleIn().catch((e) => log(`start: ${e}`));
  warm().catch(() => {});

  log("Pyra: stickers & GIFs loaded");
})();
