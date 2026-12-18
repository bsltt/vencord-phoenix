// @description CopyEmojiMarkdown: Message menu: copy the emojis, reactions and stickers of a message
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

  /* ── shared: message ── */
  const CDN = "https://cdn.discordapp.com";
  const copy = (text, what) => {
    phoenix.ui.copy(text);
    phoenix.ui.toast(`Copied ${what}`);
  };
  const fetchMessage = async (ctx) => {
    if (ctx.message) return ctx.message;
    if (!ctx.channelId || !ctx.messageId) return null;
    const res = await api("get", `/channels/${ctx.channelId}/messages?around=${ctx.messageId}&limit=1`);
    return res.ok ? res.json().find((m) => m.id === ctx.messageId) ?? null : null;
  };
  const onMessage = (fn) => (ctx) =>
    fetchMessage(ctx)
      .then((m) => (m ? fn(m, ctx) : phoenix.ui.toast("Message is not cached")))
      .catch((e) => phoenix.log.warn(`[Vencord] ${e}`));
  const avatarUrl = (u) => {
    if (!u?.avatar) {
      const i = u?.discriminator && u.discriminator !== "0" ? Number(u.discriminator) % 5 : Number((BigInt(u?.id ?? 0) >> 22n) % 6n);
      return `${CDN}/embed/avatars/${i}.png`;
    }
    return `${CDN}/avatars/${u.id}/${u.avatar}.${u.avatar.startsWith("a_") ? "gif" : "png"}?size=4096`;
  };

  /* ── shared: menu ── */
  /* Message menu entries, shown while their switch is on. */
  const ACTIONS = [];
  const mounted = new Map(); // index -> dispose
  const syncActions = () => {
    ACTIONS.forEach(([key, spec], i) => {
      const want = !!S[key];
      const has = mounted.has(i);
      if (want && !has) mounted.set(i, phoenix.ui.addMessageAction(spec));
      else if (!want && has) {
        try { mounted.get(i)(); } catch {}
        mounted.delete(i);
      }
    });
  };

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

  /* ── CopyEmojiMarkdown ── */
  const S = phoenix.settings.define({
    CopyEmojiMarkdown: sw("CopyEmojiMarkdown", "Message menu: Copy emojis, reactions and stickers of a message", true, () => syncActions()),
    CopyEmojiMarkdown_format: {
      type: "select",
      title: "  ↳ Copy format",
      options: [{ value: "both", label: "Markdown + link" }, { value: "markdown", label: "Markdown only" }, { value: "links", label: "Links only" }]
    }
  });
  ACTIONS.push(["CopyEmojiMarkdown", {
    label: "Copy emojis",
    icon: "res://ic_mana_emoji",
    onPress: onMessage((m) => {
      const seen = new Map(); // id -> line
      const fmt = S.CopyEmojiMarkdown_format || "both";
      const addEmoji = (a, name, id) => {
        if (!id || seen.has(id)) return;
        const md = `<${a ? "a" : ""}:${name}:${id}>`;
        const url = `https://cdn.discordapp.com/emojis/${id}.${a ? "gif" : "webp"}?size=128&name=${name}&quality=lossless`;
        seen.set(id, fmt === "markdown" ? md : fmt === "links" ? url : `${md}  ${url}`);
      };
      for (const [, a, name, id] of (m.content ?? "").matchAll(/<(a?):(\w+):(\d+)>/g)) addEmoji(a, name, id);
      for (const r of m.reactions ?? []) if (r?.emoji?.id) addEmoji(r.emoji.animated, r.emoji.name, r.emoji.id);
      for (const s of m.sticker_items ?? []) if (!seen.has(s.id)) seen.set(s.id, `${s.name}: ${stickerLink(s.id, s.format_type)}`);
      if (!seen.size) return phoenix.ui.toast("No custom emojis here");
      copy([...seen.values()].join("\n"), `${seen.size} item${seen.size > 1 ? "s" : ""}`);
    })
  }]);
  syncActions();

  log("CopyEmojiMarkdown loaded");
})();
