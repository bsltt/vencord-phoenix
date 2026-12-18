// @description NoTrack: Blocks Discord analytics, metrics, upsell and quest pings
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

  /* ── NoTrack ── */
  const S = phoenix.settings.define({
    NoTrack: sw("NoTrack", "Block Discord analytics (/science) and metrics"),
    NoTrack_badges: sw("  ↳ Keep badge events", "Still send game/stream events that badges need")
  });
  const GAME = new Set(["launch_game", "running_game_heartbeat"]);
  const STREAM = new Set(["media_session_joined", "video_stream_started", "video_stream_ended"]);
  const isBadgeEvent = (e) =>
    GAME.has(e?.type) || (STREAM.has(e?.type) && e.properties?.context === "stream" && e.properties.participant_type !== "receiver");
  let blocked = 0;

  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/science" }, (req) => {
    if (!S.NoTrack) return;
    const body = typeof req.body === "string" ? req.body : "";
    if (S.NoTrack_badges && (body.includes("game") || body.includes("stream"))) {
      const payload = req.json();
      const events = Array.isArray(payload?.events) ? payload.events.filter(isBadgeEvent) : [];
      if (events.length) return { body: { ...payload, events } };
    }
    blocked++;
    return false;
  });
  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/metrics" }, () => {
    if (!S.NoTrack) return;
    blocked++;
    return false;
  });
  for (const pathPrefix of ["/users/@me/billing/user-offer", "/quests/get-decisions", "/users/@me/collectibles-marketing"]) {
    phoenix.discord.onRequest({ method: "GET", pathPrefix }, () => (S.NoTrack ? false : undefined));
  }
  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/users/@me/billing/user-offer" }, () => (S.NoTrack ? false : undefined));
  phoenix.onUnload(() => log(`NoTrack blocked ${blocked} requests`));

  log("NoTrack loaded");
})();
