const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../src/engine.js");
const rules = require("../dist/rules.json");
const eng = E.create(rules);
const DAY = "2026-12-23";
const run = (t, o) => eng.evaluate(E.parse(t), o);
const find = (r, n, a) => r.findings.filter((f) => f.name === n && (!a || (f.id >= 0 ? rules.entries[f.id].a === a : f.zone === a)));

test("parser keeps commas that belong to a name", () => {
  assert.deepEqual(E.parse("Water, 1,2-Hexanediol, Aqua (Water, Purified), Glycerin").map((x) => x.name),
    ["WATER", "1,2-HEXANEDIOL", "AQUA (WATER, PURIFIED)", "GLYCERIN"]);
});
test("parser reads percentages in the common layouts", () => {
  assert.deepEqual(E.parse("Retinol 0.1%\nPhenoxyethanol (0,9 %)\nNiacinamide\t5").map((x) => x.pct), [0.1, 0.9, 5]);
  assert.deepEqual(E.parse("전성분: Water, CI 77891, CI 19140").map((x) => [x.name, x.pct]), [["WATER", null], ["CI 77891", null], ["CI 19140", null]]);
  assert.equal(E.parse("1,2-Hexanediol 2%")[0].pct, 2);
  assert.equal(E.parse("PEG-40, Polyquaternium-7").length, 2);
});
test("Lilial is banned in the EU now and in California from 2027", () => {
  const r = run("Water, Butylphenyl Methylpropional");
  assert.equal(find(r, "BUTYLPHENYL METHYLPROPIONAL", "II")[0].status, "ban");
  const ca = find(r, "BUTYLPHENYL METHYLPROPIONAL", "CA")[0];
  assert.equal(ca.from, "2027-01-01");
  assert.equal(eng.phase(ca, DAY), "soon");
  assert.equal(eng.phase(ca, "2027-01-01"), "now");
});
test("formaldehyde releasers: Washington from 2027-01-01, stock until year end", () => {
  const f = find(run("DMDM Hydantoin 0.3%"), "DMDM HYDANTOIN");
  assert.equal(f.find((x) => x.zone === "WA").status, "ban");
  assert.equal(f.find((x) => x.zone === "WA").sellUntil, "2027-12-31");
  assert.equal(f.find((x) => x.market === "EU" && x.why === "limit").status, "ok");
});
test("retinol: 0.3 % is type dependent, 1 % is over or needs review, 0.05 % passes", () => {
  const s = (p) => find(run(`Retinol ${p}%`), "RETINOL", "III")[0].status;
  assert.equal(s(0.05), "ok");
  assert.equal(s(0.3), "check");
  assert.notEqual(s(1), "ok");
  const f = find(run("Retinol 1%"), "RETINOL", "III")[0];
  assert.deepEqual([f.from, f.sellUntil], ["2025-11-01", "2027-05-01"]);
});
test("plain limits: phenoxyethanol 1 %, kojic acid 1 %", () => {
  assert.equal(find(run("Phenoxyethanol 0.9%"), "PHENOXYETHANOL")[0].status, "ok");
  assert.equal(find(run("Phenoxyethanol 1.2%"), "PHENOXYETHANOL")[0].status, "over");
  assert.equal(find(run("Kojic Acid 2%"), "KOJIC ACID", "III")[0].status, "over");
});
test("allergen clocks: old 26 already due, new ones 2026-07-31 / 2028-07-31", () => {
  const e = (r) => rules.entries.find((x) => x.a === "III" && x.r === r && x.k === "label");
  assert.equal(e("84").n, undefined);
  assert.deepEqual([e("366").n, e("366").x], ["2026-07-31", "2028-07-31"]);
  assert.equal(rules.entries.filter((x) => x.k === "label").length, 81);
});
test("EU group label name is proposed for rose oil", () => {
  const f = find(run("Rosa Damascena Flower Oil"), "ROSA DAMASCENA FLOWER OIL", "III")[0];
  assert.equal(f.status, "label");
  assert.deepEqual(f.want, ["Rose Flower Oil/Extract"]);
});
test("allergen below the label threshold is left alone", () => {
  assert.equal(find(run("Rosa Damascena Flower Oil 0.0005%"), "ROSA DAMASCENA FLOWER OIL").length, 0);
  assert.equal(find(run("Rosa Damascena Flower Oil 0.005%", { rinse: true }), "ROSA DAMASCENA FLOWER OIL").length, 0);
  assert.deepEqual(find(run("Rosa Damascena Flower Oil 0.005%"), "ROSA DAMASCENA FLOWER OIL").map((f) => f.why).sort(), ["rename", "scent"]);
});
test("Regulation 2026/909 dates", () => {
  for (const [n, a] of [["BENZYL SALICYLATE", "III"], ["ZINC PCA", "III"], ["TRIPHENYL PHOSPHATE", "II"], ["DIETHYLAMINO HYDROXYBENZOYL HEXYL BENZOATE", "VI"]]) {
    const f = find(run(n + " 50%"), n, a).find((x) => x.from === "2027-01-01");
    assert.ok(f, n);
    assert.equal(f.sellUntil, "2028-07-01");
  }
  assert.equal(find(run("Aluminum Starch Octenylsuccinate 50%"), "ALUMINUM STARCH OCTENYLSUCCINATE")[0].from, "2027-01-01");
});
test("conditional bans ask instead of condemning", () => {
  assert.equal(find(run("Petrolatum"), "PETROLATUM")[0].status, "check");
  assert.equal(find(run("CI 45380"), "CI 45380", "II").length, 0);
  assert.equal(find(run("CI 45380", { dye: true }), "CI 45380", "II").length, 1);
  assert.equal(find(run("Gold"), "GOLD", "II").length, 0);
  assert.equal(find(run("Gold (nano)"), "GOLD", "II")[0].status, "ban");
});
test("US sunscreen: unapproved filters are flagged only for SPF products", () => {
  const t = "Diethylamino Hydroxybenzoyl Hexyl Benzoate 3%, Zinc Oxide 10%, Bis-Ethylhexyloxyphenol Methoxyphenyl Triazine 5%";
  const us = (r) => r.findings.filter((f) => f.zone === "UV" && f.status !== "ok").map((f) => f.name);
  assert.deepEqual(us(run(t, { sunscreen: true })), ["DIETHYLAMINO HYDROXYBENZOYL HEXYL BENZOATE"]);
  assert.deepEqual(us(run(t)), []);
});
test("an unread name is never a pass, and typos get a suggestion", () => {
  const r = run("Water, Niacinamde");
  assert.equal(r.unknown[0].suggestion, "NIACINAMIDE");
  assert.equal(eng.verdict(r, "US", DAY).now, "check");
});
test("everyday formula raises no ban and no over-limit", () => {
  const r = run("Aqua, Glycerin, Butylene Glycol, 1,2-Hexanediol, Niacinamide, Snail Secretion Filtrate, Centella Asiatica Extract, Sodium Hyaluronate, Panthenol, Allantoin, Adenosine, Betaine, Carbomer, Arginine, Tocopherol, Citric Acid, Xanthan Gum, Ethylhexylglycerin, Disodium EDTA, Caprylic/Capric Triglyceride, Dimethicone, Cetearyl Alcohol, Squalane, Madecassoside, Beta-Glucan");
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.findings.filter((f) => f.status !== "ok").map((f) => [f.name, f.status]), []);
});
test("fragrance triggers the allergen breakdown request", () => {
  assert.equal(run("Aqua, Parfum").findings[0].why, "scent");
});
test("PFAS and phthalates for Washington", () => {
  assert.equal(run("PTFE").findings[0].status, "ban");
  assert.equal(run("Synthetic Fluorphlogopite").findings.filter((f) => f.why === "pfas").length, 0);
  assert.equal(run("Polyethylene Terephthalate").findings.length, 0);
});
test("deadlines are future only, sorted, and grouped", () => {
  const d = eng.deadlines(run("DMDM Hydantoin, Retinol 0.3%, Parfum, Cyclotetrasiloxane").findings, DAY);
  assert.deepEqual(d.map((x) => x.date), [...d.map((x) => x.date)].sort());
  assert.ok(d.every((x) => x.date >= DAY));
  assert.deepEqual([...new Set(d.map((x) => x.date))], ["2027-01-01", "2027-05-01", "2027-12-31", "2028-07-31"]);
});
test("batch CSV with quotes and options", () => {
  const p = eng.parseCsv('product,ingredients,type\n"A, cream","Water, Glycerin",\nWash,"Aqua, Parfum",rinse-off\n');
  assert.equal(p.length, 2);
  assert.equal(p[0].product, "A, cream");
  assert.equal(p[1].opt.rinse, true);
});
test("rule file is complete enough to trust", () => {
  const n = (a) => rules.entries.filter((e) => e.a === a).length;
  assert.ok(n("II") > 1700 && n("III") > 370 && n("IV") > 150 && n("V") > 50 && n("VI") > 30);
  assert.ok(rules.names.length > 25000);
});
test("D4 is a definite EU ban, and releasers carry the EU formaldehyde warning", () => {
  assert.equal(find(run("Cyclotetrasiloxane"), "CYCLOTETRASILOXANE", "II")[0].status, "ban");
  assert.ok(run("DMDM Hydantoin 0.2%").findings.some((f) => f.why === "formal" && f.status === "label"));
});
