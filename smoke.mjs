// smoke.mjs — node harness for network-ledger-card (no deps; stubbed DOM)
// run: node smoke.mjs   (exit 1 and a FAIL line on any failed check)
import fs from "node:fs"; import vm from "node:vm";
const src = fs.readFileSync(new URL("./network-ledger-card.js", import.meta.url), "utf8");

let sets = 0; // innerHTML assignments across every card instance (re-render dedupe check)
class HTMLElement {
  constructor() { this._sr = null; this.style = {}; this._h = 600; }
  attachShadow() {
    let html = "";
    this._sr = { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null,
      get innerHTML() { return html; }, set innerHTML(v) { html = v; sets++; } };
    return this._sr;
  }
  get shadowRoot() { return this._sr; }
  dispatchEvent() {}
  getBoundingClientRect() { return { height: this._h }; }
}
const defs = {}; const store = new Map();
const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
let intervals = 0, cleared = 0; const links = [];
const ctx = {
  HTMLElement, customElements: { define: (n, c) => (defs[n] = c) },
  document: { getElementById: () => null, createElement: () => { const l = {}; links.push(l); return l; }, head: { appendChild() {} } },
  console, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
  setInterval: () => (++intervals, 42), clearInterval: (id) => { if (id) cleared++; }, setTimeout, Date, localStorage,
};
ctx.window = ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
const Card = defs["network-ledger-card"];
let fails = 0;
const check = (name, cond) => { console.log((cond ? "ok  " : "FAIL") + " " + name); if (!cond) fails++; };
const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));

/* ---- fixtures ---- */
const S = (v, extra) => ({ state: String(v), attributes: extra || {} });
const P = "robbins_dr";
const base = () => ({
  [`sensor.${P}_status`]: S("connected"),
  [`sensor.${P}_download_speed`]: S(941.2), [`sensor.${P}_upload_speed`]: S(38.6),
  [`sensor.${P}_data_usage_day`]: S(12.4e9), [`sensor.${P}_data_usage_month`]: S(1.83e12),
  "sensor.eero_uptime": S(3.2 * 86400),
  "sensor.cox_first_hop_status": S("up"), "sensor.cox_first_hop_response_time": S(9.4),
  "sensor.google_dns_status": S("up"), "sensor.google_dns_response_time": S(17.8),
  "sensor.nabu_casa_remote_status": S("up"), "sensor.nabu_casa_remote_response_time": S(84),
  "sensor.anthropic_api_status": S("up"), "sensor.anthropic_api_response_time": S(212),
  "switch.james_devices_paused": S("off"), "switch.henrys_devices_paused": S("on"),
  "sensor.backyard_eero_rtt_avg": S(3.274), "binary_sensor.backyard_eero_reachable": S("on"),
});
const cfg = (extra) => ({
  prefix: P, isp_name: "Cox", wan_monitor: "cox_first_hop",
  latency: [{ label: "Cox's door", monitor: "cox_first_hop" }, { label: "Wider internet", monitor: "google_dns" }],
  dependencies: [{ label: "Nabu Casa", monitor: "nabu_casa_remote" }, { label: "Anthropic", monitor: "anthropic_api" }],
  profiles: [{ name: "James's Devices", entity: "switch.james_devices_paused" }, { name: "Henry's Devices", entity: "switch.henrys_devices_paused" }],
  ...(extra || {}),
});
// history rows use the recorder's minimal form: { s: state, lu: last_updated (seconds) }
const DAY = 86400, nowS = Date.now() / 1000;
let hist = [{ s: "up", lu: nowS - 10 * DAY }, { s: "down", lu: nowS - 5 * DAY - 1800 }, { s: "up", lu: nowS - 5 * DAY }];
let histFail = false;
let entReg = [], devReg = [];
const ws = async (m) => {
  if (m.type === "config/entity_registry/list") return entReg;
  if (m.type === "config/device_registry/list") return devReg;
  if (m.type === "history/history_during_period") { if (histFail) throw new Error("recorder busy"); return { [(m.entity_ids || [])[0]]: hist }; }
  return {};
};
const make = async (states, c) => { const el = new Card(); el.setConfig(c || cfg()); el.hass = { states, callWS: ws }; await tick(); await tick(); return el; };
const BAND_INK = "background:#3a2d1f;color:#f3e7d3;border-radius:calc(10", BAND_TERRA = "background:#c65f38;color:#f3e7d3;border-radius:calc(10";

check("card registered", typeof Card === "function");
check("setConfig rejects missing prefix", (() => { try { new Card().setConfig({}); return false; } catch (e) { return /prefix/.test(e.message); } })());
check("font loader: one canonical link id + weight set", links.length === 1 && links[0].id === "homestead-times-font" && /Fraunces:ital,opsz,wght@0,9\.\.144,400;0,9\.\.144,600;0,9\.\.144,700;0,9\.\.144,900;1,9\.\.144,400&family=Archivo:wght@400;500;600;700/.test(links[0].href));

/* (a) connected: speeds on the ink band, no outage headline */
{ const el = await make(base()); const h = el.shadowRoot.innerHTML;
  check("connected: no outage band, speeds printed", !h.includes("WIRE IS DOWN") && !h.includes("UNREPORTED") && h.includes("↓ 941") && h.includes("↑ 39") && h.includes(BAND_INK));
  check("brand + masthead + dateline", h.includes(">COX</span>") && h.includes("The Network Ledger") && /[A-Z]+DAY, [A-Z]+ \d{1,2}</.test(h));
  check("register: usage via fmtBytes, devices, router up", h.includes(">12.4 GB<") && h.includes(">1.83 TB<") && h.includes("Devices</span><span class=\"v\">0<") && h.includes(">3.2 days<"));
  check("latency rows: ms figures, no colour", /Cox's door<\/span><span class="v">9 ms</.test(h) && /Wider internet<\/span><span class="v">18 ms</.test(h));
  check("profiles: active green / paused terracotta", /James's Devices<\/span><span class="v" style="color:#2f7f6f">✓ active</.test(h) && /Henry's Devices<\/span><span class="v" style="color:#c65f38">✖ paused</.test(h));
  check("dependency strip: ticks + ms", /color:#2f7f6f">✓<\/span> Nabu Casa <b[^>]*>84 ms</.test(h) && /Anthropic <b[^>]*>212 ms</.test(h) && h.includes("NOT THE WIRE'S FAULT"));
  check("shared GREEN token, old green gone", h.includes("#2f7f6f") && !h.includes("#4d7a52"));
  check("every inline font-size carries a px floor", !/font-size:calc\(/.test(h));
  check("no LTE chip without a backup switch", !h.includes("LTE ·"));
  /* (f) uptime maths from fixture history: 30 min down inside a 10-day window, ended 5 days ago */
  check("uptime 99.79% over 10D, 30 min lost", h.includes("99.79<span") && h.includes("UPTIME 10D · 30 MIN LOST"));
  check("streak: 5 days since the incident", /line-height:1">5<\/div>/.test(h));
  await tick(); check("height remembered after load", store.get("nlc-h:" + P) === "600");
  /* (e) re-render dedupe: same hass object, then an equal fresh one, set nothing */
  const n = sets; el.hass = el._hass; await tick();
  check("same hass twice: innerHTML set once", sets === n);
  el.hass = { states: base(), callWS: ws }; await tick();
  check("equal fresh hass: still no re-render", sets === n);
  /* F26 tick */
  el.connectedCallback(); check("connectedCallback starts the minute tick", intervals === 1 && el._tick === 42);
  el.disconnectedCallback(); check("disconnectedCallback clears it", cleared === 1 && el._tick === null); }

/* clean window: no incident in 10 days → 100%, 10+ streak */
{ hist = [{ s: "up", lu: nowS - 10 * DAY }];
  const el = await make(base()); const h = el.shadowRoot.innerHTML;
  check("no incident: 100%, 0 min lost, 10+ streak", h.includes(">100<span") && h.includes("UPTIME 10D · 0 MIN LOST") && /line-height:1">10\+<\/div>/.test(h));
  hist = [{ s: "up", lu: nowS - 10 * DAY }, { s: "down", lu: nowS - 5 * DAY - 1800 }, { s: "up", lu: nowS - 5 * DAY }]; }

/* history call fails → honest placeholders, no throw */
{ histFail = true; const el = await make(base()); const h = el.shadowRoot.innerHTML;
  check("history error: awaiting history, dashes", h.includes("AWAITING HISTORY") && h.includes(">—<span") && !h.includes("NaN"));
  histFail = false; }

/* (b) unavailable eero status → UNREPORTED on ink, never the terracotta outage band */
{ const st = base(); st[`sensor.${P}_status`] = S("unavailable");
  const el = await make(st); const h = el.shadowRoot.innerHTML;
  check("unavailable WAN sensor: THE WIRE, UNREPORTED on ink", h.includes("THE WIRE, UNREPORTED") && !h.includes("WIRE IS DOWN") && h.includes(BAND_INK) && !h.includes(BAND_TERRA));
  st[`sensor.${P}_status`] = S("unknown"); const el2 = await make(st);
  check("unknown WAN sensor: also unreported", el2.shadowRoot.innerHTML.includes("THE WIRE, UNREPORTED") && !el2.shadowRoot.innerHTML.includes("WIRE IS DOWN"));
  st[`sensor.${P}_status`] = S("disconnected"); const el3 = await make(st); const h3 = el3.shadowRoot.innerHTML;
  check("disconnected: THE WIRE IS DOWN on terracotta", h3.includes("✖ THE WIRE IS DOWN") && h3.includes(BAND_TERRA) && !h3.includes("UNREPORTED"));
  delete st[`sensor.${P}_status`]; const el4 = await make(st);
  check("missing status entity: config hint, not an outage", el4.shadowRoot.innerHTML.includes("Entity not found") && !el4.shadowRoot.innerHTML.includes("WIRE")); }

/* (c) unavailable Kuma sensors → "unfiled" in tan, not "down" */
{ const st = base(); st["sensor.cox_first_hop_status"] = S("unavailable"); st["sensor.nabu_casa_remote_status"] = S("unknown");
  st["switch.james_devices_paused"] = S("unavailable"); st[`sensor.${P}_data_usage_day`] = S("unavailable");
  const el = await make(st); const h = el.shadowRoot.innerHTML;
  check("latency unavailable: — unfiled in tan, not ✖ down", /Cox's door<\/span><span class="v" style="color:#a3876a">— unfiled</.test(h) && !h.includes("✖ down"));
  check("dependency unknown: unfiled chip, not down", /color:#a3876a">—<\/span> Nabu Casa <b[^>]*color:#a3876a">unfiled</.test(h) && !/>down</.test(h));
  check("profile unavailable: — unfiled, not ✓ active", /James's Devices<\/span><span class="v" style="color:#a3876a">— unfiled</.test(h) && !h.includes("✓ active"));
  check("usage unavailable: — unfiled, not NaN", /Drawn today<\/span><span class="v" style="color:#a3876a">— unfiled</.test(h) && !h.includes("NaN"));
  check("other rows untouched", /Wider internet<\/span><span class="v">18 ms</.test(h) && /Henry's Devices<\/span><span class="v" style="color:#c65f38">✖ paused</.test(h));
  st["sensor.cox_first_hop_status"] = S("down"); st["sensor.nabu_casa_remote_status"] = S("pending");
  const el2 = await make(st); const h2 = el2.shadowRoot.innerHTML;
  check("real down/pending states still read as outages", /Cox's door<\/span><span class="v" style="color:#c65f38">✖ down</.test(h2) && /color:#c65f38">✖<\/span> Nabu Casa <b[^>]*color:#c65f38">down</.test(h2)); }

/* LTE chip: only when the backup switch exists */
{ const st = base(); st[`switch.${P}_backup_internet_enabled`] = S("on"); st["binary_sensor.internet_backup_active"] = S("off");
  const el = await make(st); const h = el.shadowRoot.innerHTML;
  check("LTE chip standby", h.includes("LTE · STANDBY"));
  st["binary_sensor.internet_backup_active"] = S("on"); st[`sensor.${P}_status`] = S("disconnected");
  const el2 = await make(st);
  check("LTE carrying the house on the down band", el2.shadowRoot.innerHTML.includes("THE WIRE IS DOWN — LTE CARRYING THE HOUSE")); }

/* (d) hostile strings are escaped */
{ const c = cfg({ profiles: [{ name: "<img onerror=alert(1)>", entity: "switch.james_devices_paused" }], latency: [{ label: "<b>bold</b>", monitor: "cox_first_hop" }], isp_name: "<script>x</script>" });
  const el = await make(base(), c); const h = el.shadowRoot.innerHTML;
  check("hostile profile name escaped", h.includes("&lt;img onerror=alert(1)&gt;") && !h.includes("<img onerror"));
  check("hostile latency label + isp name escaped", h.includes("&lt;b&gt;bold&lt;/b&gt;") && !h.includes("<b>bold") && h.includes("&lt;SCRIPT&gt;X&lt;/SCRIPT&gt;") && !h.includes("<script>")); }

/* mesh discovery from the registries: gateway pinned first, _2 suffix found, guest skipped, unknown status = tan dot */
{ entReg = [
    { entity_id: "sensor.office_connected_clients_2", platform: "eero", device_id: "d2" }, { entity_id: "sensor.office_status_2", platform: "eero", device_id: "d2" },
    { entity_id: "sensor.garage_connected_clients", platform: "eero", device_id: "d1" }, { entity_id: "sensor.garage_status", platform: "eero", device_id: "d1" },
    { entity_id: "sensor.guest_connected_clients", platform: "eero", device_id: "d1" },
    { entity_id: "sensor.other_connected_clients", platform: "unifi", device_id: "d3" }, { entity_id: "sensor.other_status", platform: "unifi", device_id: "d3" },
  ];
  devReg = [{ id: "d1", model: "eero PoE Gateway", name: "Garage" }, { id: "d2", model: "eero 6", name: "Office (old)", name_by_user: "Office" }, { id: "d3", model: "U6", name: "Other" }];
  const st = base(); st["sensor.garage_connected_clients"] = S(12); st["sensor.garage_status"] = S("green");
  st["sensor.office_connected_clients_2"] = S(7); st["sensor.office_status_2"] = S("unavailable");
  const el = await make(st); const h = el.shadowRoot.innerHTML;
  check("mesh: gateway first with its mark + model agate", /Garage<span class="model">PoE Gateway<\/span>/.test(h) && h.indexOf("Garage<span") < h.indexOf("Office") && h.includes('viewBox="0 0 28.51 9.25"'));
  check("mesh: green dot + client count", /color:#2f7f6f">●<\/span> 12</.test(h));
  check("mesh: unavailable node status = tan dot, not terracotta", /Office<span class="model">6<\/span>[\s\S]*?color:#a3876a">●<\/span> 7</.test(h) && !/color:#c65f38">●/.test(h));
  check("mesh: guest + non-eero skipped, devices summed", !h.includes("guest") && !h.includes("Other") && h.includes("Devices</span><span class=\"v\">19<"));
  entReg = []; devReg = []; }

/* ---- entity-based latency rows (core ping integration), third row printed ---- */
{ const c = cfg({ latency: [{ label: "Cox's door", monitor: "cox_first_hop" }, { label: "Wider internet", monitor: "google_dns" }, { label: "Backyard eero", entity: "sensor.backyard_eero_rtt_avg", status_entity: "binary_sensor.backyard_eero_reachable" }] });
  let el = await make(base(), c); let h = el.shadowRoot.innerHTML;
  check("entity latency row: third row printed in ms", /Backyard eero<\/span><span class="v">3 ms</.test(h));
  let st = base(); st["binary_sensor.backyard_eero_reachable"] = S("off"); el = await make(st, c); h = el.shadowRoot.innerHTML;
  check("entity latency row: binary_sensor off reads ✖ down", /Backyard eero<\/span><span class="v" style="color:#c65f38">✖ down</.test(h));
  st = base(); st["binary_sensor.backyard_eero_reachable"] = S("unavailable"); el = await make(st, c); h = el.shadowRoot.innerHTML;
  check("entity latency row: unavailable status reads — unfiled", /Backyard eero<\/span><span class="v" style="color:#a3876a">— unfiled</.test(h));
  st = base(); delete st["binary_sensor.backyard_eero_reachable"]; el = await make(st, { ...c, latency: [{ label: "Backyard eero", entity: "sensor.backyard_eero_rtt_avg" }] }); h = el.shadowRoot.innerHTML;
  check("entity latency row: no status_entity, value alone prints", /Backyard eero<\/span><span class="v">3 ms</.test(h)); }

console.log(fails ? `\n${fails} FAILED` : `\nall passed`); process.exit(fails ? 1 : 0);
