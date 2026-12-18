// @description NoBlockedMessages: Hides blocked people everywhere: chat, replies, pins, search (local only)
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

  /* ── NoBlockedMessages ── */
  const S = phoenix.settings.define({
    NoBlockedMessages: sw("NoBlockedMessages", "Hide blocked people everywhere: chat, replies, pins, search (local only)"),
    NoBlockedMessages_ignore: { type: "text", title: "  ↳ Also hide user IDs", description: "Extra user IDs to hide, separated by commas", default: "" }
  });
  const blockedUsers = new Set();
  const loadBlocked = () =>
    phoenix.stores
      .sql("SELECT CAST(v AS TEXT) AS v FROM relationships WHERE json_extract(CAST(v AS TEXT),'$.type') = 2")
      .then((rows) => { blockedUsers.clear(); for (const { v } of rows) { const r = JSON.parse(v); blockedUsers.add(r.user_id ?? r.id); } })
      .catch(() => {});
  const extraIgnored = () => new Set(String(S.NoBlockedMessages_ignore || "").split(/[\s,]+/).filter(Boolean));
  if (gateway.relationshipAdd) phoenix.on(gateway.relationshipAdd, (r) => { if (r?.type === 2) blockedUsers.add(r.user_id ?? r.id); });
  if (gateway.relationshipRemove) phoenix.on(gateway.relationshipRemove, (r) => blockedUsers.delete(r?.user_id ?? r?.id));
  const isHiddenAuthor = (id, extra) => !!id && (blockedUsers.has(id) || extra.has(id));
  const cleanMsg = (m, extra) => {
    if (!m || typeof m !== "object") return false;
    if (isHiddenAuthor(m.author?.id, extra)) return true; // drop whole message
    if (m.referenced_message && isHiddenAuthor(m.referenced_message.author?.id, extra)) {
      m.referenced_message = null; // keep the reply, hide what it quotes
      if (m.message_reference) m.message_reference = { ...m.message_reference, message_id: undefined };
    }
    return false;
  };
  if (gateway.messageCreate) phoenix.hook(gateway.messageCreate, { before: (m) => (S.NoBlockedMessages && cleanMsg(m, extraIgnored()) ? false : undefined) });
  if (gateway.messageUpdate) phoenix.hook(gateway.messageUpdate, { before: (m) => (S.NoBlockedMessages && cleanMsg(m, extraIgnored()) ? false : undefined) });
  const filterList = (res) => {
    if (!S.NoBlockedMessages || res.status !== 200) return;
    const extra = extraIgnored();
    if (!blockedUsers.size && !extra.size) return;
    const data = res.json();
    if (!data) return;
    let changed = false;
    const keep = (arr) => arr.filter((m) => { const drop = cleanMsg(m?.message ?? m, extra); if (drop) changed = true; return !drop; });
    if (Array.isArray(data)) {
      const before = JSON.stringify(data.map((m) => m.referenced_message?.id));
      const kept = keep(data);
      if (!changed && JSON.stringify(kept.map((m) => m.referenced_message?.id)) === before) return;
      return { body: kept };
    }
    if (Array.isArray(data.messages)) data.messages = data.messages.map((group) => (Array.isArray(group) ? keep(group) : group)).filter((g) => !Array.isArray(g) || g.length);
    if (Array.isArray(data.items)) data.items = keep(data.items);
    return changed ? { body: data } : undefined;
  };
  for (const [method, pathPrefix, pathSuffix] of [["GET", "/channels/", "/messages"], ["GET", "/channels/", "/pins"], ["GET", "/channels/", "/messages/pins"], ["GET", "/channels/", "/messages/search"], ["GET", "/guilds/", "/messages/search"]]) {
    phoenix.discord.onResponse({ method, pathPrefix, pathSuffix }, filterList);
  }
  loadBlocked();

  log("NoBlockedMessages loaded");
})();
