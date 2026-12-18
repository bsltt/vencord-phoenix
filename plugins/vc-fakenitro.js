// @description FakeNitro: Any emoji as a link, ;stickername sends any sticker, fakes render as real + Nitro safety guard
// @version 3.2.0
// @author Vencord contributors · port: vencord-phoenix
// @permissions gateway discord messages
"use strict";
(() => {
  /* ── shared: base ── */
  const { gateway } = phoenix;
  const log = (m) => phoenix.log.info(`[Vencord] ${m}`);
  const sw = (title, description, def = true, onChange) => ({ type: "switch", title, description, default: def, onChange });
  const reqPath = (r) => String(r?.path ?? r?.url ?? "").replace(/^https?:\/\/[^/]+(\/api\/v\d+)?/, "");

  /* ── shared: timers ── */
  /* sleep(): QuickJS here has no setTimeout, so timers are pumped by gateway traffic
     (presence/typing/message events arrive several times per second). */
  const timers = [];
  const pump = () => {
    if (!timers.length) return;
    const now = Date.now();
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= now) timers.splice(i, 1)[0].resolve();
  };
  for (const ev of [gateway.presenceUpdate, gateway.passiveUpdateV2, gateway.typingStart, gateway.messageCreate, gateway.messageUpdate, gateway.channelUnreadUpdate, gateway.messageAck, gateway.voiceStateUpdate, gateway.guildMemberUpdate]) {
    if (ev) phoenix.on(ev, pump);
  }
  phoenix.discord.onResponse({ method: "GET", pathPrefix: "/" }, () => { pump(); });
  const sleep = (ms) => new Promise((resolve) => timers.push({ at: Date.now() + ms, resolve }));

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
        if (wait > 0) await sleep(wait);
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

  /* ── shared: channels ── */
  // channel id -> guild id, for message links (ctx has no guild id on desktop)
  const channelGuild = new Map();
  const loadChannels = () =>
    phoenix.stores
      .sql("SELECT k FROM channels")
      .then((rows) => {
        for (const { k } of rows) {
          const g = k.slice(0, 20).replace(/^0+/, "");
          channelGuild.set(k.slice(21).replace(/^0+/, ""), g || "@me");
        }
      })
      .catch(() => {});

  if (gateway.readySupplemental) phoenix.on(gateway.readySupplemental, loadChannels);
  loadChannels();

  /* ── shared: me ── */
  /* Your real account, asked from Discord's server: the local Nitro override makes Phoenix's own
     cache claim Nitro, and trusting it sends stickers/emojis Discord then refuses. */
  let premium = null; // null = not known yet: treated as no Nitro (links always work)
  let me = null;
  const readMe = () =>
    api("get", "/users/@me").then((r) => { const u = r?.ok === false ? null : r?.json?.(); if (u?.id) { premium = u.premium_type ?? 0; me = u.id; } }).catch(() => {});
  if (gateway.readySupplemental) phoenix.on(gateway.readySupplemental, readMe);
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
    .then((rows) => { for (const { g, s } of rows) if (s) addStickers(unpad(g), JSON.parse(s)); })
    .catch(() => {});
  if (gateway.guildCreate) phoenix.on(gateway.guildCreate, (g) => addStickers(g.id, g.stickers));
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

  /* ── FakeNitro ── */
  const S = phoenix.settings.define({
    FakeNitro: sw("FakeNitro", "Any emoji as link; type ;stickername to send any sticker; shows fakes as real"),
    FakeNitro_force: sw("  ↳ Always spoof", "Send as links even if you have Nitro", false),
    FakeNitro_hyperlink: sw("  ↳ Hide link behind name", "Send [name](link) instead of the bare link"),
    FakeNitro_own: sw("  ↳ Render my own", "Also render fakes in your own messages", true),
    FakeNitro_size: {
      type: "select",
      title: "  ↳ Emoji size",
      options: [{ value: "48" }, { value: "64" }, { value: "96" }, { value: "128" }, { value: "32" }]
    }
  });
  const emojis = new Map(); // id -> {id,name,animated,available,guild}
  const byName = new Map(); // name -> emoji[]
  const addEmojis = (guild, list) => {
    for (const e of list ?? []) {
      if (!e?.id || !e.name || emojis.has(e.id)) continue;
      const emoji = { id: e.id, name: e.name, animated: !!e.animated, available: e.available !== false, guild };
      emojis.set(e.id, emoji);
      const same = byName.get(e.name);
      same ? same.push(emoji) : byName.set(e.name, [emoji]);
    }
  };
  const loadNitroData = () =>
    phoenix.stores
      .sql("SELECT k AS g, json_extract(CAST(v AS TEXT),'$.emojis') AS e, json_extract(CAST(v AS TEXT),'$.stickers') AS s FROM guilds")
      .then((rows) => {
        for (const { g, e, s } of rows) {
          if (e) addEmojis(unpad(g), JSON.parse(e));
          if (s) addStickers(unpad(g), JSON.parse(s));
        }
      })
      .catch((err) => phoenix.log.warn(`[Vencord] FakeNitro cache: ${err}`));
  // Note: Phoenix's Nitro lock on the sticker/emoji pickers is native code that ignores
  // READY/USER_UPDATE, so locked stickers are sent by name instead (";name", see onSend).
  if (gateway.guildCreate) phoenix.on(gateway.guildCreate, (g) => { addEmojis(g.id, g.emojis); addStickers(g.id, g.stickers); });
  if (gateway.readySupplemental) phoenix.on(gateway.readySupplemental, () => { readMe(); loadNitroData(); });

  const hasNitro = () => premium > 0 && !S.FakeNitro_force;
  const canUseEmoji = (e, guild) => e.available && (hasNitro() || (!e.animated && e.guild === guild));
  const canUseSticker = (s, guild) => (hasNitro() && premium === 2) || (s && s.guild === guild);

  const emojiLink = (e) => {
    const url = `https://cdn.discordapp.com/emojis/${e.id}.${e.animated ? "gif" : "webp"}?size=${S.FakeNitro_size || 48}&name=${encodeURIComponent(e.name)}&lossless=true`;
    return S.FakeNitro_hyperlink ? `[${e.name}](${url})` : url;
  };
  // Sending: emojis by text, stickers by sticker_ids
  const rewriteEmojis = (text, guild) => {
    let lastEnd = -1;
    return text.replace(/(?<!\\)<a?:(\w+):(\d+)>|(?<![\\<]):(\w+):(?!\d)/g, (m, _n, id, name, off, whole) => {
      let e;
      if (id) {
        e = emojis.get(id);
        if (!e || canUseEmoji(e, guild)) return m;
      } else {
        const found = byName.get(name) ?? [];
        const own = found.find((x) => canUseEmoji(x, guild));
        if (own) return `<${own.animated ? "a" : ""}:${own.name}:${own.id}>`;
        e = found.find((x) => x.available);
        if (!e) return m;
      }
      const end = off + m.length;
      const pre = off > 0 && off !== lastEnd && !/\s/.test(whole[off - 1]) ? " " : "";
      const post = end < whole.length && !/\s/.test(whole[end]) ? " " : "";
      lastEnd = end;
      return pre + emojiLink(e) + post;
    });
  };
  const picked = new Map(); // name -> emoji the user clicked in the picker
  phoenix.messages.onEmojiPick((id, ctx) => {
    const e = emojis.get(id);
    if (!S.FakeNitro || !e || canUseEmoji(e, ctx?.channelId ? channelGuild.get(ctx.channelId) : undefined)) return;
    picked.set(e.name, e);
    return `:${e.name}: `;
  });
  const stickerKey = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const findSticker = (raw) => {
    if (!stickerIndex) {
      stickerIndex = new Map();
      for (const s of stickers.values()) if (s.name && s.format_type !== 3) {
        const k = stickerKey(s.name);
        if (k && !stickerIndex.has(k)) stickerIndex.set(k, s);
      }
    }
    return stickerIndex.get(stickerKey(raw));
  };
  phoenix.messages.onSend((text) => {
    if (!S.FakeNitro || !text.includes(";")) return;
    const links = [];
    const out = text.replace(/(^|\s);([\p{L}\p{N}_-]{2,40})(?=\s|$)/gu, (m, pre, name) => {
      const s = findSticker(name);
      if (!s) return m;
      links.push(maskSticker(s));
      return pre;
    });
    if (!links.length) return;
    return [out.trim(), ...links].filter(Boolean).join("\n");
  });

  phoenix.messages.onSend((text, ctx) => {
    if (!S.FakeNitro || !text.includes(":")) return;
    for (const [name, e] of picked) {
      const list = byName.get(name);
      if (list && list[0] !== e) list.splice(list.indexOf(e), 1), list.unshift(e); // prefer the one actually picked
    }
    picked.clear();
    const out = rewriteEmojis(text, ctx?.channelId ? channelGuild.get(ctx.channelId) : undefined);
    return out === text ? undefined : out;
  });
  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/", pathSuffix: "/messages" }, (req) => {
    if (!S.FakeNitro) return;
    const p = req.json();
    if (!Array.isArray(p?.sticker_ids) || !p.sticker_ids.length) return;
    const guild = channelGuild.get(reqPath(req).split("/")[2]);
    const links = [];
    p.sticker_ids = p.sticker_ids.filter((id) => {
      const s = stickers.get(id);
      if (!s || s.guild === undefined || canUseSticker(s, guild)) return true; // standard/owned stickers go through
      links.push(maskSticker(s));
      return false;
    });
    if (!links.length) return;
    p.content = [p.content, ...links].filter(Boolean).join("\n");
    if (!p.sticker_ids.length) delete p.sticker_ids;
    return { body: p };
  });

  // Phoenix's sticker picker sends on its own (never through onRequest): take locked picks and
  // post the sticker as its image instead (a lone image link shows as just the picture).
  let pickNonce = 0;
  phoenix.messages.onStickerPick((id, ctx) => {
    const s = stickers.get(id);
    const ch = ctx?.channelId;
    if (!S.FakeNitro || !ch || !s || s.guild === undefined || s.format_type === 3 || canUseSticker(s, channelGuild.get(ch))) return;
    api("post", `/channels/${ch}/messages`, { content: stickerLink(s.id, s.format_type), nonce: String(Date.now() * 1000 + (pickNonce++ % 1000)), enforce_nonce: true })
      .then((r) => { if (r?.ok === false) phoenix.ui.toast(`Sticker not sent (${r.status})`); });
    return true;
  });

  // Receiving: turn fake links back into real-looking emojis / stickers
  const CODE = /(```[\s\S]*?```|`[^`\n]+`)/g;
  const cdn = (path, exts) => {
    const u = `https?:\\/\\/(?:cdn\\.discordapp\\.com|media\\.discordapp\\.net)\\/${path}\\/(\\d{15,22})\\.(${exts})(?:[?#][^\\s)<>]*)?`;
    return new RegExp(`\\[[^\\]\\n]*\\]\\((${u})\\)|<?(${u})>?`, "gi");
  };
  const EMOJI_RE = cdn("emojis", "png|jpe?g|webp|gif");
  const STICKER_RE = cdn("stickers", "png|webp|gif|apng");
  const ASSET = /\/(emojis|stickers)\/(\d{15,22})/i;
  const qp = (url, key) => {
    const m = new RegExp(`[?&]${key}=([^&#]*)`, "i").exec(url);
    try { return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : ""; } catch { return m[1]; }
  };
  const transform = (msg) => {
    if (!msg || typeof msg !== "object") return false;
    let changed = transform(msg.referenced_message);
    for (const snap of msg.message_snapshots ?? []) if (transform(snap?.message)) changed = true;
    if (!S.FakeNitro || typeof msg.content !== "string" || !msg.content.includes("http")) return changed;
    if (!S.FakeNitro_own && me && msg.author?.id === me) return changed;

    const ids = new Set();
    const images = [];
    const parts = msg.content.split(CODE);
    for (let i = 0; i < parts.length; i += 2) {
      if (!parts[i].includes("http")) continue;
      parts[i] = parts[i].replace(EMOJI_RE, (m, mdUrl, id, ext, _bare, id2, ext2) => {
        const url = mdUrl ?? _bare;
        const eid = id ?? id2;
        const animated = /gif/i.test(ext ?? ext2) || qp(url, "animated") === "true" || !!emojis.get(eid)?.animated;
        const name = (qp(url, "name") || emojis.get(eid)?.name || "emoji").replace(/[^\w]/g, "").slice(0, 32) || "emoji";
        ids.add(eid);
        return `<${animated ? "a" : ""}:${name}:${eid}>`;
      });
      parts[i] = parts[i].replace(STICKER_RE, (m, mdUrl, id, ext, _bare, id2, ext2) => {
        const sid = id ?? id2;
        const known = stickers.get(sid);
        const fmt = known?.format_type ?? (/gif/i.test(ext ?? ext2) ? 4 : 2);
        ids.add(sid);
        if (!images.some((x) => x.id === sid)) images.push({ id: sid, url: stickerLink(sid, fmt) });
        return "";
      });
    }
    if (!ids.size) return changed;
    msg.content = parts.join("").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    // Drop Discord's own embeds of those links, then add one clean image per sticker.
    msg.embeds = (msg.embeds ?? []).filter((e) => {
      const a = ASSET.exec(e?.url ?? e?.image?.url ?? e?.thumbnail?.url ?? "");
      return !(a && ids.has(a[2]));
    });
    for (const { url } of images) {
      msg.embeds.push({ type: "image", url, thumbnail: { url, proxy_url: url, width: 160, height: 160, content_type: "image/png" } });
    }
    return true;
  };
  for (const ev of [gateway.messageCreate, gateway.messageUpdate]) if (ev) phoenix.hook(ev, { before: (m) => { transform(m); } });
  const transformResponse = (res) => {
    if (!S.FakeNitro || res.status < 200 || res.status >= 300) return;
    if (!res.body.includes("/emojis/") && !res.body.includes("/stickers/")) return;
    const data = res.json();
    if (!data) return;
    const list = Array.isArray(data) ? data : [...(data.messages ?? []).flat(), ...(data.items ?? []).map((x) => x?.message)];
    let changed = false;
    for (const m of list.length ? list : [data]) if (transform(m)) changed = true;
    return changed ? { body: data } : undefined;
  };
  for (const [method, pathSuffix] of [["GET", "/messages"], ["GET", "/pins"], ["GET", "/messages/search"], ["POST", "/messages"]]) {
    phoenix.discord.onResponse({ method, pathPrefix: "/channels/", pathSuffix }, transformResponse);
  }
  phoenix.discord.onResponse({ method: "GET", pathPrefix: "/guilds/", pathSuffix: "/messages/search" }, transformResponse);
  /* ───────────────────────── Nitro safety guard ─────────────────────────
     The local Nitro override makes the client offer things the server will refuse for a
     free account. Refused requests in a loop look bot-like, so stop them before they leave. */
  const realNitro = () => premium !== null && premium > 0;
  const FREE_TEXT = 2000;
  const FREE_UPLOAD = 10 * 1024 * 1024;
  let guarded = 0;
  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/", pathSuffix: "/messages" }, (req) => {
    if (realNitro()) return;
    const p = req.json();
    if (typeof p?.content === "string" && [...p.content].length > FREE_TEXT) {
      guarded++;
      log(`Guard: blocked a ${[...p.content].length}-char message (free limit ${FREE_TEXT})`);
      return false;
    }
  });
  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/", pathSuffix: "/attachments" }, (req) => {
    if (realNitro()) return;
    const p = req.json();
    const big = (p?.files ?? []).find((f) => Number(f?.file_size) > FREE_UPLOAD);
    if (big) {
      guarded++;
      log(`Guard: blocked upload of ${(big.file_size / 1048576).toFixed(1)} MB (free limit 10 MB)`);
      return false;
    }
  });
  // Nitro-only profile edits (banner, animated avatar, profile effects) would just 400.
  phoenix.discord.onRequest({ method: "PATCH", pathPrefix: "/users/@me" }, (req) => {
    if (realNitro()) return;
    const p = req.json();
    if (!p || typeof p !== "object") return;
    let changed = false;
    for (const k of ["banner", "accent_color", "theme_colors", "profile_effect_id", "avatar_decoration_id"]) {
      if (k in p) { delete p[k]; changed = true; }
    }
    if (typeof p.avatar === "string" && p.avatar.startsWith("data:image/gif")) { delete p.avatar; changed = true; }
    if (!changed) return;
    guarded++;
    log("Guard: stripped Nitro-only profile fields");
    return Object.keys(p).length ? { body: p } : false;
  });
  loadNitroData();

  log("FakeNitro loaded");
})();
