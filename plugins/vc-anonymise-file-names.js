// @description AnonymiseFileNames: Renames uploaded files so the original name never leaves your PC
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

  /* ── AnonymiseFileNames ── */
  const S = phoenix.settings.define({
    AnonymiseFileNames: sw("AnonymiseFileNames", "Rename uploaded files so the original name never leaves your PC"),
    AnonymiseFileNames_method: {
      type: "select",
      title: "  ↳ Method",
      options: [
        { value: "random", label: "Random characters" },
        { value: "consistent", label: "Consistent name" },
        { value: "timestamp", label: "Timestamp" }
      ]
    },
    AnonymiseFileNames_length: { type: "number", title: "  ↳ Random length", default: 7 },
    AnonymiseFileNames_name: { type: "text", title: "  ↳ Consistent name", default: "image" }
  });
  const CHARS = "0123456789bdfhjkmnpqrstvwxz";
  const TAR = /\.tar\.\w+$/;
  const renamed = new Map(); // original -> new, so upload slot and message agree
  const anonNames = new Set();
  const freshName = (name) => {
    const spoiler = name.startsWith("SPOILER_") ? "SPOILER_" : "";
    const tar = TAR.exec(name);
    const at = tar ? tar.index : name.lastIndexOf(".");
    const ext = at > 0 ? name.slice(at) : "";
    let base;
    if (S.AnonymiseFileNames_method === "consistent") base = S.AnonymiseFileNames_name || "file";
    else if (S.AnonymiseFileNames_method === "timestamp") base = String(Date.now());
    else {
      const n = Math.max(1, Math.min(64, Math.round(Number(S.AnonymiseFileNames_length) || 7)));
      base = "";
      for (let i = 0; i < n; i++) base += CHARS[(Math.random() * CHARS.length) | 0];
    }
    return spoiler + base + ext;
  };
  const anonymise = (name) => {
    if (typeof name !== "string" || !name || anonNames.has(name)) return name;
    let out = renamed.get(name);
    if (!out) {
      out = freshName(name);
      renamed.set(name, out);
      anonNames.add(out);
      if (renamed.size > 256) {
        const [k, v] = renamed.entries().next().value;
        renamed.delete(k);
        anonNames.delete(v);
      }
    }
    return out;
  };
  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/", pathSuffix: "/attachments" }, (req) => {
    if (!S.AnonymiseFileNames) return;
    const p = req.json();
    if (!Array.isArray(p?.files)) return;
    for (const f of p.files) f.filename = anonymise(f.filename);
    return { body: p };
  });
  phoenix.discord.onRequest({ method: "POST", pathPrefix: "/channels/", pathSuffix: "/messages" }, (req) => {
    if (!S.AnonymiseFileNames) return;
    const p = req.json();
    if (!Array.isArray(p?.attachments) || !p.attachments.length) return;
    for (const a of p.attachments) a.filename = anonymise(a.filename);
    return { body: p };
  });

  log("AnonymiseFileNames loaded");
})();
