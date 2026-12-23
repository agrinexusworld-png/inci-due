{
const $ = (id) => document.getElementById(id);
const cfg = window.APP_CONFIG;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const d = new Date();
const TODAY = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
let lang = store.get("lang") || ((navigator.language || "").startsWith("ko") ? "ko" : "en"), tab = "all", rules, eng, res, batch = [], paid = false;

const SAMPLE = "Aqua, Glycerin, Butylene Glycol, Cyclotetrasiloxane, Niacinamide 5%, Retinol 0.3%, Zinc PCA 1.2%, Rosa Damascena Flower Oil 0.05%, Phenoxyethanol 0.9%, DMDM Hydantoin 0.2%, Tocopherol, Parfum";
const SAMPLE_CSV = `product,ingredients,type
Snail cream,"Aqua, Snail Secretion Filtrate, Glycerin, Niacinamide, Panthenol, Carbomer",leave-on
Scalp shampoo,"Aqua, Sodium Laureth Sulfate, Zinc PCA 0.5%, DMDM Hydantoin 0.3%, Parfum",rinse-off
Daily SPF 50,"Aqua, Zinc Oxide 12%, Diethylamino Hydroxybenzoyl Hexyl Benzoate 4%, Glycerin",sunscreen
Night serum,"Aqua, Retinol 0.5%, Squalane, Kojic Acid 2%, Phenoxyethanol 0.8%",leave-on`;

const T = {
ko: { other: "English", brand: "INCI 마감", beta: "무료 베타", ndl: "마감 일정", ncal: "달력에 추가", nai: "AI 도구 연결", nterms: "이용약관", npriv: "개인정보 안내", chk: "공식 자료와 마지막으로 대조한 날", pend: (z) => `${z} 공식 원문이 바뀌어 검토하고 있습니다. 해당 지역의 결과가 최신이 아닐 수 있습니다.`, fb: "틀린 판정이나 필요한 기능 알려 주기 (공개 게시판입니다. 처방은 적지 마세요)", h1: "이 전성분, 유럽과 미국에서 언제까지 팔 수 있나요?", lead: "성분표를 붙여 넣으면 금지·한도·표기 문제를 날짜 순으로 보여 줍니다.",
 paste: "영문 전성분 (함량은 아는 것만, 예: Retinol 0.3%)", rinse: "씻어내는 제품", sun: "미국에 자외선차단제로 판매", dye: "염모제", go: "검사하기", clear: "비우기",
 private: "처방은 이 브라우저 안에서만 계산되며 서버로 보내지 않습니다. 처음 보이는 성분표는 예시입니다.", dl: "다가오는 마감", c1: "성분", c2: "판정", c3: "이유와 할 일", c4: "적용 시점",
 copy: "표 복사", print: "인쇄 / PDF", down: "CSV 내려받기", bh: "제품 전체를 한 번에", bp: "제품이 많다면 표로 넣으세요. 가장 급한 제품부터 정렬됩니다.", bl: "CSV: 제품명, 전성분, 유형(rinse-off / sunscreen / hair dye)", pick: "파일 선택", run: "전체 검사",
 b1: "제품", b3: "첫 마감", us: "미국", buy: "이용권 구매", act: "키 적용", sh: "무엇을 근거로 판정하나요",
 legal: "이 결과는 1차 선별용 참고 자료이며 법률 자문, 안전성 평가(CPSR) 또는 통관 보증이 아닙니다. 연방 색소 규정, 캐나다, 영국, 아세안, 중국 규정은 아직 검사하지 않습니다. 출시 전에는 책임자(RP) 또는 규제 전문가의 확인을 받으세요.",
 st: { ban: "금지", over: "한도 초과", check: "확인 필요", label: "표기 수정", ok: "통과" }, all: "전체", now: "지금 적용", later: "예정", euNow: "유럽 신규 출시", usNow: "미국 판매",
 n: (n) => n ? `확인할 항목 ${n}건` : "걸리는 항목이 없습니다", none: "이 성분표에 예정된 마감이 없습니다.", copied: "복사했습니다", nocopy: "복사가 막혀 있습니다. 표를 직접 선택해 주세요.",
 unk: "사전에서 찾지 못한 이름", unkp: "철자를 고치거나 INCI 공식 명칭으로 바꿔 다시 검사하세요. 이 성분은 검사되지 않았습니다.", sug: "혹시", fix: "바꾸기",
 from: "부터", inforce: "시행 중", sell: "기존 재고는 이 날까지", stop: "기존 재고 판매 종료", stopWa: "주내 소매점의 기존 재고 판매 종료", sellWa: "주내 소매점은 기존 재고를 이 날까지", start: "신규 제품에 적용 시작", startUS: "판매 금지·제한 시작", scentAll: "향료·정유의 알레르겐 표시",
 zone: { EU: "유럽", FED: "미국 연방", CA: "캘리포니아", WA: "워싱턴주", UV: "미국 연방" }, more: "규정 원문", limited: (n) => `이용권 없이는 ${n}개까지 검사합니다.`, bad: "유효하지 않은 키입니다.", good: "이용권이 적용되었습니다.", neterr: "확인 서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.", empty: "제품명과 전성분이 있는 행을 찾지 못했습니다." },
en: { other: "한국어", brand: "INCI Due", beta: "Free beta", ndl: "Deadlines", ncal: "Add to calendar", nai: "For AI tools", nterms: "Terms", npriv: "Privacy", chk: "Checked against official sources", pend: (z) => `The official text for ${z} changed and is being reviewed. Results for it may be out of date.`, fb: "Report a wrong result or request a feature (public board, please leave formulas out)", h1: "How long can you sell this formula in the EU and US?", lead: "Paste an ingredient list and see bans, limits and label fixes in date order.",
 paste: "INCI list (add % where you know it, e.g. Retinol 0.3%)", rinse: "Rinse-off product", sun: "Sold as a sunscreen in the US", dye: "Hair dye", go: "Check", clear: "Clear",
 private: "The formula is checked inside this browser and is never sent to a server. The list shown at first is a sample.", dl: "Coming deadlines", c1: "Ingredient", c2: "Result", c3: "Why, and what to do", c4: "When",
 copy: "Copy table", print: "Print / PDF", down: "Download CSV", bh: "Your whole range at once", bp: "Paste a table of products. The most urgent ones come first.", bl: "CSV: product, ingredients, type (rinse-off / sunscreen / hair dye)", pick: "Choose file", run: "Check all",
 b1: "Product", b3: "First deadline", us: "US", buy: "Buy a licence", act: "Apply key", sh: "What the results are based on",
 legal: "This is a first screening, not legal advice, a safety assessment (CPSR) or a customs guarantee. US colour additive rules, Canada, the UK, ASEAN and China are not checked yet. Have your Responsible Person or a regulatory expert confirm before launch.",
 st: { ban: "Banned", over: "Over limit", check: "Needs review", label: "Fix label", ok: "Pass" }, all: "All", now: "In force", later: "Upcoming", euNow: "New launch in the EU", usNow: "Sale in the US",
 n: (n) => n ? `${n} item${n > 1 ? "s" : ""} to look at` : "Nothing flagged", none: "No upcoming deadline for this list.", copied: "Copied", nocopy: "Copying is blocked here. Select the table by hand.",
 unk: "Names not in the dictionary", unkp: "Fix the spelling or use the official INCI name, then check again. These were not screened.", sug: "Did you mean", fix: "Replace",
 from: "from", inforce: "In force", sell: "Existing stock until", stop: "Last day for existing stock", stopWa: "Last day for in-state retailers to sell existing stock", sellWa: "In-state retailers may sell existing stock until", start: "Applies to new products", startUS: "Ban or limit starts", scentAll: "Allergen labelling for fragrance and essential oils",
 zone: { EU: "EU", FED: "US federal", CA: "California", WA: "Washington State", UV: "US federal" }, more: "Text of the rule", limited: (n) => `Up to ${n} products without a licence.`, bad: "This key is not valid.", good: "Licence applied.", neterr: "Could not reach the licence server. Try again shortly.", empty: "No rows with a product name and ingredients were found." } };
const t = (k) => T[lang][k];

function why(f) {
  const e = rules.entries[f.id] || {}, ko = lang === "ko", lim = e.lim || [], v = lim.map((l) => l[2]);
  const range = v.length ? (Math.min(...v) === Math.max(...v) ? `${v[0]}%` : `${Math.min(...v)}–${Math.max(...v)}%`) : "";
  const basis = e.b ? (ko ? " (산·금속 등 환산 기준)" : " (expressed as acid, metal or base)") : "";
  switch (f.why) {
    case "ban": return ko ? "사용 금지 물질입니다. 처방에서 빼거나 대체하세요." : "Prohibited substance. Remove or replace it.";
    case "dye": return ko ? "염모제 성분으로는 금지입니다." : "Prohibited as a hair dye substance.";
    case "nano": return ko ? "나노 형태는 금지입니다." : "Prohibited in nano form.";
    case "frag": return ko ? "향료 목적이면 금지입니다. 배합 목적을 확인하세요." : "Prohibited when used as a fragrance ingredient. Confirm its purpose.";
    case "exc": return ko ? "예외 조건을 충족해야만 쓸 수 있습니다. 원료사에 조건 충족 증빙을 요청하세요." : "Allowed only if an exception is met. Ask your supplier for proof.";
    case "cas": return ko ? "금지 물질과 CAS 번호가 같습니다. 같은 원료인지 원료사에 확인하세요." : "Shares a CAS number with a prohibited substance. Ask your supplier if it is the same material.";
    case "rename": return ko ? `유럽 라벨에는 ‘${f.want.join("’ 또는 ‘")}’(으)로 표시해야 합니다.` : `Must appear on the EU label as “${f.want.join("” or “")}”.`;
    case "word": return ko ? `유럽 라벨에서는 ‘${f.want[0]}’ 표기를 씁니다.` : `EU labels use “${f.want[0]}”.`;
    case "scent": return ko ? "향료·정유에 든 알레르겐을 성분표에 개별 표시해야 합니다(씻어내지 않는 제품 0.001%, 씻어내는 제품 0.01% 초과 시). 향료사에 확대된 목록 기준의 알레르겐 함량표를 요청하세요." : "Allergens inside fragrance and essential oils must be listed one by one above 0.001% (leave-on) or 0.01% (rinse-off). Ask your fragrance house for a breakdown against the extended list.";
    case "formal": return ko ? "완제품의 총 방출 포름알데하이드가 0.001%(10ppm)를 넘으면 라벨에 ‘releases formaldehyde’ 문구가 필요합니다." : "If total released formaldehyde in the finished product exceeds 0.001% (10 ppm), the label must say “releases formaldehyde”.";
    case "colour": return ko ? "색소 사용 부위·함량 조건이 있습니다. 원문을 확인하세요." : "This colorant has conditions on use area or level. See the text.";
    case "pfas": return f.status === "ban" ? (ko ? "PFAS로 분류되는 이름입니다. 의도적 첨가가 금지됩니다." : "The name indicates a PFAS. Intentional use is banned.") : (ko ? "불소계 성분입니다. PFAS에 해당하는지 원료사에 확인하세요." : "Fluorinated ingredient. Ask your supplier whether it is a PFAS.");
    case "phthalate": return ko ? "오르토프탈레이트이면 금지입니다. 구조를 확인하세요." : "Banned if it is an ortho-phthalate. Confirm the structure.";
    case "uvno": return ko ? "미국 OTC 자외선차단 성분 목록에 없습니다. SPF 제품으로 팔려면 신약 승인이 필요합니다." : "Not on the US OTC sunscreen list. Selling it as an SPF product needs a new drug approval.";
    case "uvmax": return ko ? `미국 자외선차단제 한도는 ${f.max}%입니다.` : `US sunscreen limit is ${f.max}%.`;
    case "us": return (f.status === "ban" ? (ko ? "의도적으로 넣은 제품은 판매할 수 없습니다. 대체 원료로 바꾸세요." : "Products with this ingredient intentionally added cannot be sold. Reformulate.") : (ko ? "조건부 제한입니다. 원문 조건을 확인하세요." : "Restricted under conditions. See the text.")) + (e.o ? " " : "");
    default:
      if (!range) return ko ? "함량 외의 사용 조건이 있습니다. 원문을 확인하세요." : "Has conditions of use other than a level. See the text.";
      if (f.status === "over") return ko ? `입력 ${f.pct}%가 최대 한도 ${Math.max(...v)}%를 넘습니다.` : `${f.pct}% is above the highest limit, ${Math.max(...v)}%.`;
      if (f.pct === null) return ko ? `한도 ${range}${basis}. 함량을 입력하면 판정합니다.` : `Limit ${range}${basis}. Add the % to get a result.`;
      return ko ? `입력 ${f.pct}%, 한도 ${range}${basis}. 제품 유형에 맞는 한도를 확인하세요.` : `${f.pct}% entered, limit ${range}${basis}. Check the limit for your product type.`;
  }
}
function when(f) {
  const s = [f.from ? (f.from > TODAY ? (lang === "ko" ? `${f.from}${t("from")}` : `${t("from")} ${f.from}`) : t("inforce")) : t("inforce")];
  if (f.sellUntil && f.sellUntil !== f.from && f.sellUntil >= TODAY) s.push(`${t(f.zone === "WA" ? "sellWa" : "sell")} ${f.sellUntil}`);
  return s;
}
const cite = (f) => {
  const e = rules.entries[f.id];
  if (e) return e.m === "EU" ? `Annex ${e.a}/${e.r}, ${e.u}` : `${e.u}, ${e.r}`;
  return { pfas: "RCW 70A.560", phthalate: "RCW 70A.560", uvno: "FDA M020", uvmax: "FDA M020", scent: "(EU) 2023/1545", formal: "(EU) 2022/1181", word: "(EC) 1223/2009 Art. 19" }[f.why] || "";
};
function original(f) {
  const e = rules.entries[f.id];
  if (!e) return "";
  const lines = [e.t];
  if ((e.lim || []).some((l) => l[1])) lines.push(e.lim.map((l) => `${l[0] ? `(${l[0]}) ` : ""}${l[1]}: ${l[2]}%`).join("\n"));
  else lines.push(e.ty, e.mx);
  lines.push(e.o, e.w);
  return lines.filter(Boolean).join("\n");
}
const visible = () => res.findings.filter((f) => f.status !== "ok" && (tab === "all" || (eng.phase(f, TODAY) === "soon") === (tab === "later")));

function draw() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-t]").forEach((n) => { n.textContent = t(n.dataset.t); });
  $("lang").textContent = t("other");
  document.querySelectorAll("[data-p]").forEach((n) => { n.href = (lang === "ko" ? "ko/" : "") + n.dataset.p; });
  const { pending, ...seen } = cfg.checked;
  $("checked").innerHTML = `${t("chk")}: ${Object.entries(seen).map(([z, day]) => `${t("zone")[z]} ${esc(day)}`).join(", ")}` + (pending.length ? `<br><b>${esc(t("pend")(pending.map((z) => t("zone")[z]).join(", ")))}</b>` : "");
  if (!res) return;
  $("marks").innerHTML = [["EU", "euNow"], ["US", "usNow"]].map(([m, k]) => {
    const v = eng.verdict(res, m, TODAY);
    return `<div class="${v.now}"><span class="small">${t(k)}</span><b>${t("st")[v.now]}</b>${v.later !== "ok" ? `<span class="small">${t("later")}: <b class="${v.later}" style="display:inline;font-size:inherit">${t("st")[v.later]}</b></span>` : ""}</div>`;
  }).join("");
  const dl = eng.deadlines(res.findings, TODAY);
  $("line").innerHTML = dl.map((g) => {
    const days = Math.round((Date.parse(g.date) - Date.parse(TODAY)) / 864e5);
    const act = g.type === "sell" ? t(g.zone === "WA" ? "stopWa" : "stop") : g.zone === "EU" ? t("start") : t("startUS");
    return `<li><time datetime="${g.date}">${g.date}<span>D-${days}</span></time><p><b class="${g.worst}">${t("zone")[g.zone]}</b> ${act}<br>${g.names.map((n) => n === "*" ? t("scentAll") : esc(n)).join(", ")}</p></li>`;
  }).join("") || `<li style="display:block">${t("none")}</li>`;
  const all = res.findings.filter((f) => f.status !== "ok"), soon = all.filter((f) => eng.phase(f, TODAY) === "soon").length;
  $("count").textContent = t("n")(all.length);
  $("tabs").innerHTML = [["all", all.length], ["now", all.length - soon], ["later", soon]].map(([k, n]) => `<button data-k="${k}" aria-pressed="${tab === k}">${t(k)} ${n}</button>`).join("");
  $("rows").innerHTML = visible().map((f) => {
    const src = original(f);
    return `<tr><td>${esc(f.item)}</td><td><b class="${f.status}">${t("st")[f.status]}</b></td><td>${esc(why(f))}${src ? `<details><summary>${t("more")}: ${esc(cite(f))}</summary><p lang="en">${esc(src)}</p></details>` : `<br><span class="small">${esc(cite(f))}</span>`}</td><td><span class="small">${t("zone")[f.zone || f.market]}</span><br>${when(f).join("<br>")}</td></tr>`;
  }).join("");
  $("unk").innerHTML = res.unknown.length ? `<h3 style="margin-top:26px">${t("unk")}</h3><p>${t("unkp")}</p>` + res.unknown.map((u, i) => `<p>${esc(u.raw)}${u.suggestion ? ` → ${t("sug")} <b>${esc(u.suggestion)}</b> <button data-fix="${i}">${t("fix")}</button>` : ""}</p>`).join("") : "";
  drawBatch();
  const u = rules.updated, ko = lang === "ko", link = (h, x) => `<a href="${h}">${x}</a>`;
  $("srcs").innerHTML = [
    [ko ? "유럽연합" : "European Union", (ko ? `CosIng 부속서 II~VI 공식 내보내기. 목록 갱신일: II ${u.II}, III ${u.III}, IV ${u.IV}, V ${u.V}, VI ${u.VI}. ` : `Official CosIng exports of annexes II to VI. List dates: II ${u.II}, III ${u.III}, IV ${u.IV}, V ${u.V}, VI ${u.VI}. `) + link("https://ec.europa.eu/growth/tools-databases/cosing/", "CosIng")],
    [ko ? "미국" : "United States", (ko ? "FDA 금지·제한 성분, 자외선차단제 모노그래프, 캘리포니아와 워싱턴주 화장품법. " : "FDA prohibited list and sunscreen monograph, California and Washington cosmetics laws. ") + [["FED", "FDA"], ["UV", "M020"], ["CA", "California"], ["WA", "Washington"]].map(([k, x]) => link(rules.urls[k], x)).join(", ")],
    [ko ? "판정 원칙" : "How it decides", ko ? "AI가 추측하지 않고 규정 목록과 대조합니다. 이름을 못 읽거나 조건이 갈리면 통과로 처리하지 않고 ‘확인 필요’로 남깁니다." : "It matches against the lists and never guesses with AI. If a name cannot be read or conditions differ, it says “needs review”, never “pass”."],
  ].map(([h, p]) => `<section><h3>${h}</h3><p>${p}</p></section>`).join("") ;
}
function check() {
  store.set("src", $("src").value);
  res = eng.evaluate(InciEngine.parse($("src").value), { rinse: $("rinse").checked, dye: $("dye").checked, sunscreen: $("sunscreen").checked });
  tab = "all"; draw();
}
function runBatch() {
  let list = eng.parseCsv($("csv").value);
  $("bsay").textContent = list.length ? "" : t("empty");
  if (cfg.checkoutUrl && !paid && list.length > cfg.freeBatch) { list = list.slice(0, cfg.freeBatch); $("bsay").textContent = t("limited")(cfg.freeBatch); }
  batch = list.map((p) => {
    const r = eng.evaluate(InciEngine.parse(p.text), p.opt), dl = eng.deadlines(r.findings, TODAY)[0];
    return { p, r, eu: eng.verdict(r, "EU", TODAY), us: eng.verdict(r, "US", TODAY), dl };
  });
  const R = InciEngine.RANK, urgent = (b) => Math.max(R[b.eu.now], R[b.us.now]);
  batch.sort((a, b) => urgent(b) - urgent(a) || (a.dl?.date || "9").localeCompare(b.dl?.date || "9"));
  drawBatch();
}
function drawBatch() {
  const cell = (v) => `<b class="${v.now}">${t("st")[v.now]}</b>${v.later !== "ok" ? `<br><span class="small">${t("later")}: <b class="${v.later}" style="display:inline;font-size:inherit">${t("st")[v.later]}</b></span>` : ""}`;
  $("brows").innerHTML = batch.map((b, i) => `<tr><td><button data-open="${i}" style="border:0;padding:0;text-align:left;text-decoration:underline">${esc(b.p.product)}</button></td><td>${cell(b.eu)}</td><td>${cell(b.us)}</td><td>${b.dl ? b.dl.date : ""}</td></tr>`).join("");
}
const flat = (r, name) => r.findings.filter((f) => f.status !== "ok").map((f) => [name, f.item, t("zone")[f.zone || f.market], t("st")[f.status], why(f), when(f).join(" / "), cite(f)])
  .concat(r.unknown.map((u) => [name, u.raw, "", t("st").check, t("unk"), "", ""]));
const head = () => [t("b1"), t("c1"), lang === "ko" ? "시장" : "Market", t("c2"), t("c3"), t("c4"), lang === "ko" ? "근거" : "Source"];
// A leading = + - @ would run as a formula when the file is opened in a spreadsheet.
const safe = (c) => (/^[=+\-@]/.test(c) ? "'" + c : c);
async function copy(rows, out) {
  try { await navigator.clipboard.writeText(rows.map((r) => r.map((c) => safe(String(c)).replace(/\s+/g, " ")).join("\t")).join("\n")); $(out).textContent = t("copied"); }
  catch { $(out).textContent = t("nocopy"); }
}
const batchRows = () => [head(), ...batch.flatMap((b) => { const f = flat(b.r, b.p.product); return f.length ? f : [[b.p.product, "", "", t("st").ok, "", "", ""]]; })];

async function licence(key) {
  const r = await fetch("https://api.polar.sh/v1/customer-portal/license-keys/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, organization_id: cfg.polarOrgId }) });
  if (r.status === 404 || r.status === 422) return false;
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).status === "granted";
}
async function apply(key, quiet) {
  try { paid = await licence(key); if (paid) store.set("key", key); if (!quiet || paid) $("ksay").textContent = t(paid ? "good" : "bad"); }
  catch { if (!quiet) $("ksay").textContent = t("neterr"); }
}

$("lang").onclick = () => { lang = lang === "ko" ? "en" : "ko"; store.set("lang", lang); draw(); };
$("go").onclick = check;
$("clear").onclick = () => { $("src").value = ""; check(); $("src").focus(); };
for (const k of ["rinse", "dye", "sunscreen"]) $(k).onchange = check;
$("tabs").onclick = (e) => { const k = e.target.dataset.k; if (k) { tab = k; draw(); } };
$("unk").onclick = (e) => { const i = e.target.dataset.fix; if (i !== undefined) { const u = res.unknown[i]; $("src").value = $("src").value.replace(u.raw, u.suggestion); check(); } };
$("copy").onclick = () => copy([head(), ...flat(res, "")], "say");
$("bcopy").onclick = () => copy(batchRows(), "bsay");
$("print").onclick = () => print();
$("bdown").onclick = () => {
  const csv = "\ufeff" + batchRows().map((r) => r.map((c) => `"${safe(String(c)).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `inci-check-${TODAY}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
};
$("pick").onclick = () => $("file").click();
$("file").onchange = async (e) => { const f = e.target.files[0]; if (f) { $("csv").value = await f.text(); runBatch(); } };
$("run").onclick = runBatch;
$("brows").onclick = (e) => { const i = e.target.dataset.open; if (i !== undefined) { const { p } = batch[i]; $("src").value = p.text; for (const k in p.opt) $(k).checked = p.opt[k]; check(); $("src").scrollIntoView({ block: "center" }); } };
$("act").onclick = () => apply($("key").value.trim());
if (!cfg.allowDownload) { $("print").hidden = $("bdown").hidden = true; $("print").style.display = $("bdown").style.display = "none"; }
$("beta").hidden = !!cfg.checkoutUrl;
if (cfg.feedbackUrl) { $("fb").hidden = false; $("fblink").href = cfg.feedbackUrl; }
if (cfg.checkoutUrl) { $("pay").hidden = false; $("buy").href = cfg.checkoutUrl; $("price").textContent = cfg.priceText; if (store.get("key")) apply(store.get("key"), true); }
if (cfg.counter) { const c = document.createElement("script"); c.async = true; c.src = "https://gc.zgo.at/count.js"; c.dataset.goatcounter = `https://${cfg.counter}.goatcounter.com/count`; document.head.append(c); }
// A name after # comes from an ingredient page. The part after # is never sent to a server.
let asked = "";
try { asked = location.hash.startsWith("#i=") ? decodeURIComponent(location.hash.slice(3)) : ""; } catch {}
$("src").value = asked || store.get("src") || SAMPLE;
$("csv").value = SAMPLE_CSV;
draw();
fetch("rules.json").then((r) => { if (!r.ok) throw 0; return r.json(); }).then((j) => { rules = j; eng = InciEngine.create(j); check(); runBatch(); })
  .catch(() => { $("marks").textContent = lang === "ko" ? "규정 자료를 불러오지 못했습니다. 새로고침해 주세요." : "The rule file did not load. Please refresh."; });
}
