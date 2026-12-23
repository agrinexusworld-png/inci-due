#!/usr/bin/env node
/* MCP server over stdio (JSON-RPC 2.0, one message per line). No dependencies.
   The ingredient list never leaves this process; only the rule file is downloaded. */
"use strict";
const path = require("node:path");
const E = require("../src/engine.js");
const pkg = require("../package.json");
const RULES_URL = process.env.INCI_DUE_RULES_URL || "https://agrinexusworld-png.github.io/inci-due/rules.json";
const NOTE = "First screening only, not legal advice. Read the cited rule and have a regulatory expert confirm before launch.";
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

let rules = require(path.join(__dirname, "..", "dist", "rules.json"));
let eng = E.create(rules), fetchedAt = 0;
const today = () => new Date().toISOString().slice(0, 10);

async function refresh() {
  if (process.env.INCI_DUE_OFFLINE || Date.now() - fetchedAt < 864e5) return;
  fetchedAt = Date.now();
  try {
    const r = await fetch(RULES_URL, { signal: AbortSignal.timeout(8000) });
    const j = r.ok ? await r.json() : null;
    const whole = j && Array.isArray(j.entries) && Array.isArray(j.names) && j.index && j.uv && j.entries.length > 0.9 * rules.entries.length;
    if (whole && j.built >= rules.built) { eng = E.create(j); rules = j; }
  } catch (e) { process.stderr.write(`Using the bundled rules: ${e.message}\n`); }
}

const zoneOf = (e) => (e.m === "EU" ? "EU" : { FED: "US federal", CA: "California", WA: "Washington State" }[e.a]);
const cite = (e) => (e.m === "EU" ? `Annex ${e.a}/${e.r}, ${e.u}` : `${e.u}, ${e.r}`);
const WHY = {
  ban: "Prohibited substance.", dye: "Prohibited as a hair dye substance.", nano: "Prohibited in nano form.", frag: "Prohibited when used as a fragrance ingredient.",
  exc: "Allowed only if an exception is met.", cas: "Shares a CAS number with a prohibited substance; confirm it is the same material.",
  scent: "Allergens inside fragrance and essential oils must be named on the EU label above 0.001% (leave-on) or 0.01% (rinse-off).",
  formal: "If released formaldehyde in the finished product exceeds 0.001%, the EU label must say \"releases formaldehyde\".",
  colour: "Colorant with conditions on use area or level.", pfas: "PFAS or fluorinated ingredient; intentionally added PFAS are banned in Washington.",
  phthalate: "Banned in Washington if it is an ortho-phthalate.", uvno: "Not on the US OTC sunscreen active list.", cond: "Has conditions of use other than a level.",
};
const CITE = { pfas: "RCW 70A.560.020", phthalate: "RCW 70A.560.020", uvno: "FDA OTC monograph M020", uvmax: "FDA OTC monograph M020", scent: "(EU) 2023/1545", formal: "(EU) 2022/1181", word: "(EC) 1223/2009 Art. 19" };
const limits = (e) => (e.lim || []).map((l) => `${l[1] ? l[1] + ": " : ""}${l[2]}%`);

function finding(f) {
  const e = rules.entries[f.id];
  const why = f.why === "rename" || f.why === "word" ? `The EU label must use: ${f.want.join(" or ")}.`
    : f.why === "uvmax" ? `US sunscreen limit ${f.max}%.`
    : f.why === "limit" ? (f.pct === null ? "Has concentration limits; no percentage was given." : `${f.pct}% entered; compare with the limits.`)
    : f.why === "us" ? (f.status === "ban" ? "Cannot be sold with this ingredient intentionally added." : "Restricted under conditions.") : WHY[f.why] || "";
  return {
    ingredient: f.item, market: e ? zoneOf(e) : f.zone === "WA" ? "Washington State" : f.zone === "UV" ? "US federal" : "EU",
    status: { ban: "prohibited", over: "over_limit", check: "needs_review", label: "label_change" }[f.status], reason: why,
    ...(e && e.lim ? { limits: limits(e) } : {}), ...(e && (e.o || e.w) ? { conditions: [e.o, e.w].filter(Boolean).join("\n").slice(0, 1200) } : {}),
    applies_from: f.from || "in force", ...(f.sellUntil && f.sellUntil !== f.from ? { existing_stock_until: f.sellUntil } : {}),
    source: e ? cite(e) : CITE[f.why] || "",
  };
}
const meta = () => ({ rules_built: rules.built, eu_lists_updated: rules.updated, note: NOTE });

const TOOLS = [
  { name: "check_ingredients", title: "Check a cosmetic ingredient list",
    description: "Screen a cosmetic ingredient list (INCI names, optionally with percentages) against EU Annexes II to VI, FDA, California and Washington rules. Returns bans, limits, label changes, start dates and last sale dates. Names it cannot read are returned as unread and were not screened.",
    inputSchema: { type: "object", required: ["ingredients"], additionalProperties: false, properties: {
      ingredients: { type: "string", maxLength: 20000, description: "Comma or line separated INCI list, e.g. \"Aqua, Glycerin, Retinol 0.3%\"" },
      rinse_off: { type: "boolean", description: "Product is rinsed off" }, us_sunscreen: { type: "boolean", description: "Sold as a sunscreen in the US" }, hair_dye: { type: "boolean", description: "Product is a hair dye" } } },
    run(a) {
      const res = eng.evaluate(E.parse(a.ingredients), { rinse: !!a.rinse_off, sunscreen: !!a.us_sunscreen, dye: !!a.hair_dye });
      if (!res.items.length) throw new Error("No ingredient names found in the text.");
      return { checked: res.items.length, findings: res.findings.filter((f) => f.status !== "ok").map(finding),
        unread_names: res.unknown.map((u) => ({ name: u.raw, ...(u.suggestion ? { did_you_mean: u.suggestion } : {}) })), ...meta() };
    } },
  { name: "lookup_ingredient", title: "Look up one ingredient",
    description: "List every EU, FDA, California and Washington rule in the data for one cosmetic ingredient (INCI name).",
    inputSchema: { type: "object", required: ["name"], additionalProperties: false, properties: { name: { type: "string", maxLength: 300 } } },
    run(a) {
      const n = E.norm(a.name), key = eng.resolve(n);
      if (!key) return { found: false, did_you_mean: eng.suggest(n), ...meta() };
      return { found: true, name: key, rules: (rules.index[key] || []).map(([i, c]) => {
        const e = rules.entries[i];
        return { market: zoneOf(e), title: e.t, type: { ban: "prohibited", limit: "restricted", label: "name on label", pres: "allowed preservative", uv: "allowed UV filter", colour: "allowed colorant", us: e.s === "ban" ? "prohibited" : "restricted" }[e.k],
          match: c === 0 ? "name" : "same CAS number only, confirm identity", ...(e.lim ? { limits: limits(e) } : {}), ...(e.o ? { conditions: e.o.slice(0, 1200) } : {}),
          applies_from: e.n || "in force", ...((e.sell || e.x) && (e.sell || e.x) !== e.n ? { existing_stock_until: e.sell || e.x } : {}), source: cite(e) };
      }), ...meta() };
    } },
  { name: "upcoming_deadlines", title: "List upcoming deadlines",
    description: "List coming start dates and last sale dates for cosmetic ingredient rules in the EU, California and Washington.",
    inputSchema: { type: "object", additionalProperties: false, properties: { within_days: { type: "integer", minimum: 1, maximum: 3650, description: "Default 365" }, market: { type: "string", enum: ["EU", "US"] } } },
    run(a) {
      const from = today(), to = new Date(Date.now() + (a.within_days || 365) * 864e5).toISOString().slice(0, 10), map = new Map();
      for (const e of rules.entries) {
        if (a.market && e.m !== a.market) continue;
        for (const [d, type] of [[e.n, "applies from"], [e.sell || e.x, "last sale date for existing stock"]]) {
          if (!d || d < from || d > to || (type !== "applies from" && d === e.n)) continue;
          const k = `${d}|${zoneOf(e)}|${type}`;
          if (!map.has(k)) map.set(k, { date: d, market: zoneOf(e), type, substances: [] });
          map.get(k).substances.push(`${e.t.slice(0, 120)} (${cite(e)})`);
        }
      }
      return { deadlines: [...map.values()].sort((x, y) => x.date.localeCompare(y.date)), ...meta() };
    } },
];

function invalid(schema, a) {
  if (typeof a !== "object" || a === null || Array.isArray(a)) return "arguments must be an object";
  for (const k of schema.required || []) if (a[k] === undefined) return `${k} is required`;
  for (const [k, v] of Object.entries(a)) {
    const p = schema.properties[k];
    if (!p) return `unknown argument ${k}`;
    if (p.type === "integer" ? !Number.isInteger(v) : typeof v !== p.type) return `${k} must be a ${p.type}`;
    if (p.maxLength && v.length > p.maxLength) return `${k} is too long`;
    if ((p.minimum && v < p.minimum) || (p.maximum && v > p.maximum)) return `${k} is out of range`;
    if (p.enum && !p.enum.includes(v)) return `${k} must be one of ${p.enum.join(", ")}`;
  }
  return null;
}

async function handle(m) {
  switch (m.method) {
    case "initialize": {
      const v = m.params && m.params.protocolVersion;
      return { protocolVersion: VERSIONS.includes(v) ? v : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "inci-due", title: "INCI Due", version: pkg.version }, instructions: NOTE };
    }
    case "ping": return {};
    case "tools/list": return { tools: TOOLS.map(({ run, ...t }) => ({ ...t, annotations: { readOnlyHint: true, openWorldHint: false } })) };
    case "tools/call": {
      const p = m.params || {}, tool = TOOLS.find((t) => t.name === p.name);
      if (!tool) throw Object.assign(new Error(`Unknown tool: ${p.name}`), { code: -32602 });
      const args = p.arguments || {}, bad = invalid(tool.inputSchema, args);
      if (bad) return { isError: true, content: [{ type: "text", text: bad }] };
      await refresh();
      try { return { content: [{ type: "text", text: JSON.stringify(tool.run(args), null, 1) }] }; }
      catch (e) { return { isError: true, content: [{ type: "text", text: e.message }] }; }
    }
    default: throw Object.assign(new Error(`Method not found: ${m.method}`), { code: -32601 });
  }
}

const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...o }) + "\n");
require("node:readline").createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let m;
  try { m = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: "Parse error" } }); }
  if (m === null || typeof m !== "object" || typeof m.method !== "string") return m && m.id === undefined ? undefined : send({ id: (m && m.id) ?? null, error: { code: -32600, message: "Invalid request" } });
  if (m.id === undefined) return;   // notification
  try { send({ id: m.id, result: await handle(m) }); }
  catch (e) { send({ id: m.id, error: { code: e.code || -32603, message: e.message } }); }
});
