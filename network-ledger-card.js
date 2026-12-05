/* Network Ledger Card — an editorial, almanac-style internet & network health panel
 * for Home Assistant. ISP uptime and incident streak computed live from recorded
 * history of an Uptime Kuma monitor; eero mesh nodes auto-discovered with
 * per-model glyphs; optional LTE-backup chip appears only when the network has it.
 * https://github.com/LoneWolf345/network-ledger-card
 */

const NLC_VERSION = "2026.12.1";

const INK = "#3a2d1f", PAPER = "#f3e7d3", TAN = "#a3876a", BROWN = "#7a6248",
  TERRA = "#c65f38", GREEN = "#2f7f6f", AMBERC = "#b58a2e", DOT = "#cfb894";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const bad = (s) => s == null || s === "" || s === "unknown" || s === "unavailable";
const r0 = (v) => (v == null || isNaN(v) ? "—" : Math.round(v));
const dateline = () => new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }).toUpperCase();

/* Mesh glyphs. eero's official device iconography (Partner Center SVGs), re-inked for
 * newsprint: stroke currentColor, hairline held at ~1.2px whatever the scale. PoE Gateway,
 * Outdoor 7 and the PoE 6/7 ceiling units carry their official marks; anything else gets
 * the house ink pebble. */
const VE = 'vector-effect="non-scaling-stroke"';
const EERO_MARKS = {
  gateway: { w: 24, h: 8, vb: "0 0 28.51 9.25", body:
    `<rect ${VE} x="10.13" y="-9.13" width="8.25" height="27.51" rx="1.64" ry="1.64" transform="translate(18.88 -9.63) rotate(90)"/>` +
    `<path ${VE} d="m9.7,2.51s-.33.63-.33,2.21.33,2.21.33,2.21"/>` +
    `<g fill="currentColor" stroke-width=".9">` +
    [[12.52, 5.63], [14.93, 5.63], [17.34, 5.63], [12.52, 2.83], [14.93, 2.83], [17.34, 2.83]]
      .map(([x, y]) => `<rect ${VE} x="${x}" y="${y}" width=".79" height=".79"/>`).join("") + `</g>` },
  outdoor: { w: 12, h: 14, vb: "0 0 19 23.73", body:
    `<path ${VE} d="M18.5,18.11V3.94c0-1.92-1.25-2.61-2.44-2.98-1.15-.36-6.18-.45-6.55-.46h-.02c-.37,0-5.4.1-6.55.46C1.75,1.33.5,2.02.5,3.94v14.17s-.13,4.54,2.12,4.03c.03-.01.07-.02.11-.03,1.46-.49,3.75-.88,6.7-.89h.14c2.99.01,5.3.41,6.76.91.01,0,.03,0,.05.02,2.25.51,2.12-4.03,2.12-4.03h0Z"/>` +
    `<path ${VE} d="M9.52,21.21h-.08c-2.95.01-5.24.4-6.7.89h0s.33,1.14,1.73,1.13h10.14c1.31,0,1.68-.98,1.72-1.11-1.45-.5-3.77-.9-6.76-.91h-.06.01Z"/>` },
  poe: { w: 14, h: 14, vb: "0 0 32 32", body:
    `<line ${VE} x1="15.97" y1="5.34" x2="15.97" y2="4.66"/>` +
    `<rect ${VE} x="2.63" y="3.03" width="26.67" height="26.67" rx="8.78" ry="8.78"/>` },
};
function nodeGlyph(model) {
  const m = String(model || "").toLowerCase();
  const mark = /gateway/.test(m) ? EERO_MARKS.gateway : /outdoor/.test(m) ? EERO_MARKS.outdoor : /poe/.test(m) ? EERO_MARKS.poe : null;
  let svg;
  if (mark) {
    svg = `<svg width="${mark.w}" height="${mark.h}" viewBox="${mark.vb}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">${mark.body}</svg>`;
  } else {
    const g = '<rect x="5" y="4" width="12" height="9" rx="4"/><circle cx="11" cy="8.5" r="1.4"/>';
    svg = `<svg width="17" height="13" viewBox="0 0 22 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${g}</svg>`;
  }
  return `<span style="display:inline-block;width:24px;text-align:center;vertical-align:-2px;margin-right:6px;line-height:0">${svg}</span>`;
}

function fmtBytes(b) {
  b = Number(b);
  if (isNaN(b)) return "—";
  if (b >= 1e12) return (b / 1e12).toFixed(2) + " TB";
  if (b >= 1e9) return (b / 1e9).toFixed(1) + " GB";
  if (b >= 1e6) return (b / 1e6).toFixed(0) + " MB";
  return (b / 1e3).toFixed(0) + " KB";
}
function fmtDur(days) {
  if (days == null) return "—";
  if (days >= 1) return days.toFixed(1) + " days";
  const h = days * 24;
  if (h >= 1) return h.toFixed(1) + " h";
  return Math.round(h * 60) + " min";
}

class NetworkLedgerCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._sig = "";
    this._nodes = null;
    this._hist = null;
    this._histAt = 0;
    this._histBusy = false;
  }

  static getStubConfig() {
    return { prefix: "robbins_dr", isp_name: "ISP", wan_monitor: "cox_first_hop" };
  }

  setConfig(config) {
    if (!config.prefix) throw new Error("network-ledger-card: `prefix` (your eero network entity prefix, e.g. robbins_dr) is required");
    this._config = {
      title: "The Network Ledger",
      isp_name: "ISP",
      isp_logo: "",
      wan_monitor: "",
      latency: [],
      dependencies: [],
      profiles: [],
      history_days: 30,
      router_uptime_entity: "sensor.eero_uptime",
      backup_active_entity: "binary_sensor.internet_backup_active",
      mesh_logo: "https://brands.home-assistant.io/_/eero/logo.png",
      column_rule: false,
      ...config,
    };
    this._sig = "";
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._nodes && !this._nodesBusy) this._discoverNodes();
    const now = Date.now();
    if (this._config.wan_monitor && !this._histBusy && now - this._histAt > 30 * 60000) this._fetchHistory();
    const c = this._config;
    const watch = [
      `sensor.${c.prefix}_status`, `sensor.${c.prefix}_download_speed`, `sensor.${c.prefix}_upload_speed`,
      `sensor.${c.prefix}_data_usage_day`, `sensor.${c.prefix}_data_usage_month`,
      c.backup_active_entity, `switch.${c.prefix}_backup_internet_enabled`, c.router_uptime_entity,
    ];
    for (const l of [...c.latency, ...c.dependencies]) {
      if (l.entity) watch.push(l.entity, l.status_entity || "");
      else watch.push(`sensor.${l.monitor}_response_time`, `sensor.${l.monitor}_status`);
    }
    for (const p of c.profiles) watch.push(p.entity);
    if (this._nodes) for (const n of this._nodes) watch.push(n.clients, n.status);
    // the dateline rides in the signature so the minute tick only repaints when the date turns over
    const sig = watch.map((id) => { const s = hass.states[id]; return s ? s.state : "?"; }).join("|") + "|" + (this._hist ? this._hist.key : "") + "|" + dateline();
    if (sig !== this._sig) { this._sig = sig; this._render(); }
  }

  // Minute tick: re-run the hass setter so the dateline turns over at midnight and the
  // 30-minute history refetch fires on a quiet night when no watched state changes.
  connectedCallback() {
    clearInterval(this._tick);
    this._tick = setInterval(() => { if (this._hass && this._config) this.hass = this._hass; }, 60000);
  }
  disconnectedCallback() { clearInterval(this._tick); this._tick = null; }

  async _discoverNodes() {
    this._nodesBusy = true;
    try {
      const [er, dr] = await Promise.all([
        this._hass.callWS({ type: "config/entity_registry/list" }),
        this._hass.callWS({ type: "config/device_registry/list" }),
      ]);
      const nodes = [];
      for (const e of er) {
        if (e.platform !== "eero" || !/_connected_clients(_\d+)?$/.test(e.entity_id) || /guest/.test(e.entity_id)) continue;
        const statusId = e.entity_id.replace(/_connected_clients(_\d+)?$/, "_status$1"); // HA suffixes a 2nd same-named node with _2
        if (!er.some((x) => x.entity_id === statusId)) continue;
        const d = dr.find((x) => x.id === e.device_id);
        const model = d?.model || "";
        if (!/eero/i.test(model)) continue;
        nodes.push({ clients: e.entity_id, status: statusId, name: d?.name_by_user || d?.name || e.entity_id, model });
      }
      // gateway leads the column; the rest by client count
      const gw = (n) => (/gateway/i.test(n.model) ? 1 : 0);
      nodes.sort((a, b) => gw(b) - gw(a) || (this._hass.states[b.clients]?.state || 0) - (this._hass.states[a.clients]?.state || 0));
      this._nodes = nodes;
      this._sig = "";
      if (this._hass) this.hass = this._hass;
    } catch (e) { this._nodes = []; }
  }

  async _fetchHistory() {
    this._histBusy = true;
    try {
      const ent = `sensor.${this._config.wan_monitor}_status`;
      const start = new Date(Date.now() - this._config.history_days * 86400000).toISOString();
      const res = await this._hass.callWS({
        type: "history/history_during_period", start_time: start, end_time: new Date().toISOString(),
        entity_ids: [ent], minimal_response: true, no_attributes: true,
      });
      const raw = (res && res[ent]) || [];
      const pts = raw.map((p) => ({ state: p.s ?? p.state, t: (p.lu ?? p.last_updated) * 1000 })).filter((p) => p.t);
      if (!pts.length) { this._hist = { key: "none" }; return; }
      const now = Date.now();
      const first = pts[0].t;
      let downMs = 0, lastDownEnd = null, incidents = 0;
      for (let i = 0; i < pts.length; i++) {
        const st = pts[i].state;
        const t0 = pts[i].t;
        const t1 = i + 1 < pts.length ? pts[i + 1].t : now;
        if (st !== "up" && st !== "unavailable" && st !== "unknown") { downMs += t1 - t0; incidents++; lastDownEnd = t1; }
      }
      const spanMs = now - first;
      const windowDays = spanMs / 86400000;
      const uptimePct = spanMs > 0 ? (1 - downMs / spanMs) * 100 : null;
      const sinceDays = lastDownEnd ? (now - lastDownEnd) / 86400000 : null;
      this._hist = {
        key: `${Math.round(uptimePct * 100)}|${incidents}`,
        uptimePct, downMin: downMs / 60000, windowDays, incidents,
        sinceDays, noIncident: lastDownEnd == null,
      };
    } catch (e) { this._hist = { key: "err" }; }
    finally { this._histAt = Date.now(); this._histBusy = false; this._sig = ""; if (this._hass) this.hass = this._hass; }
  }

  _raw(id) { return this._hass.states[id]; }
  // unavailable/unknown is a third state — "unfiled" — never an outage, so _st hides it from every reader
  _st(id) { const s = this._hass.states[id]; return s && !bad(s.state) ? s : null; }
  _num(id) { const s = this._st(id); const v = parseFloat(s?.state); return isNaN(v) ? null : v; }

  _render() {
    const hass = this._hass, c = this._config;
    const netRaw = this._raw(`sensor.${c.prefix}_status`);
    if (!netRaw) { this.shadowRoot.innerHTML = `<div style="padding:16px;background:${PAPER};color:${INK};border-radius:12px;font-family:sans-serif">Entity not found: sensor.${esc(c.prefix)}_status — check the card's prefix option.</div>`; return; }
    // Mesh rows (registry) and the uptime figures (history) arrive after first paint; hold
    // the last full height until then so a page scrolled during load doesn't jump.
    const loaded = this._nodes !== null && (!c.wan_monitor || this._hist !== null);
    const reserve = loaded ? 0 : this._reserve();
    this.style.minHeight = reserve ? reserve + "px" : "";
    this._pin();
    // three states on the band: connected, a real outage (disconnected…), or UNREPORTED when the
    // eero sensor is unavailable/unknown (HA restart, integration reload, cloud hiccup)
    const net = bad(netRaw.state) ? null : netRaw;
    const unreported = !net;
    const connected = !!net && net.state === "connected";
    const down = this._num(`sensor.${c.prefix}_download_speed`);
    const up = this._num(`sensor.${c.prefix}_upload_speed`);
    const usageDay = this._raw(`sensor.${c.prefix}_data_usage_day`);
    const usageMon = this._raw(`sensor.${c.prefix}_data_usage_month`);
    const routerUp = this._num(c.router_uptime_entity);
    const backupSw = this._raw(`switch.${c.prefix}_backup_internet_enabled`); // the switch existing = the network has LTE backup
    const backupActive = this._st(c.backup_active_entity);
    const nodes = this._nodes || [];
    let totalClients = 0;
    for (const n of nodes) totalClients += this._num(n.clients) || 0;
    const h = this._hist || {};
    const date = dateline();

    /* lead figures */
    const uptimeStr = h.uptimePct != null ? (h.uptimePct >= 99.995 ? "100" : h.uptimePct.toFixed(2)) : "—";
    const windowStr = h.windowDays ? (h.windowDays >= 1 ? `${Math.round(h.windowDays)}D` : `${Math.max(1, Math.round(h.windowDays * 24))}H`) : "";
    const lostStr = h.uptimePct != null ? (h.downMin < 0.5 ? "0 min lost" : `${Math.round(h.downMin)} min lost`) : "awaiting history";
    const streakStr = h.noIncident && h.windowDays ? `${Math.floor(h.windowDays)}+` : h.sinceDays != null ? `${Math.floor(h.sinceDays)}` : "—";

    /* LTE chip: only when this network HAS backup internet */
    let lteChip = "";
    if (backupSw) {
      const active = backupActive && backupActive.state === "on";
      lteChip = `<span style="width:1px;height:24px;background:rgba(243,231,211,.3)"></span>
        <span class="chip" data-ent="${esc(backupActive ? c.backup_active_entity : `switch.${c.prefix}_backup_internet_enabled`)}" style="font-size:max(9px,calc(11*var(--px)));font-weight:700;letter-spacing:1px;color:${active ? "#e88b6a" : "#d9a441"}">LTE · ${active ? "CARRYING THE HOUSE" : "STANDBY"}</span>`;
    }

    /* register rows — a Kuma status sensor that is unavailable/unknown files nothing ("unfiled");
     * only a real non-up state (down, pending, paused…) reads as an outage */
    const kuma = (l) => {
      // {label, monitor} = Kuma pair; {label, entity, status_entity?} = any ms sensor (e.g. the core
      // ping integration's round-trip average + its connectivity binary_sensor). Up reads: up/on/connected.
      const valEnt = l.entity || `sensor.${l.monitor}_response_time`;
      const stEnt = l.entity ? l.status_entity : `sensor.${l.monitor}_status`;
      const v = this._num(valEnt);
      const raw = stEnt ? this._raw(stEnt) : null;
      const unf = raw ? bad(raw.state) : v == null;
      const down = !unf && !!raw && !["up", "on", "connected"].includes(raw.state);
      return { label: l.label, v, unf, down, ent: valEnt };
    };
    const lat = c.latency.map(kuma); // first three rows are printed
    const profs = c.profiles.map((p) => {
      const s = this._st(p.entity);
      return { name: p.name, known: !!s, paused: s?.state === "on", ent: p.entity };
    });
    const deps = c.dependencies.map(kuma);
    const UNFILED = "— unfiled", unfStyle = `color:${TAN}`;

    const row = (k, v, ent, vStyle) => `<div class="row"${ent ? ` data-ent="${esc(ent)}"` : ""}><span class="k">${k}</span><span class="v"${vStyle ? ` style="${vStyle}"` : ""}>${v}</span></div>`;

    let regRows = "";
    if (usageDay) regRows += row("Drawn today", bad(usageDay.state) ? UNFILED : fmtBytes(usageDay.state), usageDay.entity_id, bad(usageDay.state) ? unfStyle : "");
    if (usageMon) regRows += row("Month to date", bad(usageMon.state) ? UNFILED : fmtBytes(usageMon.state), usageMon.entity_id, bad(usageMon.state) ? unfStyle : "");
    regRows += row("Devices", String(totalClients), nodes[0]?.clients);
    for (const l of lat.slice(0, 3)) regRows += row(esc(l.label), l.unf ? UNFILED : l.down ? "✖ down" : `${r0(l.v)} ms`, l.ent, l.unf ? unfStyle : l.down ? `color:${TERRA}` : "");
    for (const p of profs) regRows += row(esc(p.name), p.known ? (p.paused ? "✖ paused" : "✓ active") : UNFILED, p.ent, !p.known ? unfStyle : p.paused ? `color:${TERRA}` : `color:${GREEN}`);

    let meshRows = "";
    for (const n of nodes) {
      const st = this._st(n.status);
      const cl = this._num(n.clients);
      const dot = !st ? TAN : st.state === "green" ? GREEN : TERRA; // unknown/unavailable reads tan, not as a fault
      const modelTag = String(n.model || "").replace(/^eero\s+/i, "").trim();
      meshRows += row(`<span style="color:${INK}">${nodeGlyph(n.model)}</span>${esc(n.name)}${modelTag ? `<span class="model">${esc(modelTag)}</span>` : ""}`, `<span style="color:${dot}">●</span> ${r0(cl)}`, n.status);
    }
    if (routerUp != null) meshRows += row("Router up", fmtDur(routerUp / 86400), c.router_uptime_entity);

    const depStrip = deps.map((d) => {
      const mark = d.unf ? "—" : d.down ? "✖" : "✓";
      const markCol = d.unf ? TAN : d.down ? TERRA : GREEN;
      const val = d.unf ? "unfiled" : d.down ? "down" : r0(d.v) + " ms";
      const valCol = d.unf ? TAN : d.down ? TERRA : INK;
      return `<span class="dep" data-ent="${esc(d.ent)}" style="font-size:max(9px,calc(11*var(--px)));color:${BROWN}"><span style="color:${markCol}">${mark}</span> ${esc(d.label)} <b class="serif" style="font-size:max(9px,calc(12*var(--px)));color:${valCol}">${val}</b></span>`;
    }).join("");

    const brand = c.isp_logo
      ? `<img src="${esc(c.isp_logo)}" style="height:calc(30*var(--px));max-width:calc(110*var(--px));object-fit:contain">`
      : `<span class="serif" style="font-size:max(9px,calc(22*var(--px)));font-weight:900;letter-spacing:2px">${esc(String(c.isp_name).toUpperCase())}</span>`;

    this.shadowRoot.innerHTML = `
<style>
  :host { display: block; }
  * { box-sizing: border-box; }
  .wrap { container-type: inline-size; position: relative; }
  /* newspaper mode: a theme can draw a column rule in the gutter to the left (--almanac-column-rule) */
  .wrap::before { content: ""; position: absolute; top: 0; bottom: 0; left: calc(-1 * var(--almanac-gutter, 16px)); width: 1px; background: ${c.column_rule ? "var(--almanac-column-rule, #2b2118)" : "transparent"}; }
  .card { --px: max(0.5px, 0.1923cqw); background: var(--almanac-paper, ${PAPER}); color: ${INK};
    border-radius: var(--ha-card-border-radius, 14px); box-shadow: var(--ha-card-box-shadow, 0 4px 16px rgba(0,0,0,.18));
    overflow: hidden; font-family: Archivo, 'Segoe UI', sans-serif; padding: calc(22*var(--px)) calc(32*var(--px)); }
  .serif { font-family: Fraunces, Georgia, serif; }
  .sect { font-size: max(8px, calc(10*var(--px))); font-weight: 700; letter-spacing: calc(3*var(--px)); color: ${TAN}; border-bottom: 1.5px solid ${INK}; padding-bottom: calc(5*var(--px)); }
  .row { display: flex; justify-content: space-between; align-items: center; padding: calc(6*var(--px)) 0; border-bottom: 1px dotted ${DOT}; cursor: pointer; }
  .row:last-child { border-bottom: none; }
  .k { font-size: max(9px, calc(12*var(--px))); color: ${BROWN}; display: flex; align-items: center; }
  .k .model { margin-left: calc(5*var(--px)); font-size: max(8px, calc(9.5*var(--px))); color: ${TAN}; letter-spacing: .03em; white-space: nowrap; }
  .v { font-family: Fraunces, Georgia, serif; font-size: max(10px, calc(13.5*var(--px))); font-weight: 600; }
  .dep { cursor: pointer; }
  @container (max-width: 380px) { .cols { grid-template-columns: 1fr !important; } .coldiv { display: none; } }
</style>
<div class="wrap"><div class="card">
  <div style="display:flex;align-items:center;justify-content:space-between">
    <span data-ent="sensor.${esc(c.prefix)}_status" style="cursor:pointer">${brand}</span>
    <div style="text-align:center">
      <div class="serif" style="font-size:max(9px,calc(24*var(--px)));font-weight:700">${esc(c.title)}</div>
      <div style="font-size:max(7px,calc(9*var(--px)));font-weight:700;letter-spacing:calc(3*var(--px));color:${TAN};margin-top:calc(2*var(--px))">${date}</div>
    </div>
    ${c.mesh_logo ? `<img src="${esc(c.mesh_logo)}" style="height:calc(22*var(--px));max-width:calc(80*var(--px));object-fit:contain;opacity:.85">` : `<span style="width:calc(80*var(--px))"></span>`}
  </div>
  <div style="width:100%;height:2px;background:${INK};margin-top:calc(10*var(--px))"></div>
  <div style="display:flex;justify-content:space-around;align-items:center;margin-top:calc(14*var(--px))">
    <div style="text-align:center;cursor:pointer" data-ent="sensor.${esc(c.wan_monitor)}_status">
      <div class="serif" style="font-size:max(9px,calc(56*var(--px)));font-weight:900;line-height:1">${uptimeStr}<span style="font-size:max(9px,calc(24*var(--px)))">%</span></div>
      <div style="font-size:max(7px,calc(9.5*var(--px)));font-weight:700;letter-spacing:calc(1.5*var(--px));color:${BROWN};margin-top:calc(4*var(--px))">UPTIME ${windowStr} · ${esc(lostStr).toUpperCase()}</div>
    </div>
    <div style="width:1px;height:calc(62*var(--px));background:${DOT}"></div>
    <div style="text-align:center;cursor:pointer" data-ent="sensor.${esc(c.wan_monitor)}_status">
      <div class="serif" style="font-size:max(9px,calc(56*var(--px)));font-weight:900;line-height:1">${streakStr}</div>
      <div style="font-size:max(7px,calc(9.5*var(--px)));font-weight:700;letter-spacing:calc(1.5*var(--px));color:${BROWN};margin-top:calc(4*var(--px))">DAYS SINCE LAST INCIDENT</div>
    </div>
  </div>
  <div style="background:${connected || unreported ? INK : TERRA};color:${PAPER};border-radius:calc(10*var(--px));display:flex;justify-content:space-around;align-items:center;padding:calc(9*var(--px)) 0;margin-top:calc(14*var(--px))">
    ${unreported ? `<span class="serif" style="font-size:max(9px,calc(18*var(--px)));font-weight:900;letter-spacing:2px">THE WIRE, UNREPORTED</span>` : connected ? `
    <span class="serif" data-ent="sensor.${esc(c.prefix)}_download_speed" style="cursor:pointer;font-size:max(9px,calc(22*var(--px)));font-weight:900">↓ ${down != null ? down.toLocaleString(undefined, {maximumFractionDigits: 0}) : "—"} <span style="font-size:max(9px,calc(11*var(--px)));font-weight:600;opacity:.7">Mbps</span></span>
    <span style="width:1px;height:calc(24*var(--px));background:rgba(243,231,211,.3)"></span>
    <span class="serif" data-ent="sensor.${esc(c.prefix)}_upload_speed" style="cursor:pointer;font-size:max(9px,calc(22*var(--px)));font-weight:900">↑ ${up != null ? up.toLocaleString(undefined, {maximumFractionDigits: 0}) : "—"} <span style="font-size:max(9px,calc(11*var(--px)));font-weight:600;opacity:.7">Mbps</span></span>
    ${lteChip}` : `<span class="serif" style="font-size:max(9px,calc(18*var(--px)));font-weight:900;letter-spacing:2px">✖ THE WIRE IS DOWN${backupActive?.state === "on" ? " — LTE CARRYING THE HOUSE" : ""}</span>`}
  </div>
  <div class="cols" style="display:grid;grid-template-columns:1fr 1px 1fr;gap:0 calc(18*var(--px));margin-top:calc(14*var(--px))">
    <div>
      <div class="sect">THE REGISTER</div>
      ${regRows}
    </div>
    <div class="coldiv" style="background:${DOT}"></div>
    <div>
      <div class="sect">THE MESH</div>
      ${meshRows || `<div class="row"><span class="k">discovering…</span></div>`}
    </div>
  </div>
  ${deps.length ? `
  <div style="margin-top:calc(12*var(--px))">
    <div class="sect">DISTANT DEPENDENCIES <span style="float:right;letter-spacing:calc(1*var(--px))">NOT THE WIRE'S FAULT</span></div>
    <div style="display:flex;justify-content:space-between;padding-top:calc(8*var(--px))">${depStrip}</div>
  </div>` : ""}
</div></div>`;

    this.shadowRoot.querySelectorAll("[data-ent]").forEach((el) => {
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const t = ev.target.closest("[data-ent]");
        this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: t.dataset.ent }, bubbles: true, composed: true }));
      });
    });
    this._unpin(reserve);
    if (loaded) setTimeout(() => this._remember(), 60);
  }

  // WebKit clamps the scroll position the instant a card's old content is removed for a
  // re-render (before the new content is laid out) — on a phone at the bottom of the page
  // that scrolls it up by the card's height. Pin the host at its current height across the swap.
  _pin() { try { const h = Math.round(this.getBoundingClientRect().height); if (h > 0) this.style.minHeight = Math.max(h, parseFloat(this.style.minHeight) || 0) + "px"; } catch (e) { /* not in a document */ } }
  _unpin(reserve) { setTimeout(() => { this.style.minHeight = reserve ? reserve + "px" : ""; }, 0); }

  // Height memory (see almanac-weather-card): remember the rendered height per device and
  // reserve it on the next load until registry + history are back.
  _hkey() { return "nlc-h:" + (this._config.prefix || ""); }
  _reserve() { try { const v = parseInt(localStorage.getItem(this._hkey()), 10); return v > 40 ? v : 0; } catch (e) { return 0; } }
  _remember() { try { const h = Math.round(this.getBoundingClientRect().height); if (h > 40) localStorage.setItem(this._hkey(), String(h)); } catch (e) { /* storage unavailable */ } }

  getCardSize() { return 7; }
}

// One Google Fonts link shared by every Homestead Times card (same id, same weight set), injected once.
if (!document.getElementById("homestead-times-font")) {
  const l = document.createElement("link");
  l.id = "homestead-times-font"; l.rel = "stylesheet";
  l.href = "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;0,9..144,700;0,9..144,900;1,9..144,400&family=Archivo:wght@400;500;600;700&display=swap";
  document.head.appendChild(l);
}

customElements.define("network-ledger-card", NetworkLedgerCard);
console.info(`%c NETWORK-LEDGER-CARD %c ${NLC_VERSION} `, "background:#3a2d1f;color:#f3e7d3;font-weight:700", "background:#c65f38;color:#fff;font-weight:700");
window.customCards = window.customCards || [];
window.customCards.push({
  type: "network-ledger-card",
  name: "Network Ledger Card",
  description: "Editorial almanac-style internet health panel: ISP uptime and incident streak from Uptime Kuma history, eero mesh with per-model glyphs, latency post, cloud-dependency strip.",
  preview: true,
  documentationURL: "https://github.com/LoneWolf345/network-ledger-card",
});
