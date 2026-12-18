// @description VoiceDownload: Message menu: copy file links of voice messages and attachments
// @version 3.2.0
// @author Vencord contributors · port: vencord-phoenix
// @permissions gateway discord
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

  /* ── VoiceDownload ── */
  const S = phoenix.settings.define({
    VoiceDownload: sw("VoiceDownload", "Message menu: Copy file link for voice messages and attachments", true, () => syncActions())
  });
  ACTIONS.push(
    ["VoiceDownload", {
        label: "Copy file link",
        icon: "res://ic_mana_download",
        onPress: onMessage((m) => {
          const files = m.attachments ?? [];
          if (!files.length) return phoenix.ui.toast("No files in this message");
          copy(files.map((f) => f.url).join("\n"), files.length > 1 ? `${files.length} file links` : "file link");
        })
      }]
  );
  syncActions();

  log("VoiceDownload loaded");
})();
