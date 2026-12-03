// Read-only regression guard for the Technician Tickets New Installation page.
// No Supabase credentials or production data are used.
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

const html = readFileSync(new URL("../app-tickets.html", import.meta.url), "utf8");
const inlineScripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((match) => match[1].trim())
  .filter(Boolean);

if (!inlineScripts.length) throw new Error("No inline Technician Tickets JavaScript found.");
for (const [index, code] of inlineScripts.entries()) {
  try {
    new Script(code, { filename: `app-tickets-inline-${index}.js` });
  } catch (error) {
    throw new Error(`Technician Tickets inline JS syntax failure: ${error.message}`);
  }
}

const required = [
  "async function loadFinancialPreview()",
  "async function completeInstall()",
  "get_new_install_financial_preview",
  "complete_new_install_wizard",
  "proratedPaymentStatus",
  "savePaymentChoice",
  "sel.disabled=true",
  "Payment status cannot be confirmed until the prorated calculation loads.",
  "money(f.cashout_amount??800)"
];
for (const marker of required) {
  if (!html.includes(marker)) throw new Error(`Missing required wizard behavior: ${marker}`);
}
if (html.includes("Number(f.cashout_amount||800)") || html.includes("money(f.cashout_amount||800)")) {
  throw new Error("A zero installation cashout must not be replaced with ₱800.");
}
console.log("Technician New Installation wizard syntax and core integration guards PASS.");

 // Exercise actual ticket recognition instead of checking for markers alone.
const recognitionStart = html.indexOf("function ticketText(");
const recognitionEnd = html.indexOf("function mapUrl(", recognitionStart);
if (recognitionStart < 0 || recognitionEnd < 0) throw new Error("Missing ticket recognition helpers.");
const recognition = new Script(
  "const norm=v=>String(v||'').trim().toLowerCase();\n" +
  html.slice(recognitionStart, recognitionEnd) +
  "\n;({isInstallation,allowsClientUpdate});"
).runInNewContext();
const scenarios = [
  ["legacy", {category:"Internet / ISP",ticket_type:"New Installation",service_type:"Installation"}, true],
  ["standard classified", {category:"Standard Client Installation – Up to 200 Meters",ticket_type:"New Client Installation",service_type:"LEVEL 4 – INSTALLATION / NETWORK WORKS",issue_purpose:"Install at customer address"}, true],
  ["extended classified", {category:"Extended Client Installation – Above 200 Meters",ticket_type:"New Client Installation",service_type:"Installation",issue_purpose:"Customer requested long cable route"}, true],
  ["internal router setup", {category:"Others",ticket_type:"General Assignment",service_type:"Internal Assignment",issue_purpose:"new installation of router in office"}, false],
  ["repair", {category:"Internet / ISP",ticket_type:"No Internet",service_type:"Troubleshooting"}, false],
  ["NAP equipment", {category:"NAP / LCP Activation",ticket_type:"NAP / LCP Activation",address:"NAP BOX01",service_type:"Installation"}, false],
];
for (const [name, ticket, expected] of scenarios) {
  if (recognition.isInstallation(ticket) !== expected) throw new Error("Installation recognition failed: " + name);
  if (expected && !recognition.allowsClientUpdate(ticket)) throw new Error("Installation client panel unavailable: " + name);
}
console.log("New Installation ticket recognition: all six scenarios PASS.");
