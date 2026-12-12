import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { advise, suggestLimit } from "./assistant.js";
import { type prepare, savePacket } from "./packet.js";

type Packet = ReturnType<typeof prepare>;
const money = (n: number) => "$" + (n / 100).toFixed(2);
const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const styles = `
*{box-sizing:border-box}
body{margin:0;background:#f4f5ef;color:#163632;font:16px/1.55 system-ui,sans-serif}
main,header,footer{width:min(980px,91vw);margin:auto}
header,footer,.line,.sum{display:flex;justify-content:space-between;align-items:center;gap:12px}
header{height:85px;border-bottom:1px solid #b9c6be}
.brand{font-size:20px;font-weight:750;letter-spacing:-.6px}
.brand:before{content:"";display:inline-block;width:14px;height:14px;border:4px solid #127463;
border-radius:50% 50% 50% 0;margin-right:10px;vertical-align:-3px;transform:rotate(-45deg)}
small,.tag{font:600 12px/1.5 ui-monospace,monospace;letter-spacing:1px;text-transform:uppercase}
.tag{color:#165f50;border:1px solid #9cb8ad;padding:5px 10px;border-radius:24px}
h1{font:500 clamp(38px,6vw,64px)/1.06 Georgia,serif;letter-spacing:-1.6px;margin:14px 0}
h2{font-size:22px;letter-spacing:-.5px;margin:0 0 16px}
p{margin:8px 0;color:#455e57}
.intro{padding:36px 0 28px}
.grid{display:grid;grid-template-columns:1.1fr 1fr;gap:22px;align-items:start}
section,aside{padding:26px;border:1px solid #d4ded5;border-radius:18px;background:#fff}
aside{background:#113f38;color:white}
aside p{color:#d9ede6}
.line,.sum{padding:14px 0;border-top:1px solid #dce4de}
.line strong{font-size:14px;text-align:right}
code{font-weight:bold;margin-right:7px}
.notice{background:#fff0d1;padding:16px;margin:12px 0;border-radius:10px;color:#6b4100;white-space:pre-line}
details{margin-top:18px}summary{font-weight:650;cursor:pointer}
input,button{font:inherit;width:100%;border-radius:8px;padding:11px 14px;border:none}
input{margin:8px 0;background:#f8fcfa;color:#12382e;font-size:22px;font-variant-numeric:tabular-nums}
button{background:#bdf5ce;color:#153f36;font-weight:700;cursor:pointer}
button:hover{background:#dcffe7}button:disabled{opacity:.5;cursor:default}
:focus-visible{outline:3px solid #e59932;outline-offset:3px}
.sum{margin:12px 0;border-color:#50746e;font-variant-numeric:tabular-nums}
footer{padding:24px 0;font-size:14px;color:#516b62}
@media(max-width:740px){.grid{grid-template-columns:1fr}header{height:70px}section,aside{padding:18px}
footer{display:block}.tag{font-size:10px}.intro{padding:26px 0 20px}}
`;

function editor(packet: Packet) {
  const { terms } = packet.data;
  if (!terms || packet.data.decision !== "price") return "";
  const suggestion = suggestLimit(packet.data, packet.proposal);
  const payload = JSON.stringify(suggestion).replaceAll("<", "\\u003c");
  return `<form>
  <label for="limit">Proposed limit per unit (USD)</label>
  <input id="limit" type="number" min="0.01" max="1000" step="0.01" required value="${(suggestion.limit / 100).toFixed(2)}">
  <div class="sum"><span>New total ceiling</span><strong id="total"></strong></div>
  <p role="status" id="impact"></p>
  <button type="submit">Download proposal.json ↓</button>
  <p>Return only the proposal to the buyer. They must review the difference and approve any new work.</p>
  </form>
  <script>
  const template = ${payload};
  const input = document.getElementById("limit");
  const submit = document.querySelector("button");
  function update() {
    const cents = Math.round(input.valueAsNumber * 100);
    const valid = input.validity.valid && Number.isSafeInteger(cents);
    const delta = cents - ${terms.limitCents};
    submit.disabled = !valid || delta === 0;
    document.getElementById("total").textContent = valid ? "$" + (cents * ${terms.units} / 100).toFixed(2) : "—";
    document.getElementById("impact").textContent = !valid ? "Enter $0.01 to $1,000.00." :
      delta === 0 ? "No change to return." :
      cents < template.limit ? "Still below the quote. Keep the draft paused." :
      "Covers the quote. Requires a new buyer decision.";
    return cents;
  }
  input.addEventListener("input", update);
  update();
  document.querySelector("form").addEventListener("submit", event => {
    event.preventDefault();
    const limit = update();
    if (submit.disabled) return;
    const anchor = document.createElement("a");
    anchor.download = "proposal.json";
    anchor.href = URL.createObjectURL(new Blob([JSON.stringify({ ...template, limit }, null, 2)], {type:"application/json"}));
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
  });
  </script>`;
}

export function offlinePage(packet: Packet): string {
  const data = packet.data;
  const response = advise(data, "What is the next recovery step?");
  const { terms, uncertain, confirmed, remedy, decision } = data;
  const title = {
    lookup: "Find the missing receipt", price: "Review the new price", operator: "Resolve the partial order",
    approve: "Review the proposed order", ready: "Check the buyer’s decision", complete: "The draft is confirmed",
  }[decision];
  function row(key: "H42" | "D42", name: string) {
    const status = key === "H42" && remedy === "outside" ? "Check R42" :
      key === "H42" && remedy === "released" ? "Released" :
      uncertain === key ? "Unknown" : confirmed.includes(key) ? "Confirmed" : "Not started";
    return `<div class="line"><span><code>${key}</code>${name}</span><strong>${status}</strong></div>`;
  }
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Intent Relay</title><style>${styles}</style></head><body>
<header><span class="brand">Intent Relay</span><span class="tag">Offline · Read only</span></header>
<main><div class="intro"><small>Fictional supplier order / v1</small><h1>${title}</h1>
<p>${terms ? escape(terms.supplier) + " · " + terms.units + " units of SKU-42 · USD" : "The buyer shared status only. Supplier and price are private."}</p></div>
<div class="grid"><section><h2>Commitment journal</h2>
${row("H42", "Inventory hold")}${row("D42", "Supplier draft")}
${remedy && remedy !== "outside" ? '<div class="line"><span><code>C42</code>Workshop cut</span><strong>Irreversible</strong></div>' : ""}
<p class="notice">${escape(response.text)}</p>
<details><summary>Why avoid another submission?</summary><p>${escape(advise(data, "retry again").text)}</p></details>
</section><aside><h2>${terms ? "Buyer limits" : "Next step"}</h2>
${terms ? `<div class="sum">Current unit limit<strong>${money(terms.limitCents)}</strong></div>
<div class="sum">Quoted unit price<strong>${money(terms.unitPriceCents)}</strong></div>
<div class="sum">Quoted total<strong>${money(terms.units * terms.unitPriceCents)}</strong></div>` : ""}
${editor(packet) || "<p>Return your observations to the buyer. Only their local workspace can check a receipt or authorize a change.</p>"}
</aside></div></main>
<footer><span>Snapshot only · Verify current evidence before acting.</span><span>No network access</span></footer>
</body></html>\n`;
}

export function saveReview(directory: string, packet: Packet): void {
  const html = offlinePage(packet);
  savePacket(directory, packet);
  writeFileSync(join(directory, "review.html"), html, { flag: "wx", mode: 0o600 });
}
