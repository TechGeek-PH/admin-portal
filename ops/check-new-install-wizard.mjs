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
  "\n;({isInstallation,isRelocation,isRepair,allowsClientUpdate});"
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

 // Taxonomy snapshot: all current concern choices, tested with and without linked accounts.
const closureTaxonomy = {
 "CCTV1_T01": [
  "CCTV",
  "CCTV_L1",
  "LEVEL 1 – BASIC CCTV TROUBLESHOOTING",
  "Camera Diagnosis",
  [
   [
    "CCTV1_T01_C01",
    "Camera Offline"
   ],
   [
    "CCTV1_T01_C02",
    "No Video Display"
   ],
   [
    "CCTV1_T01_C03",
    "Blurry Camera Image"
   ],
   [
    "CCTV1_T01_C04",
    "Night Vision / IR Issue"
   ],
   [
    "CCTV1_T01_C05",
    "Camera Frequently Disconnecting"
   ],
   [
    "CCTV1_T01_C06",
    "Camera Power Diagnosis"
   ],
   [
    "OTHER_CCTV1_T01",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV1_T02": [
  "CCTV",
  "CCTV_L1",
  "LEVEL 1 – BASIC CCTV TROUBLESHOOTING",
  "CCTV Configuration",
  [
   [
    "CCTV1_T02_C01",
    "Remote Viewing Not Working"
   ],
   [
    "CCTV1_T02_C02",
    "CCTV Mobile App Issue"
   ],
   [
    "CCTV1_T02_C03",
    "NVR / DVR Configuration"
   ],
   [
    "CCTV1_T02_C04",
    "Incorrect Date / Time"
   ],
   [
    "CCTV1_T02_C05",
    "Recording Configuration"
   ],
   [
    "CCTV1_T02_C06",
    "Camera IP Address Conflict"
   ],
   [
    "CCTV1_T02_C07",
    "Camera Password / Authentication Issue"
   ],
   [
    "OTHER_CCTV1_T02",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV1_T03": [
  "CCTV",
  "CCTV_L1",
  "LEVEL 1 – BASIC CCTV TROUBLESHOOTING",
  "CCTV Network Troubleshooting",
  [
   [
    "CCTV1_T03_C01",
    "Camera Network Connectivity Issue"
   ],
   [
    "CCTV1_T03_C02",
    "PoE Port Diagnosis"
   ],
   [
    "CCTV1_T03_C03",
    "LAN Connection Issue"
   ],
   [
    "CCTV1_T03_C04",
    "Fiber Signal Diagnosis"
   ],
   [
    "CCTV1_T03_C05",
    "Camera Stream / Bandwidth Issue"
   ],
   [
    "OTHER_CCTV1_T03",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV2_T01": [
  "CCTV",
  "CCTV_L2",
  "LEVEL 2 – MINOR CCTV PHYSICAL REPAIR",
  "Camera Hardware Repair",
  [
   [
    "CCTV2_T01_C01",
    "Defective Camera Replacement"
   ],
   [
    "CCTV2_T01_C02",
    "Camera Power Adapter Replacement"
   ],
   [
    "CCTV2_T01_C03",
    "Camera Mounting Repair"
   ],
   [
    "CCTV2_T01_C04",
    "Camera Repositioning"
   ],
   [
    "CCTV2_T01_C05",
    "Lens / Housing Repair"
   ],
   [
    "OTHER_CCTV2_T01",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV2_T02": [
  "CCTV",
  "CCTV_L2",
  "LEVEL 2 – MINOR CCTV PHYSICAL REPAIR",
  "CCTV Cable / Connector Repair",
  [
   [
    "CCTV2_T02_C01",
    "Damaged LAN Cable"
   ],
   [
    "CCTV2_T02_C02",
    "RJ45 Connector Replacement"
   ],
   [
    "CCTV2_T02_C03",
    "PoE Connection Repair"
   ],
   [
    "CCTV2_T02_C04",
    "Single-Camera Cable Replacement"
   ],
   [
    "CCTV2_T02_C05",
    "Fiber Connector Replacement"
   ],
   [
    "CCTV2_T02_C06",
    "Single-Camera Fiber Fusion"
   ],
   [
    "OTHER_CCTV2_T02",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV2_T03": [
  "CCTV",
  "CCTV_L2",
  "LEVEL 2 – MINOR CCTV PHYSICAL REPAIR",
  "CCTV Accessory Repair",
  [
   [
    "CCTV2_T03_C01",
    "Camera Junction Box Repair"
   ],
   [
    "CCTV2_T03_C02",
    "Power Supply Repair"
   ],
   [
    "CCTV2_T03_C03",
    "Media Converter Replacement"
   ],
   [
    "CCTV2_T03_C04",
    "Damaged Camera Bracket"
   ],
   [
    "CCTV2_T03_C05",
    "Minor Conduit Repair"
   ],
   [
    "OTHER_CCTV2_T03",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV3_T01": [
  "CCTV",
  "CCTV_L3",
  "LEVEL 3 – MAJOR CCTV SYSTEM REPAIR",
  "NVR / DVR / Storage Repair",
  [
   [
    "CCTV3_T01_C01",
    "NVR / DVR Hardware Failure"
   ],
   [
    "CCTV3_T01_C02",
    "Multiple Cameras Not Recording"
   ],
   [
    "CCTV3_T01_C03",
    "HDD / Storage Failure"
   ],
   [
    "CCTV3_T01_C04",
    "Recording System Failure"
   ],
   [
    "CCTV3_T01_C05",
    "Major Video Management System Fault"
   ],
   [
    "OTHER_CCTV3_T01",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV3_T02": [
  "CCTV",
  "CCTV_L3",
  "LEVEL 3 – MAJOR CCTV SYSTEM REPAIR",
  "CCTV Network Repair",
  [
   [
    "CCTV3_T02_C01",
    "Multiple Cameras Offline"
   ],
   [
    "CCTV3_T02_C02",
    "Core PoE Switch Failure"
   ],
   [
    "CCTV3_T02_C03",
    "CCTV Network Backbone Failure"
   ],
   [
    "CCTV3_T02_C04",
    "Fiber Backbone Cut"
   ],
   [
    "CCTV3_T02_C05",
    "Multiple-Camera Fiber Repair"
   ],
   [
    "CCTV3_T02_C06",
    "Network Distribution Fault"
   ],
   [
    "OTHER_CCTV3_T02",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV3_T03": [
  "CCTV",
  "CCTV_L3",
  "LEVEL 3 – MAJOR CCTV SYSTEM REPAIR",
  "Major CCTV Restoration",
  [
   [
    "CCTV3_T03_C01",
    "Multi-Camera System Restoration"
   ],
   [
    "CCTV3_T03_C02",
    "Major Cable Replacement"
   ],
   [
    "CCTV3_T03_C03",
    "Network / Recorder Replacement"
   ],
   [
    "CCTV3_T03_C04",
    "CCTV Fiber Distribution Restoration"
   ],
   [
    "OTHER_CCTV3_T03",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV4_T01": [
  "CCTV",
  "CCTV_L4",
  "LEVEL 4 – CCTV INSTALLATION / PROJECT WORKS",
  "Camera Installation",
  [
   [
    "CCTV4_T01_C01",
    "Indoor IP Camera Installation"
   ],
   [
    "CCTV4_T01_C02",
    "Outdoor IP Camera Installation"
   ],
   [
    "CCTV4_T01_C03",
    "Analog Camera Installation"
   ],
   [
    "CCTV4_T01_C04",
    "Camera Replacement / Relocation"
   ],
   [
    "CCTV4_T01_C05",
    "Camera Mounting and Alignment"
   ],
   [
    "OTHER_CCTV4_T01",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV4_T02": [
  "CCTV",
  "CCTV_L4",
  "LEVEL 4 – CCTV INSTALLATION / PROJECT WORKS",
  "CCTV Cable Installation",
  [
   [
    "CCTV4_T02_C01",
    "CAT6 Cable Laying"
   ],
   [
    "CCTV4_T02_C02",
    "Fiber Optic Cable Laying"
   ],
   [
    "CCTV4_T02_C03",
    "Cable Conduit Installation"
   ],
   [
    "CCTV4_T02_C04",
    "Aerial Fiber Cable Installation"
   ],
   [
    "CCTV4_T02_C05",
    "Fiber Termination / Fusion"
   ],
   [
    "CCTV4_T02_C06",
    "RJ45 Termination"
   ],
   [
    "OTHER_CCTV4_T02",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV4_T03": [
  "CCTV",
  "CCTV_L4",
  "LEVEL 4 – CCTV INSTALLATION / PROJECT WORKS",
  "CCTV Equipment Installation",
  [
   [
    "CCTV4_T03_C01",
    "NVR / DVR Installation"
   ],
   [
    "CCTV4_T03_C02",
    "PoE Switch Installation"
   ],
   [
    "CCTV4_T03_C03",
    "Storage / HDD Installation"
   ],
   [
    "CCTV4_T03_C04",
    "Power Supply Installation"
   ],
   [
    "CCTV4_T03_C05",
    "Media Converter Installation"
   ],
   [
    "OTHER_CCTV4_T03",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV4_T04": [
  "CCTV",
  "CCTV_L4",
  "LEVEL 4 – CCTV INSTALLATION / PROJECT WORKS",
  "CCTV Configuration / Commissioning",
  [
   [
    "CCTV4_T04_C01",
    "Camera IP Configuration"
   ],
   [
    "CCTV4_T04_C02",
    "NVR / DVR Integration"
   ],
   [
    "CCTV4_T04_C03",
    "Remote Viewing Configuration"
   ],
   [
    "CCTV4_T04_C04",
    "Recording Configuration"
   ],
   [
    "CCTV4_T04_C05",
    "Camera Testing / Acceptance"
   ],
   [
    "CCTV4_T04_C06",
    "Client Turnover / Orientation"
   ],
   [
    "OTHER_CCTV4_T04",
    "Others (Specify)"
   ]
  ]
 ],
 "CCTV4_T05": [
  "CCTV",
  "CCTV_L4",
  "LEVEL 4 – CCTV INSTALLATION / PROJECT WORKS",
  "CCTV Preventive Maintenance",
  [
   [
    "CCTV4_T05_C01",
    "Scheduled Camera Inspection"
   ],
   [
    "CCTV4_T05_C02",
    "Camera Cleaning"
   ],
   [
    "CCTV4_T05_C03",
    "Storage Health Check"
   ],
   [
    "CCTV4_T05_C04",
    "Network Cable Inspection"
   ],
   [
    "CCTV4_T05_C05",
    "Scheduled System Testing"
   ],
   [
    "OTHER_CCTV4_T05",
    "Others (Specify)"
   ]
  ]
 ],
 "L4_T01": [
  "FTTH",
  "LEVEL4",
  "LEVEL 4 – INSTALLATION / NETWORK WORKS",
  "New Client Installation",
  [
   [
    "L4_T01_C01",
    "Standard Client Installation – Up to 200 Meters"
   ],
   [
    "L4_T01_C02",
    "Extended Client Installation – Above 200 Meters"
   ],
   [
    "L4_T01_C03",
    "New Drop Fiber Installation"
   ],
   [
    "L4_T01_C04",
    "New ONU / Router Installation"
   ],
   [
    "L4_T01_C05",
    "Installation with Additional Fiber Routing"
   ],
   [
    "L4_T01_C06",
    "Installation Testing / Activation"
   ],
   [
    "OTHER_L4_T01",
    "Others (Specify)"
   ]
  ]
 ],
 "L4_T02": [
  "FTTH",
  "LEVEL4",
  "LEVEL 4 – INSTALLATION / NETWORK WORKS",
  "Client Relocation / Service Modification",
  [
   [
    "L4_T02_C01",
    "Router Relocation – Same Premises"
   ],
   [
    "L4_T02_C02",
    "Drop Fiber Relocation"
   ],
   [
    "L4_T02_C03",
    "Client Service Transfer – New Address"
   ],
   [
    "L4_T02_C04",
    "NAP Port Transfer"
   ],
   [
    "L4_T02_C05",
    "Fiber Cable Extension – Client Request"
   ],
   [
    "L4_T02_C06",
    "Service Reinstallation"
   ],
   [
    "OTHER_L4_T02",
    "Others (Specify)"
   ]
  ]
 ],
 "L4_T03": [
  "FTTH",
  "LEVEL4",
  "LEVEL 4 – INSTALLATION / NETWORK WORKS",
  "NAP / LCP Activation",
  [
   [
    "L4_T03_C01",
    "Child NAP Activation – 1:16"
   ],
   [
    "L4_T03_C02",
    "Mother LCP Activation – 1:8"
   ],
   [
    "L4_T03_C03",
    "New NAP Box Installation"
   ],
   [
    "L4_T03_C04",
    "NAP Splitter Installation"
   ],
   [
    "L4_T03_C05",
    "NAP Fiber Termination / Splicing"
   ],
   [
    "L4_T03_C06",
    "NAP Optical Testing / Commissioning"
   ],
   [
    "L4_T03_C07",
    "NAP Splitter Ratio Upgrade / Planned Replacement"
   ],
   [
    "OTHER_L4_T03",
    "Others (Specify)"
   ]
  ]
 ],
 "L4_T04": [
  "FTTH",
  "LEVEL4",
  "LEVEL 4 – INSTALLATION / NETWORK WORKS",
  "Mainline / Network Expansion",
  [
   [
    "L4_T04_C01",
    "New Mainline Fiber Cable Laying"
   ],
   [
    "L4_T04_C02",
    "Distribution Fiber Cable Laying"
   ],
   [
    "L4_T04_C03",
    "Pole Attachment / Fiber Cable Installation"
   ],
   [
    "L4_T04_C04",
    "New Fiber Closure Installation"
   ],
   [
    "L4_T04_C05",
    "Feeder Fiber Extension"
   ],
   [
    "L4_T04_C06",
    "Additional NAP Deployment"
   ],
   [
    "OTHER_L4_T04",
    "Others (Specify)"
   ]
  ]
 ],
 "L4_T05": [
  "FTTH",
  "LEVEL4",
  "LEVEL 4 – INSTALLATION / NETWORK WORKS",
  "Client Pullout / Recovery",
  [
   [
    "L4_T05_C01",
    "Router / ONU Pullout"
   ],
   [
    "L4_T05_C02",
    "Drop Cable Recovery"
   ],
   [
    "L4_T05_C03",
    "Complete Equipment Recovery"
   ],
   [
    "L4_T05_C04",
    "Service Decommissioning"
   ],
   [
    "OTHER_L4_T05",
    "Others (Specify)"
   ]
  ]
 ],
 "L4_T06": [
  "FTTH",
  "LEVEL4",
  "LEVEL 4 – INSTALLATION / NETWORK WORKS",
  "Preventive Maintenance",
  [
   [
    "L4_T06_C01",
    "Scheduled NAP Box Inspection"
   ],
   [
    "L4_T06_C02",
    "Mainline Cable Inspection"
   ],
   [
    "L4_T06_C03",
    "Fiber Signal Testing / Audit"
   ],
   [
    "L4_T06_C04",
    "Network Equipment Inspection"
   ],
   [
    "L4_T06_C05",
    "Scheduled Cable Re-routing"
   ],
   [
    "L4_T06_C06",
    "NAP Cleaning / Port Labeling"
   ],
   [
    "L4_T06_C07",
    "NAP Port-to-Client Account Mapping / Verification"
   ],
   [
    "L4_T06_C08",
    "NAP Port Status / Capacity Audit"
   ],
   [
    "OTHER_L4_T06",
    "Others (Specify)"
   ]
  ]
 ],
 "L1_T01": [
  "FTTH",
  "REPAIR_L1",
  "LEVEL 1 – BASIC TROUBLESHOOTING",
  "Internet / Connectivity Issue",
  [
   [
    "L1_T01_C01",
    "No Internet – PON Online"
   ],
   [
    "L1_T01_C02",
    "Slow Internet Connection"
   ],
   [
    "L1_T01_C03",
    "Intermittent Internet Connection"
   ],
   [
    "L1_T01_C04",
    "High Ping / Latency"
   ],
   [
    "L1_T01_C05",
    "Packet Loss"
   ],
   [
    "L1_T01_C06",
    "Unstable Internet Speed"
   ],
   [
    "L1_T01_C07",
    "Certain Websites / Applications Not Working"
   ],
   [
    "OTHER_L1_T01",
    "Others (Specify)"
   ]
  ]
 ],
 "L1_T02": [
  "FTTH",
  "REPAIR_L1",
  "LEVEL 1 – BASIC TROUBLESHOOTING",
  "WiFi / Wireless Issue",
  [
   [
    "L1_T02_C01",
    "Weak WiFi Signal"
   ],
   [
    "L1_T02_C02",
    "WiFi / SSID Missing"
   ],
   [
    "L1_T02_C03",
    "Incorrect WiFi Password"
   ],
   [
    "L1_T02_C04",
    "Device Cannot Connect"
   ],
   [
    "L1_T02_C05",
    "WiFi Frequently Disconnecting"
   ],
   [
    "L1_T02_C06",
    "2.4 GHz / 5 GHz Issue"
   ],
   [
    "L1_T02_C07",
    "WiFi Configuration / Password Change"
   ],
   [
    "OTHER_L1_T02",
    "Others (Specify)"
   ]
  ]
 ],
 "L1_T03": [
  "FTTH",
  "REPAIR_L1",
  "LEVEL 1 – BASIC TROUBLESHOOTING",
  "ONU / Router Troubleshooting",
  [
   [
    "L1_T03_C01",
    "Router No Power – For Diagnosis"
   ],
   [
    "L1_T03_C02",
    "Router Frequently Restarting"
   ],
   [
    "L1_T03_C03",
    "Router Overheating"
   ],
   [
    "L1_T03_C04",
    "ONU Not Responding"
   ],
   [
    "L1_T03_C05",
    "Router Configuration Issue"
   ],
   [
    "L1_T03_C06",
    "LAN Port Not Working – For Diagnosis"
   ],
   [
    "OTHER_L1_T03",
    "Others (Specify)"
   ]
  ]
 ],
 "L1_T04": [
  "FTTH",
  "REPAIR_L1",
  "LEVEL 1 – BASIC TROUBLESHOOTING",
  "Fiber Signal Diagnosis",
  [
   [
    "L1_T04_C01",
    "RED LOS – Cause Unknown"
   ],
   [
    "L1_T04_C02",
    "PON Light Blinking / Not Registered"
   ],
   [
    "L1_T04_C03",
    "Low Optical Signal / Low RX Power"
   ],
   [
    "L1_T04_C04",
    "Intermittent LOS"
   ],
   [
    "L1_T04_C05",
    "High Optical Loss – For Investigation"
   ],
   [
    "L1_T04_C06",
    "Suspected Fiber Cable Damage"
   ],
   [
    "L1_T04_C07",
    "NAP Output Port Optical Signal Check / Diagnosis"
   ],
   [
    "L1_T04_C08",
    "NAP Port Identification / Fault Isolation"
   ],
   [
    "OTHER_L1_T04",
    "Others (Specify)"
   ]
  ]
 ],
 "L1_T05": [
  "FTTH",
  "REPAIR_L1",
  "LEVEL 1 – BASIC TROUBLESHOOTING",
  "PPPoE / Network Configuration",
  [
   [
    "L1_T05_C01",
    "PPPoE Authentication Failed"
   ],
   [
    "L1_T05_C02",
    "PPPoE Session Disconnected"
   ],
   [
    "L1_T05_C03",
    "Incorrect PPPoE Credentials"
   ],
   [
    "L1_T05_C04",
    "Wrong Speed Profile"
   ],
   [
    "L1_T05_C05",
    "ONU Registration / SN Mismatch"
   ],
   [
    "L1_T05_C06",
    "VLAN Configuration Issue"
   ],
   [
    "L1_T05_C07",
    "DNS / IP Configuration Issue"
   ],
   [
    "OTHER_L1_T05",
    "Others (Specify)"
   ]
  ]
 ],
 "L1_T06": [
  "FTTH",
  "REPAIR_L1",
  "LEVEL 1 – BASIC TROUBLESHOOTING",
  "NAP Box Port / Splitter Diagnosis",
  [
   [
    "L1_T06_C01",
    "Identify Faulty NAP Output Port"
   ],
   [
    "L1_T06_C02",
    "NAP Output Optical Signal Measurement"
   ],
   [
    "L1_T06_C03",
    "NAP Splitter Ratio / Label Verification Only"
   ],
   [
    "L1_T06_C04",
    "NAP Port Tracing / Fiber Continuity Diagnosis"
   ],
   [
    "OTHER_L1_T06",
    "Others (Specify)"
   ]
  ]
 ],
 "L2_T01": [
  "FTTH",
  "REPAIR_L2",
  "LEVEL 2 – MINOR PHYSICAL REPAIR",
  "Minor Fiber / Connector Repair",
  [
   [
    "L2_T01_C01",
    "RED LOS – Confirmed Broken Drop Fiber"
   ],
   [
    "L2_T01_C02",
    "Broken Fiber Near ONU"
   ],
   [
    "L2_T01_C03",
    "Broken Fiber at NAP Connection"
   ],
   [
    "L2_T01_C04",
    "Damaged SC Fast Connector"
   ],
   [
    "L2_T01_C05",
    "Loose Fiber Connector"
   ],
   [
    "L2_T01_C06",
    "Dirty Fiber Connector / Cleaning"
   ],
   [
    "L2_T01_C07",
    "Fiber Patch Cord Replacement"
   ],
   [
    "L2_T01_C08",
    "Single-Core Fusion Splicing"
   ],
   [
    "L2_T01_C09",
    "Single NAP Port Adapter / Coupler Replacement"
   ],
   [
    "L2_T01_C10",
    "NAP Output Connector Cleaning / Reseating"
   ],
   [
    "L2_T01_C11",
    "Single NAP Port Pigtail Re-splicing / Re-termination"
   ],
   [
    "OTHER_L2_T01",
    "Others (Specify)"
   ]
  ]
 ],
 "L2_T02": [
  "FTTH",
  "REPAIR_L2",
  "LEVEL 2 – MINOR PHYSICAL REPAIR",
  "Drop Fiber Cable Repair",
  [
   [
    "L2_T02_C01",
    "Cut Drop Fiber Cable"
   ],
   [
    "L2_T02_C02",
    "Damaged Aerial Drop Cable"
   ],
   [
    "L2_T02_C03",
    "Bent / Crushed Fiber Cable"
   ],
   [
    "L2_T02_C04",
    "Damaged Indoor Drop Fiber"
   ],
   [
    "L2_T02_C05",
    "Partial Drop Cable Replacement"
   ],
   [
    "L2_T02_C06",
    "Drop Cable Re-routing Due to Damage"
   ],
   [
    "OTHER_L2_T02",
    "Others (Specify)"
   ]
  ]
 ],
 "L2_T03": [
  "FTTH",
  "REPAIR_L2",
  "LEVEL 2 – MINOR PHYSICAL REPAIR",
  "Router / ONU Hardware Repair",
  [
   [
    "L2_T03_C01",
    "Defective Router / ONU Replacement"
   ],
   [
    "L2_T03_C02",
    "Damaged Power Adapter Replacement"
   ],
   [
    "L2_T03_C03",
    "Defective Router LAN Port"
   ],
   [
    "L2_T03_C04",
    "Confirmed Router Power Failure"
   ],
   [
    "L2_T03_C05",
    "Defective WiFi Hardware / Router Replacement"
   ],
   [
    "OTHER_L2_T03",
    "Others (Specify)"
   ]
  ]
 ],
 "L2_T04": [
  "FTTH",
  "REPAIR_L2",
  "LEVEL 2 – MINOR PHYSICAL REPAIR",
  "Drop Cable Hardware Repair",
  [
   [
    "L2_T04_C01",
    "Detached Drop Cable"
   ],
   [
    "L2_T04_C02",
    "Broken Fiber Clamp / Hook"
   ],
   [
    "L2_T04_C03",
    "Loose Aerial Drop Cable"
   ],
   [
    "L2_T04_C04",
    "Damaged Cable Support"
   ],
   [
    "L2_T04_C05",
    "Drop Cable Reattachment / Securing"
   ],
   [
    "OTHER_L2_T04",
    "Others (Specify)"
   ]
  ]
 ],
 "L2_T05": [
  "FTTH",
  "REPAIR_L2",
  "LEVEL 2 – MINOR PHYSICAL REPAIR",
  "LAN Cable / RJ45 Repair",
  [
   [
    "L2_T05_C01",
    "Broken LAN Cable"
   ],
   [
    "L2_T05_C02",
    "RJ45 Connector Replacement"
   ],
   [
    "L2_T05_C03",
    "Defective LAN Termination"
   ],
   [
    "L2_T05_C04",
    "Damaged LAN Wall Outlet"
   ],
   [
    "L2_T05_C05",
    "Short LAN Cable Replacement"
   ],
   [
    "OTHER_L2_T05",
    "Others (Specify)"
   ]
  ]
 ],
 "L2_T06": [
  "FTTH",
  "REPAIR_L2",
  "LEVEL 2 – MINOR PHYSICAL REPAIR",
  "NAP Box Minor Port / Connector Repair",
  [
   [
    "L2_T06_C01",
    "Single NAP Port SC Adapter / Coupler Replacement"
   ],
   [
    "L2_T06_C02",
    "NAP Port Connector Cleaning / Reseating"
   ],
   [
    "L2_T06_C03",
    "Single NAP Port Pigtail Splice / Re-termination"
   ],
   [
    "L2_T06_C04",
    "Loose / Disconnected NAP Port Pigtail"
   ],
   [
    "L2_T06_C05",
    "Minor NAP Port Fiber Reconnection / Patch Correction"
   ],
   [
    "L2_T06_C06",
    "Multiple NAP Port Pigtail Re-splicing / Re-termination (Same Box)"
   ],
   [
    "OTHER_L2_T06",
    "Others (Specify)"
   ]
  ]
 ],
 "L3_T01": [
  "FTTH",
  "REPAIR_L3",
  "LEVEL 3 – MAJOR FIBER / NETWORK REPAIR",
  "Mainline / Distribution Fiber Repair",
  [
   [
    "L3_T01_C01",
    "Mainline Fiber Cable Cut"
   ],
   [
    "L3_T01_C02",
    "Distribution Fiber Cable Cut"
   ],
   [
    "L3_T01_C03",
    "Feeder Fiber Cable Damage"
   ],
   [
    "L3_T01_C04",
    "Multiple-Core Fiber Damage"
   ],
   [
    "L3_T01_C05",
    "Multiple-Core Fusion Splicing"
   ],
   [
    "L3_T01_C06",
    "Major Fiber Cable Replacement"
   ],
   [
    "L3_T01_C07",
    "Fiber Closure / Splice Case Damage"
   ],
   [
    "OTHER_L3_T01",
    "Others (Specify)"
   ]
  ]
 ],
 "L3_T02": [
  "FTTH",
  "REPAIR_L3",
  "LEVEL 3 – MAJOR FIBER / NETWORK REPAIR",
  "NAP / LCP Fiber Fault",
  [
   [
    "L3_T02_C01",
    "Multiple Clients RED LOS"
   ],
   [
    "L3_T02_C02",
    "NAP Splitter Failure"
   ],
   [
    "L3_T02_C03",
    "Mother LCP Signal Failure"
   ],
   [
    "L3_T02_C04",
    "Child NAP Signal Failure"
   ],
   [
    "L3_T02_C05",
    "Damaged NAP Box / Enclosure"
   ],
   [
    "L3_T02_C06",
    "Broken NAP Input Fiber"
   ],
   [
    "L3_T02_C07",
    "Multiple NAP Ports Damaged"
   ],
   [
    "L3_T02_C08",
    "Defective NAP Port / Adapter – Multiple Ports"
   ],
   [
    "L3_T02_C09",
    "Defective NAP Splitter / No Optical Output"
   ],
   [
    "L3_T02_C10",
    "Incorrect NAP Splitter Ratio / Splitter Mismatch"
   ],
   [
    "L3_T02_C11",
    "Uneven / Low Splitter Output Power"
   ],
   [
    "L3_T02_C12",
    "NAP Splitter Input / Pigtail Failure"
   ],
   [
    "L3_T02_C13",
    "NAP Internal Splice Tray / Fiber Damage"
   ],
   [
    "L3_T02_C14",
    "NAP Port Cross-Connection / Incorrect Internal Patch"
   ],
   [
    "OTHER_L3_T02",
    "Others (Specify)"
   ]
  ]
 ],
 "L3_T03": [
  "FTTH",
  "REPAIR_L3",
  "LEVEL 3 – MAJOR FIBER / NETWORK REPAIR",
  "OLT / PON Equipment Fault",
  [
   [
    "L3_T03_C01",
    "OLT PON Port Failure"
   ],
   [
    "L3_T03_C02",
    "OLT Uplink Failure"
   ],
   [
    "L3_T03_C03",
    "Defective SFP / Optical Module"
   ],
   [
    "L3_T03_C04",
    "OLT Power Failure"
   ],
   [
    "L3_T03_C05",
    "OLT Board / Hardware Failure"
   ],
   [
    "L3_T03_C06",
    "Rogue ONU Affecting Multiple Clients"
   ],
   [
    "L3_T03_C07",
    "Multiple ONU Offline – OLT Related"
   ],
   [
    "OTHER_L3_T03",
    "Others (Specify)"
   ]
  ]
 ],
 "L3_T04": [
  "FTTH",
  "REPAIR_L3",
  "LEVEL 3 – MAJOR FIBER / NETWORK REPAIR",
  "Core Network / Uplink Fault",
  [
   [
    "L3_T04_C01",
    "ISP Uplink Down"
   ],
   [
    "L3_T04_C02",
    "PPPoE Server Failure"
   ],
   [
    "L3_T04_C03",
    "pfSense Gateway Failure"
   ],
   [
    "L3_T04_C04",
    "Core Switch Failure"
   ],
   [
    "L3_T04_C05",
    "RADIUS / Authentication Server Outage"
   ],
   [
    "L3_T04_C06",
    "Major Routing Failure"
   ],
   [
    "L3_T04_C07",
    "Multiple Clients No Internet – Network Related"
   ],
   [
    "OTHER_L3_T04",
    "Others (Specify)"
   ]
  ]
 ],
 "L3_T05": [
  "FTTH",
  "REPAIR_L3",
  "LEVEL 3 – MAJOR FIBER / NETWORK REPAIR",
  "Major Fiber Restoration",
  [
   [
    "L3_T05_C01",
    "OTDR Fault Location / Major Restoration"
   ],
   [
    "L3_T05_C02",
    "Mainline Fiber Re-splicing"
   ],
   [
    "L3_T05_C03",
    "Distribution Fiber Re-routing"
   ],
   [
    "L3_T05_C04",
    "Multiple NAP Restoration"
   ],
   [
    "L3_T05_C05",
    "Fiber Closure Reconstruction"
   ],
   [
    "L3_T05_C06",
    "Fallen Pole / Damaged Network Cable"
   ],
   [
    "L3_T05_C07",
    "Emergency Network Restoration"
   ],
   [
    "OTHER_L3_T05",
    "Others (Specify)"
   ]
  ]
 ],
 "INT_ADM": [
  "INTERNAL",
  "INTERNAL_TASK",
  "Internal Assignment",
  "Office & Administration",
  [
   [
    "INT_ADM_1",
    "Office Maintenance"
   ],
   [
    "INT_ADM_10",
    "Others"
   ],
   [
    "INT_ADM_2",
    "Office Cleaning"
   ],
   [
    "INT_ADM_3",
    "Document Processing"
   ],
   [
    "INT_ADM_4",
    "Permit Processing"
   ],
   [
    "INT_ADM_5",
    "Bank Transaction"
   ],
   [
    "INT_ADM_6",
    "Supplier Transaction"
   ],
   [
    "INT_ADM_7",
    "Client Follow-up"
   ],
   [
    "INT_ADM_8",
    "Administrative Errand"
   ],
   [
    "INT_ADM_9",
    "System / Portal Concern"
   ]
  ]
 ],
 "INT_BILL": [
  "INTERNAL",
  "INTERNAL_TASK",
  "Internal Assignment",
  "Billing & Collection",
  [
   [
    "INT_BILL_1",
    "Payment Collection"
   ],
   [
    "INT_BILL_2",
    "Payment Verification"
   ],
   [
    "INT_BILL_3",
    "Unposted Payment"
   ],
   [
    "INT_BILL_4",
    "Incorrect Billing"
   ],
   [
    "INT_BILL_5",
    "Overdue Account"
   ],
   [
    "INT_BILL_6",
    "Refund Follow-up"
   ],
   [
    "INT_BILL_7",
    "Payment Follow-up"
   ],
   [
    "INT_BILL_8",
    "Statement of Account Request"
   ],
   [
    "INT_BILL_9",
    "Others"
   ]
  ]
 ],
 "INT_GEN": [
  "INTERNAL",
  "INTERNAL_TASK",
  "Internal Assignment",
  "Others / General Assignment",
  [
   [
    "INT_GEN_1",
    "Management Instruction"
   ],
   [
    "INT_GEN_2",
    "Special Assignment"
   ],
   [
    "INT_GEN_3",
    "Emergency Assignment"
   ],
   [
    "INT_GEN_4",
    "General Errand"
   ],
   [
    "INT_GEN_5",
    "Site Assistance"
   ],
   [
    "INT_GEN_6",
    "Custom Task (Specify)"
   ],
   [
    "INT_GEN_7",
    "Others"
   ]
  ]
 ],
 "INT_INV": [
  "INTERNAL",
  "INTERNAL_TASK",
  "Internal Assignment",
  "Inventory & Equipment",
  [
   [
    "INT_INV_1",
    "Inventory Checking"
   ],
   [
    "INT_INV_2",
    "Materials Procurement"
   ],
   [
    "INT_INV_3",
    "Tools Maintenance"
   ],
   [
    "INT_INV_4",
    "Equipment Repair"
   ],
   [
    "INT_INV_5",
    "Equipment Testing"
   ],
   [
    "INT_INV_6",
    "Materials Releasing"
   ],
   [
    "INT_INV_7",
    "Materials Return"
   ],
   [
    "INT_INV_8",
    "Stock Replenishment"
   ],
   [
    "INT_INV_9",
    "Others"
   ]
  ]
 ],
 "INT_VEH": [
  "INTERNAL",
  "INTERNAL_TASK",
  "Internal Assignment",
  "Vehicle & Logistics",
  [
   [
    "INT_VEH_1",
    "Vehicle Preventive Maintenance"
   ],
   [
    "INT_VEH_10",
    "Equipment Transportation"
   ],
   [
    "INT_VEH_11",
    "Others"
   ],
   [
    "INT_VEH_2",
    "Vehicle Repair"
   ],
   [
    "INT_VEH_3",
    "Change Oil"
   ],
   [
    "INT_VEH_4",
    "Tire Replacement / Repair"
   ],
   [
    "INT_VEH_5",
    "Vehicle Cleaning"
   ],
   [
    "INT_VEH_6",
    "Vehicle Registration"
   ],
   [
    "INT_VEH_7",
    "Refueling"
   ],
   [
    "INT_VEH_8",
    "Materials Pickup"
   ],
   [
    "INT_VEH_9",
    "Materials Delivery"
   ]
  ]
 ]
};
let closureCases=0;
for(const [typeId,[department,levelId,levelLabel,typeLabel,categories]] of Object.entries(closureTaxonomy)){
  for(const [categoryId,categoryLabel] of categories){
    for(const account of ["","QA-ACCOUNT"]){
      const ticket={ticket_type:typeLabel,category:categoryLabel,concern:typeLabel,service_type:levelLabel,
        client_account_no:account,issue_purpose:"QA: transfer fiber router, new installation, move equipment"};
      const install=typeId==="L4_T01",relocation=typeId==="L4_T02",
        repair=department==="FTTH"&&/^REPAIR_L/.test(levelId);
      if(recognition.isInstallation(ticket)!==install||recognition.isRelocation(ticket)!==relocation||
        recognition.isRepair(ticket)!==repair||recognition.allowsClientUpdate(ticket)!==Boolean(install||relocation||(repair&&account)))
        throw new Error("Ticket closing form routing failed: "+categoryId+" / "+(account?"linked":"unlinked"));
      closureCases++;
    }
  }
}
console.log("Ticket closing form routing: "+closureCases+" scenarios PASS.");
