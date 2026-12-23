const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

function talk(messages) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(__dirname, "..", "mcp", "server.js")], { env: { ...process.env, INCI_DUE_OFFLINE: "1" } });
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    p.on("error", reject);
    p.on("close", () => resolve(out.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))));
    p.stdin.end(messages.map((m) => (typeof m === "string" ? m : JSON.stringify({ jsonrpc: "2.0", ...m }))).join("\n") + "\n");
  });
}
const call = (id, name, args) => ({ id, method: "tools/call", params: { name, arguments: args } });
const body = (r) => JSON.parse(r.result.content[0].text);

test("handshake, tool list and notifications", async () => {
  const r = await talk([{ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, { method: "notifications/initialized" }, { id: 2, method: "tools/list" }]);
  assert.equal(r.length, 2);
  assert.equal(r[0].result.protocolVersion, "2025-06-18");
  assert.deepEqual(r[1].result.tools.map((t) => t.name), ["check_ingredients", "lookup_ingredient", "upcoming_deadlines"]);
});
test("check_ingredients reports bans with dates and never hides unread names", async () => {
  const [r] = await talk([call(1, "check_ingredients", { ingredients: "Aqua, DMDM Hydantoin 0.2%, Niacinamde" })]);
  const wa = body(r).findings.find((f) => f.market === "Washington State");
  assert.deepEqual([wa.status, wa.applies_from, wa.existing_stock_until], ["prohibited", "2027-01-01", "2027-12-31"]);
  assert.equal(body(r).unread_names[0].did_you_mean, "NIACINAMIDE");
});
test("lookup and deadlines", async () => {
  const [a, b] = await talk([call(1, "lookup_ingredient", { name: "cyclotetrasiloxane" }), call(2, "upcoming_deadlines", { within_days: 3650, market: "EU" })]);
  assert.ok(body(a).rules.some((x) => x.market === "California"));
  assert.ok(body(b).deadlines.length && body(b).deadlines.every((d) => d.market === "EU"));
});
test("bad input is refused without a crash", async () => {
  const r = await talk(["{not json", call(1, "check_ingredients", {}), call(2, "check_ingredients", { ingredients: 5 }), call(3, "nope", {}), { id: 4, method: "x/y" }, call(5, "check_ingredients", { ingredients: " , " }), { id: 6, method: "ping" }]);
  assert.equal(r[0].error.code, -32700);
  const by = Object.fromEntries(r.map((x) => [x.id, x]));
  assert.ok(by[1].result.isError && by[2].result.isError && by[5].result.isError);
  assert.equal(by[3].error.code, -32602);
  assert.equal(by[4].error.code, -32601);
  assert.deepEqual(by[6].result, {});
});
