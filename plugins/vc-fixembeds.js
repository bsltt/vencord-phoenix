// @description FixEmbeds: Links you send from x.com, instagram and tiktok get working embeds
// @version 3.2.0
// @author Vencord contributors · port: vencord-phoenix
// @permissions gateway messages
"use strict";
(() => {
  /* ── shared: base ── */
  const { gateway } = phoenix;
  const log = (m) => phoenix.log.info(`[Vencord] ${m}`);
  const sw = (title, description, def = true, onChange) => ({ type: "switch", title, description, default: def, onChange });
  const reqPath = (r) => String(r?.path ?? r?.url ?? "").replace(/^https?:\/\/[^/]+(\/api\/v\d+)?/, "");

  /* ── FixEmbeds ── */
  const S = phoenix.settings.define({
    FixEmbeds: sw("FixEmbeds", "Links you send from x.com/twitter, instagram and tiktok get working embeds", false)
  });
  const EMBED_FIX = [
    [/https?:\/\/(?:www\.)?(?:x|twitter)\.com\//gi, "https://fxtwitter.com/"],
    [/https?:\/\/(?:www\.)?instagram\.com\/(p|reel|reels)\//gi, "https://ddinstagram.com/$1/"],
    [/https?:\/\/(?:www\.|vm\.|vt\.)?tiktok\.com\//gi, "https://tnktok.com/"]
  ];
  phoenix.messages.onSend((text) => {
    if (!S.FixEmbeds || !text.includes("http")) return;
    let out = text;
    for (const [re, to] of EMBED_FIX) out = out.replace(re, to);
    return out === text ? undefined : out;
  });

  log("FixEmbeds loaded");
})();
