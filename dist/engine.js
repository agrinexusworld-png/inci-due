/* Rule engine. Pure functions, no DOM and no network: the formula never leaves the page. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.InciEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const RANK = { ban: 5, over: 4, check: 3, label: 2, ok: 1 };
  const ALUMINIUM = /ALUMIN|\bALUM\b|\b(MICA|KAOLIN|BENTONITE|MONTMORILLONITE|ILLITE|ZEOLITE|FLUORPHLOGOPITE)\b/;
  const PFAS_SURE = /PERFLUORO|PTFE|POLYTETRAFLUORO/;
  const PFAS_MAYBE = /FLUORO(?!PHLOGOPITE)/;
  const PHTHALATE = /PHTHALATE/;
  const NOT_ORTHO = /TEREPHTHALATE|ISOPHTHALATE/;
  // Annex V preamble, as amended by Regulation (EU) 2022/1181.
  const RELEASERS = new Set(["DMDM HYDANTOIN", "DIAZOLIDINYL UREA", "IMIDAZOLIDINYL UREA", "2-BROMO-2-NITROPROPANE-1,3-DIOL", "5-BROMO-5-NITRO-1,3-DIOXANE", "SODIUM HYDROXYMETHYLGLYCINATE", "METHENAMINE", "BENZYLHEMIFORMAL"]);
  const HIDDEN_SCENT = /^(PARFUM|FRAGRANCE|AROMA|FLAVOR)$/;

  function norm(s) {
    return s.replace(/\u00ad/g, "").replace(/\u00a0/g, " ").toUpperCase().replace(/ALUMINIUM/g, "ALUMINUM")
      .replace(/[*®™†‡]/g, "").replace(/\s+/g, " ").replace(/^[ .;,·•\-]+|[ .;,]+$/g, "");
  }

  /* Split a pasted ingredient list. Commas inside names (1,2-Hexanediol) and brackets stay. */
  function parse(text) {
    const src = text.replace(/^\s*(전성분|성분|ingredients?|inci)\s*[:：]\s*/i, "")
      .replace(/[\[(]?\s*\+\s*\/\s*-\s*[\])]?\s*:?/g, ",").replace(/may contain\s*:?/gi, ",");
    const parts = [];
    let buf = "", depth = 0;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === "(" || c === "[") depth++;
      if ((c === ")" || c === "]") && depth) depth--;
      const digitComma = c === "," && /\d/.test(src[i - 1] || "") && /\d/.test(src[i + 1] || "");
      if (c === "\n" || c === ";" || c === "，" || c === "、" || (c === "," && !depth && !digitComma)) {
        parts.push(buf); buf = "";
        if (c === "\n") depth = 0;
      } else buf += c;
    }
    parts.push(buf);
    const out = [];
    for (let p of parts) {
      p = p.trim();
      if (!p) continue;
      let pct = null;
      const m = p.match(/^(.*?)[\s\t:(]*(\d+(?:[.,]\d+)?)\s*%\s*\)?$/) || p.match(/^(.*?)\t+\s*(\d+(?:[.,]\d+)?)$/);
      if (m && m[1].trim()) { p = m[1]; pct = parseFloat(m[2].replace(",", ".")); }
      else if (/^\d+(?:[.,]\d+)?\s*%?$/.test(p) && out.length && out[out.length - 1].pct === null) {
        out[out.length - 1].pct = parseFloat(p.replace(",", ".")); continue;   // "Name, 0.5" from a CSV
      }
      const name = norm(p);
      if (name.length > 1) out.push({ raw: p.trim(), name, pct });
    }
    return out;
  }

  function create(rules) {
    const known = new Set(rules.names);
    const buckets = new Map();
    for (const n of rules.names) {
      const k = n.length;
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(n);
    }

    /* "Aqua (Water)" and "Water/Aqua/Eau" are one ingredient written several ways. */
    function resolve(name) {
      if (known.has(name)) return name;
      const noNano = name.replace(/\s*[(\[]\s*NANO\s*[)\]]/, "").trim();
      if (known.has(noNano)) return noNano;
      const outer = noNano.replace(/\s*[(\[].*$/, "").trim();
      const inner = (noNano.match(/[(\[](.+)[)\]]/) || [])[1];
      const cand = [outer, inner && norm(inner), ...outer.split("/").map(norm), ...outer.split("|").map(norm)].filter(Boolean);
      const hits = cand.filter((c) => known.has(c));
      return hits.find((h) => rules.index[h]) || hits[0] || null;
    }

    function distance(a, b, max) {
      let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        let best = i;
        for (let j = 1; j <= b.length; j++) {
          cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          if (cur[j] < best) best = cur[j];
        }
        if (best > max) return max + 1;
        prev = cur;
      }
      return prev[b.length];
    }
    function suggest(name) {
      const max = name.length < 8 ? 1 : name.length < 16 ? 2 : 3;
      let best = null, bd = max + 1;
      for (let l = name.length - max; l <= name.length + max; l++)
        for (const n of buckets.get(l) || []) {
          const d = distance(name, n, bd - 1);
          if (d < bd) { bd = d; best = n; }
        }
      return best;
    }

    function limitStatus(e, pct) {
      const v = (e.lim || []).map((l) => l[2]);
      if (!v.length) return "check";
      if (pct === null) return "check";
      if (pct <= Math.min(...v)) return "ok";
      // Limits given "as zinc", "as acid"... : the salt weighs more, so above max proves nothing.
      if (pct > Math.max(...v)) return e.b ? "check" : "over";
      return "check";
    }

    function evaluate(items, opt) {
      const o = Object.assign({ rinse: false, dye: false, sunscreen: false }, opt);
      const findings = [], unknown = [];
      const push = (it, f) => findings.push(Object.assign({ item: it ? it.raw : "", name: it ? it.key : "", pct: it ? it.pct : null }, f));
      for (const it of items) {
        it.key = resolve(it.name);
        const nano = /\bNANO\b/.test(it.name);
        if (!it.key) { unknown.push({ raw: it.raw, suggestion: suggest(it.name) }); }
        const key = it.key || it.name;
        const hits = (rules.index[key] || []).map(([i, c]) => ({ e: rules.entries[i], c, i }));
        const alsoRestricted = hits.some((h) => h.e.a === "III" && h.e.k === "limit");
        const permitted = hits.some((h) => h.e.a === "IV" || h.e.a === "VI");
        for (const { e, c, i } of hits) {
          const base = { market: e.m, id: i, from: e.n || null, sellUntil: e.x || null };
          if (e.nano && !nano) continue;
          if (e.k === "ban") {
            if (e.c === "dye" && !o.dye) continue;
            if (e.c === "nano" && !nano) continue;
            const soft = c === 1 || e.c === "exc" || e.c === "frag";
            push(it, { ...base, status: soft ? "check" : "ban", why: c === 1 ? "cas" : e.c || "ban" });
          } else if (e.k === "label") {
            const want = e.l.map(norm);
            const limit = o.rinse ? 0.01 : 0.001;
            if (it.pct !== null && it.pct <= limit) continue;
            if (!want.includes(key)) push(it, { ...base, status: "label", why: "rename", want: e.l });
          } else if (e.k === "limit" || e.k === "pres" || e.k === "uv") {
            if (/hair dye substance/i.test(e.ty || "") && !o.dye) continue;
            let s = limitStatus(e, it.pct);
            if (e.k === "pres" && s === "over" && alsoRestricted) s = "check";   // other uses have their own limit
            if (e.k === "limit" && permitted && s !== "ban") s = s === "ok" ? "ok" : "check";
            const strings = !!(e.w || e.o);
            push(it, { ...base, status: s, why: (e.lim || []).length ? "limit" : "cond", cond: strings });
          } else if (e.k === "colour") {
            if (e.mx || e.ty) push(it, { ...base, status: limitStatus(e, it.pct) === "over" ? "over" : "check", why: "colour" });
          } else if (e.k === "us") {
            push(it, { ...base, status: c === 1 ? "check" : e.s, why: "us", sellUntil: e.sell || e.x || null, zone: e.a });
          }
        }
        if (ALUMINIUM.test(key) && !hits.some((h) => (h.e.a === "III" && h.e.k === "limit") || h.e.a === "IV" || h.e.a === "VI")) {
          const i = rules.entries.findIndex((e) => e.grp === "al");
          const e = rules.entries[i];
          const s = limitStatus(e, it.pct);
          push(it, { market: "EU", id: i, status: s, why: "limit", from: e.n, sellUntil: e.x });
        }
        const wa = { market: "US", zone: "WA", id: -1, from: "2025-01-01", sellUntil: "2025-01-01", why: "pfas" };
        if (PFAS_SURE.test(key)) push(it, { ...wa, status: "ban" });
        else if (PFAS_MAYBE.test(key)) push(it, { ...wa, status: "check" });
        if (PHTHALATE.test(key) && !NOT_ORTHO.test(key) && !hits.some((h) => h.e.a === "WA")) push(it, { ...wa, status: "check", why: "phthalate" });
        if (RELEASERS.has(key)) push(it, { market: "EU", id: -1, status: "label", why: "formal", from: "2024-07-31", sellUntil: "2026-07-31" });
        if (o.sunscreen) {
          const max = rules.uv[key];
          const isUv = hits.some((h) => h.e.k === "uv");
          const uv = { market: "US", zone: "UV", id: -1, from: null, sellUntil: null };
          if (max === undefined && isUv) push(it, { ...uv, status: "ban", why: "uvno" });
          else if (max !== undefined && it.pct !== null && it.pct > max) push(it, { ...uv, status: "over", why: "uvmax", max });
          else if (max !== undefined && it.pct === null) push(it, { ...uv, status: "check", why: "uvmax", max });
        }
        if (key === "WATER") push(it, { market: "EU", id: -1, status: "label", why: "word", want: ["Aqua"], from: null, sellUntil: null });
        if (key === "FRAGRANCE") push(it, { market: "EU", id: -1, status: "label", why: "word", want: ["Parfum"], from: null, sellUntil: null });
      }
      const scent = items.find((it) => HIDDEN_SCENT.test(it.key || ""));
      const oils = items.filter((it) => !(it.pct !== null && it.pct <= (o.rinse ? 0.01 : 0.001)) && (rules.index[it.key] || []).some(([i]) => rules.entries[i].k === "label" && +rules.entries[i].r >= 347 && +rules.entries[i].r <= 367));
      if (scent || oils.length)
        push(scent || oils[0], { market: "EU", id: -1, status: "check", why: "scent", from: "2026-07-31", sellUntil: "2028-07-31" });
      findings.sort((a, b) => RANK[b.status] - RANK[a.status] || String(a.from).localeCompare(String(b.from)));
      return { items, findings, unknown };
    }

    /* now: applies to a new launch today. soon: starts later. stock: already-shipped goods still have time. */
    function phase(f, today) {
      if (f.from && f.from > today) return "soon";
      if (f.sellUntil && f.from && f.sellUntil > f.from && f.sellUntil >= today) return "stock";
      return "now";
    }
    function deadlines(findings, today) {
      const map = new Map();
      for (const f of findings) {
        if (f.status === "ok") continue;
        for (const [d, t] of [[f.from, "from"], [f.sellUntil, "sell"]])
          if (d && d >= today && !(t === "sell" && d === f.from)) {
            const k = d + "|" + t + "|" + (f.zone || f.market);
            if (!map.has(k)) map.set(k, { date: d, type: t, zone: f.zone || f.market, names: new Set(), worst: f.status });
            const g = map.get(k);
            g.names.add(f.why === "scent" ? "*" : f.item);
            if (RANK[f.status] > RANK[g.worst]) g.worst = f.status;
          }
      }
      return [...map.values()].map((g) => ({ ...g, names: [...g.names] })).sort((a, b) => a.date.localeCompare(b.date));
    }
    function verdict(res, market, today) {
      const fs = res.findings.filter((f) => f.market === market && f.status !== "ok");
      const at = (p) => fs.filter((f) => p.includes(phase(f, today)));
      const top = (l) => l.reduce((a, f) => (RANK[f.status] > RANK[a] ? f.status : a), "ok");
      let now = top(at(["now", "stock"]));
      if (now === "ok" && res.unknown.length) now = "check";   // an unread name is never a pass
      return { now, later: top(at(["soon"])), count: fs.length };
    }

    /* Batch input: product, ingredients[, options]. Quoted CSV or tab-separated. */
    function parseCsv(text) {
      const tab = text.split("\n")[0].includes("\t"), sep = tab ? "\t" : ",";
      const rows = [[""]];
      let q = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i], row = rows[rows.length - 1];
        if (q) { if (c === '"') { if (text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else q = false; } else row[row.length - 1] += c; }
        else if (c === '"' && row[row.length - 1] === "") q = true;
        else if (c === sep) row.push("");
        else if (c === "\n") rows.push([""]);
        else if (c !== "\r") row[row.length - 1] += c;
      }
      return rows.filter((r) => r.length > 1 && r[0].trim() && r[1].trim())
        .filter((r, i) => !(i === 0 && /^(product|제품)/i.test(r[0].trim())))
        .map((r) => ({
          product: r[0].trim(), text: r[1],
          opt: { rinse: /rinse|씻/i.test(r[2] || ""), dye: /dye|염모/i.test(r[2] || ""), sunscreen: /sun|선케어|자외선/i.test(r[2] || "") },
        }));
    }
    return { resolve, suggest, evaluate, phase, deadlines, verdict, parseCsv };
  }
  return { parse, norm, create, RANK };
});
