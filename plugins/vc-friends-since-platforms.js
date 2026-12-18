// @description FriendsSince + PlatformIndicators: Profile: when you became friends and which devices they're on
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

  /* ── FriendsSince + PlatformIndicators ── */
  const S = phoenix.settings.define({
    FriendsSince: sw("FriendsSince", "Show the date you became friends in their profile"),
    PlatformIndicators: sw("PlatformIndicators", "Show which devices someone is online on, in their profile")
  });
  const since = new Map();
  const addRel = (r) => {
    const id = r?.user_id ?? r?.id ?? r?.user?.id;
    if (id && r.type === 1 && r.since) since.set(id, r.since);
  };
  const loadRelationships = () =>
    phoenix.stores
      .sql("SELECT CAST(v AS TEXT) AS v FROM relationships")
      .then((rows) => { for (const { v } of rows) addRel(JSON.parse(v)); })
      .catch(() => {});
  if (gateway.relationshipAdd) phoenix.on(gateway.relationshipAdd, addRel);
  if (gateway.relationshipUpdate) phoenix.on(gateway.relationshipUpdate, addRel);
  if (gateway.relationshipRemove) phoenix.on(gateway.relationshipRemove, (r) => since.delete(r?.id ?? r?.user_id));

  const presence = new Map();
  const PRESENCE_LIMIT = 20000;
  const putPresence = (p) => {
    const id = p?.user?.id ?? p?.user_id;
    if (!id) return;
    presence.delete(id);
    const cs = p.client_status;
    if (p.status !== "offline" && cs && Object.keys(cs).length) {
      presence.set(id, cs);
      if (presence.size > PRESENCE_LIMIT) presence.delete(presence.keys().next().value);
    }
  };
  const putAll = (l) => { for (const p of l ?? []) putPresence(p); };
  if (gateway.presenceUpdate) phoenix.on(gateway.presenceUpdate, putPresence);
  if (gateway.presencesReplace) phoenix.on(gateway.presencesReplace, (e) => putAll(Array.isArray(e) ? e : e?.presences));
  if (gateway.guildCreate) phoenix.on(gateway.guildCreate, (g) => putAll(g?.presences));
  if (gateway.readySupplemental) {
    phoenix.on(gateway.readySupplemental, (r) => {
      putAll(r?.merged_presences?.friends);
      for (const g of r?.merged_presences?.guilds ?? []) putAll(g);
      loadRelationships();
      loadChannels();
    });
  }

  const PLATFORM = { desktop: "🖥️ Desktop", mobile: "📱 Mobile", web: "🌐 Web", embedded: "🎮 Console" };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const friendLine = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return null;
    const days = Math.floor((Date.now() - d) / 864e5);
    const ago = days < 1 ? "today" : days < 365 ? `${days}d ago` : `${(days / 365).toFixed(1)}y ago`;
    return `🤝 Friends since ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} (${ago})`;
  };
  const extraLines = (userId) => {
    const out = [];
    if (S.FriendsSince && since.has(userId)) {
      const l = friendLine(since.get(userId));
      if (l) out.push(l);
    }
    if (S.PlatformIndicators && presence.has(userId)) {
      out.push(Object.keys(presence.get(userId)).map((k) => PLATFORM[k] ?? k).join(" · "));
    }
    return out;
  };

  // Desktop Phoenix has no profile-section hook, so the info goes into the bio Discord already draws.
  phoenix.discord.onResponse({ method: "GET", pathPrefix: "/users/", pathSuffix: "/profile" }, (res) => {
    if (res.status !== 200 || !(S.FriendsSince || S.PlatformIndicators)) return;
    const data = res.json();
    const id = data?.user?.id;
    if (!id) return;
    const lines = extraLines(id);
    if (!lines.length) return;
    const tag = `\n\n-# ${lines.join("  ·  ")}`;
    const up = data.user_profile ?? (data.user_profile = {});
    up.bio = (up.bio ?? data.user?.bio ?? "") + tag;
    if (data.user) data.user.bio = up.bio;
    return { body: data };
  });
  loadRelationships();

  log("FriendsSince + PlatformIndicators loaded");
})();
