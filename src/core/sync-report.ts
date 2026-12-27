import { createHash } from "node:crypto";
import { escapeXmlAttr as esc } from "./xml.js";
import type { SyncReport, CutAudit } from "./verify-sync.js";
import type { MediaSyncReport } from "./sync-media.js";
import { offsetText, recommendation, signed, syncClock, type FixClock } from "./sync-fixes.js";

// Static evidence remains readable with scripts disabled. Only the fixed, hashed controller executes.
const controller = `
const rows = [...document.querySelectorAll("article")];
const tabs = [...document.querySelectorAll("nav button")];
const field = document.getElementById("search");
const matches = document.getElementById("matches");
let filter = "all";
function update() {
  let count = 0;
  for (const r of rows) {
    r.hidden = !((filter === "all" || r.dataset.status === filter ||
      (filter === "mic" && r.dataset.mic === "true")) &&
      r.textContent.toLowerCase().includes(field.value.trim().toLowerCase()));
    if (!r.hidden) count++;
  }
  document.getElementById("expand").textContent = rows.some(r => !r.hidden && !r.querySelector("details").open) ? "Expand all" : "Collapse all";
  matches.textContent = count ? count+" of "+rows.length+" cuts" : "No matching cuts";
  for (const t of tabs) t.setAttribute("aria-pressed", String(t.dataset.filter === filter));
}
for (const r of rows) r.querySelector("details").ontoggle = () => {
  document.getElementById("expand").textContent = rows.some(el => !el.hidden && !el.querySelector("details").open) ? "Expand all" : "Collapse all";
};
for (const t of tabs) t.onclick = () => { filter = t.dataset.filter; update(); };
field.oninput = update;
document.getElementById("expand").onclick = e => {
  const items = rows.filter(r => !r.hidden).map(r => r.querySelector("details"));
  const expand = items.some(d => !d.open);
  for (const d of items) d.open = expand;
  e.currentTarget.textContent = expand ? "Collapse all" : "Expand all";
};
document.getElementById("order").onchange = e => {
  const key = e.target.value;
  const ordered = [...rows].sort((a,b) => key === "time" ? +a.dataset.index - +b.dataset.index :
    +b.dataset.lag - +a.dataset.lag);
  const list = document.getElementById("cuts");
  for (const r of ordered) list.appendChild(r);
};
update();
`;
const css = `
*{box-sizing:border-box}body{margin:0;color:#152b36;background:#f4f6f7;font:15px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main,header>div{max-width:1136px;margin:auto;padding:0 36px}header{background:#102e3a;color:#f4ffff;padding:30px 0 34px}
.brand{display:flex;align-items:center;gap:10px;letter-spacing:2px;font-size:12px;font-weight:750;text-transform:uppercase}
.logo{display:inline-flex;gap:3px;align-items:center;height:24px}.logo i{width:4px;background:#5ce5c3;height:12px}.logo i:nth-child(2){height:24px}.logo i:nth-child(3){height:18px}
h1{font-size:clamp(30px,4vw,48px);letter-spacing:-.04em;line-height:1.1;margin:22px 0 12px}
p{margin:6px 0}header p{color:#c6d7df}header strong{color:#fff}
.stats,.controls,.top,nav{display:flex;align-items:center;flex-wrap:wrap;gap:12px}.top,.controls{justify-content:space-between}
.stats{gap:24px}.stats b{display:block;font-size:32px;line-height:1.1}header .fail{color:#ffac98}header .review{color:#ffdc90}header .pass{color:#73e5c6}
main{padding-bottom:50px}.controls{margin:26px 0 14px}nav{gap:5px}
button,input,select{font:inherit;font-size:14px;color:inherit;background:white;border:1px solid #c7d2d8;border-radius:7px;padding:9px 13px;min-height:42px;max-width:100%}
input{width:248px}button,summary,select{cursor:pointer}button[aria-pressed=true]{background:#143d4b;color:#fff;border-color:#143d4b}
button:hover,select:hover,details:hover summary{border-color:#126f6c;background-color:#e4f1ee;color:#103937}
:focus-visible{outline:3px solid #08897a;outline-offset:2px}
small,.muted,.heads{font-size:13px;color:#4c6470}small{display:block}code{font:13px/1.55 ui-monospace,monospace}
#cuts{background:#fff;border:1px solid #d6e0e3;border-radius:12px;overflow:hidden}
article+article{border-top:1px solid #e1e7eb}summary,.heads{display:grid;grid-template-columns:1.05fr 1fr 1.45fr 1.35fr .65fr;gap:16px;align-items:center;padding:15px 20px;overflow-wrap:anywhere}
summary::-webkit-details-marker{display:none}summary>*,.heads>*{min-width:0}.heads{padding-block:10px}.heads span:nth-child(3){text-align:center}
article{--accent:#187261}article[data-status=fail]{--accent:#ba3d27}article[data-status=review]{--accent:#8c5c07}
.state{text-transform:capitalize;font-weight:700;color:var(--accent);text-align:right}.state:after{content:" +";font-weight:400}details[open] .state:after{content:" −"}
.bar{height:18px;position:relative;background:repeating-linear-gradient(to right,#dce6ea 0,#dce6ea 1px,transparent 1px,transparent 10%);border-right:1px solid #dce6ea}
.bar:after{content:"";position:absolute;left:50%;height:100%;width:1px;background:#49616d}.bar i{position:absolute;top:3px;height:12px;min-width:3px;background:var(--accent);border-radius:2px}.na{background:#f1f4f5}
.offset{font-weight:650}.detail{font-size:14px;background:#f3f8f9;padding:12px 20px;overflow-wrap:anywhere}
.finding{margin:10px 0;padding:4px 12px;border-left:3px solid var(--accent)}
.notice{background:#fff6e5;border-left:4px solid #a06400;padding:10px 15px;overflow-wrap:anywhere;margin:20px 0}
footer{margin-top:22px;overflow-wrap:anywhere}footer summary{display:list-item;padding:8px 0}
@media(max-width:820px){main,header>div{padding-inline:18px}summary{grid-template-columns:1fr 1fr auto;padding:14px;gap:12px}.heads{display:none}.state{grid-area:1/3}.bar{grid-column:1/2}.offset{grid-column:2/4}.controls{gap:8px}input{width:100%}.detail{padding:10px 14px}.stats{margin-top:8px}.stats b{font-size:24px}}
@media(max-width:440px){button,input,select{font-size:13px;padding:7px 9px}summary{font-size:14px;gap:8px}.stats{gap:20px}code,small{font-size:12px}}
@media print{body,header{background:white;color:#142531}.controls,nav,button{display:none}article{break-inside:avoid}header p,header strong,.stats b{color:#142531}}
`;

export function renderSyncHtml(report: SyncReport & Partial<MediaSyncReport>, options: FixClock = {}) {
  const { fps, tc } = syncClock(report, options);
  const rate = report.sampleRate;
  const wrong = (c: CutAudit) => c.findings.some(f => f.code === "wrong-track");
  function residual(c: CutAudit) {
    if (c.audioOffsetSamples != null) return c.audioOffsetSamples;
    // Display the largest measured partial delay, never turn an uncertain match into zero.
    let largest: number | undefined;
    for (const f of c.findings) if (f.code === "offset" && f.offsetSamples !== undefined &&
      Math.abs(f.offsetSamples) > Math.abs(largest ?? 0)) largest = f.offsetSamples;
    return largest;
  }
  const stat = (status: string, label: string) =>
    `<span class="${status}"><b>${report.cuts.filter(c => c.status === status).length}</b>${label}</span>`;
  const badge = { pass: "In sync", fail: "Fix required", review: "Review needed" }[report.status];
  const rows = report.cuts.map((cut, i) => {
    const n = residual(cut);
    const percent = n === undefined ? 0 : Math.max(-50, Math.min(50, n * 50 / report.searchSamples));
    const [a, b] = cut.programSamples;
    const details = cut.findings.map(f => `<div class="finding">
      <b>${esc(f.code)} · ${tc(f.startSample)}</b> <code>[${f.startSample}, ${f.endSample})</code>
      ${f.offsetSamples == null ? "" : " · " + offsetText(f.offsetSamples, rate)}
      <p>${esc(recommendation(f, cut))}</p>
      ${f.peak == null ? "" : `<small>Correlation ${f.peak} · Margin ${f.margin}</small>`}</div>`).join("");
    const sub = wrong(cut) ? "Wrong mic" : cut.picture?.status === "fail" ? "Picture mismatch" :
      cut.status === "review" ? "Check evidence" : n != null && cut.audioOffsetSamples == null ? "Peak delay" : "";
    return `<article data-index="${i}" data-status="${cut.status}" data-mic="${wrong(cut)}" data-lag="${Math.abs(n ?? 0)}">
      <details${cut.status === "fail" && i < 10 ? " open" : ""}><summary>
        <span><b>${esc(cut.id)}</b><small>Mic ${esc(cut.track)}</small></span>
        <span><code>${tc(a)}</code><small>to ${tc(b)}</small></span>
        <span class="bar${n === undefined ? " na" : ""}" aria-hidden="true">${n === undefined ? "" :
          `<i style="left:${50 + Math.min(0, percent)}%;width:${Math.abs(percent)}%"></i>`}</span>
        <span class="offset">${n == null ? "—" : offsetText(n, rate).split(" · ")[0]}
          <small>${[n == null ? "" : signed(n) + " samples", sub].filter(Boolean).join(" · ")}</small></span>
        <span class="state">${cut.status}</span>
      </summary><div class="detail">
        <p>Program <code>[${a}, ${b})</code> · Source <code>[${cut.sourceSamples.join(", ")})</code> · Lead ${signed(cut.audioLeadSamples)} samples · Tolerance ±${cut.toleranceSamples ?? report.toleranceSamples} samples${cut.lockedByEditor ? " · Editor locked" : ""}</p>
        <p>${cut.passWindows} of ${cut.windows} windows passed · ${cut.reviewWindows} to review · ${cut.failedWindows} failed</p>
        ${cut.picture ? `<p>Camera ${esc(cut.picture.track)} · ${cut.picture.frames} frames · Audio minus picture ${cut.audioMinusPictureSamples == null ? "unknown" : offsetText(cut.audioMinusPictureSamples, rate)}</p>` : ""}
        ${details || "<p>No repair suggested.</p>"}
      </div></details></article>`;
  }).join("");
  const digest = createHash("sha256").update(controller).digest("base64");
  const range = +(report.searchSamples * 1000 / rate).toFixed(3);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${digest}'; base-uri 'none'; form-action 'none'">
<title>Sync report · ${badge} · CutBridge</title><style>${css}</style></head><body>
<header><div><div class="brand"><span class="logo"><i></i><i></i><i></i><i></i></span>CutBridge / Sync report</div>
<div class="top"><div><h1>${badge}</h1>
<p><strong>${rate.toLocaleString("en-US")} Hz</strong> · ${fps.num}${fps.den === 1 ? "" : "/" + fps.den} fps ${fps.dropFrame ? "DF" : "NDF"}${!report.videoFps && !options.fps ? " (default)" : ""} · ±${+(report.toleranceSamples * 1000 / rate).toFixed(3)} ms tolerance</p></div>
<div class="stats">${stat("pass", "Passed")}${stat("review", "Review")}${stat("fail", "Failed")}</div></div></div></header>
<main>${report.unavailable?.length ? `<div class="notice">Unavailable references · ${esc(report.unavailable.join(", "))}</div>` : ""}
${report.uncovered.map(([a,b]) => `<div class="notice">Review coverage · ${tc(a)} to ${tc(b)} · samples [${a}, ${b})</div>`).join("")}
<div class="controls"><nav aria-label="Filter cuts">${[["all","All"],["fail","Failed"],["review","Review"],["mic","Wrong mic"],["pass","Passed"]].map(([key,label]) =>
  `<button data-filter="${key}" aria-pressed="${key === "all"}">${label}</button>`).join("")}</nav>
<input type="search" id="search" placeholder="Find a cut, mic or timecode" aria-label="Search evidence"></div>
<div class="top"><span id="matches" aria-live="polite" class="muted">${report.cuts.length} cuts</span><div>
<select id="order" aria-label="Sort cuts"><option value="time">Timeline order</option><option value="lag">Largest offset</option></select> <button id="expand">Expand all</button></div></div>
<div class="heads"><span>Cut / source</span><span>Program TC</span><span>−${range}　 0　 +${range} ms</span><span>Audio offset</span><span style="text-align:right">Verdict</span></div>
<div id="cuts">${rows}</div>
<footer><p class="muted">Positive offsets mean late audio after intentional lead. Dashes indicate no reliable value. Check editor locks before changing a cut.</p>
${report.audioSha256 ? `<details><summary>Decoded audio · SHA-256</summary><code>Program · ${esc(report.audioSha256)}</code>
${Object.entries(report.referenceSha256 ?? {}).map(([k,v]) => `<br><code>${esc(k)} · ${esc(v)}</code>`).join("")}</details>` : ""}</footer>
</main><script>${controller}</script></body></html>`.replace(/^ +$/gm, "");
}
