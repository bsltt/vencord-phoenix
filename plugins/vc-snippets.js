// @description Snippets: Type ;;t name to insert a saved text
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

  /* ── Snippets ── */
  const S = phoenix.settings.define({
    Snippets: sw("Snippets", "Type ;;t name to insert a saved text"),
    Snippets_list: { type: "text", title: "  ↳ Snippets", description: "One per line: name=text (use \\n for new lines)", default: "brb=ya vuelvo\ngg=good game wp" }
  });
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const snippets = () => {
    const map = new Map();
    for (const line of String(S.Snippets_list || "").split("\n")) {
      const at = line.indexOf("=");
      if (at > 0) map.set(norm(line.slice(0, at).trim()), line.slice(at + 1).replace(/\\n/g, "\n").trim());
    }
    return map;
  };
  phoenix.messages.onSend((text) => {
    if (!S.Snippets || !text.includes(";;t ")) return;
    const map = snippets();
    if (!map.size) return;
    const out = text.replace(/;;t\s+([\p{L}\p{N}_-]{1,32})/gu, (m, name) => map.get(norm(name)) ?? m);
    return out === text ? undefined : out;
  });

  log("Snippets loaded");
})();
