// @description NoReplyPing: Replies don't ping the person you reply to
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

  /* ── NoReplyPing ── */
  const S = phoenix.settings.define({
    NoReplyPing: sw("NoReplyPing", "Replies don't ping the person you reply to", false)
  });
  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/", pathSuffix: "/messages" }, (req) => {
    if (!S.NoReplyPing) return;
    const p = req.json();
    if (!p?.message_reference || p.allowed_mentions?.replied_user === false) return;
    p.allowed_mentions = { parse: ["users", "roles", "everyone"], ...p.allowed_mentions, replied_user: false };
    return { body: p };
  });

  log("NoReplyPing loaded");
})();
