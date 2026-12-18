// @description NewGuildSettings: Mutes new servers and tones down their notifications when you join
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

  /* ── NewGuildSettings ── */
  const S = phoenix.settings.define({
    NewGuildSettings: sw("NewGuildSettings", "Mute new servers and tone down notifications when you join"),
    NewGuildSettings_messages: {
      type: "select",
      title: "  ↳ Notifications",
      options: [
        { value: "3", label: "Server default" },
        { value: "1", label: "Only @mentions" },
        { value: "0", label: "All messages" },
        { value: "2", label: "Nothing" }
      ]
    }
  });
  const applied = new Set();
  const applyGuild = (id) => {
    if (!S.NewGuildSettings || !id || id === "@me" || applied.has(id)) return;
    applied.add(id);
    const body = { muted: true, suppress_everyone: true, suppress_roles: true, mute_scheduled_events: true, notify_highlights: 1 };
    if (S.NewGuildSettings_messages && S.NewGuildSettings_messages !== "3") body.message_notifications = Number(S.NewGuildSettings_messages);
    api("patch", `/users/@me/guilds/${id}/settings`, body)
      .then((r) => log(`NewGuildSettings ${id}: ${r.ok ? "applied" : "HTTP " + r.status}`))
      .catch((e) => phoenix.log.warn(`[Vencord] NewGuildSettings: ${e}`));
  };
  phoenix.discord.onResponse({ method: "POST", pathPrefix: "/invites/" }, (res) => {
    if (res.status < 200 || res.status >= 300) return;
    const d = res.json();
    if (d?.new_member !== false) applyGuild(d?.guild?.id ?? d?.guild_id);
  });
  phoenix.discord.onResponse({ method: "PUT", pathPrefix: "/guilds/", pathSuffix: "/members/@me" }, (res) => {
    if (res.status < 200 || res.status >= 300) return;
    const d = res.json();
    if (!d?.lurker) applyGuild(d?.id ?? d?.guild?.id);
  });

  log("NewGuildSettings loaded");
})();
