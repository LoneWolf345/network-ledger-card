# Network Ledger Card

An editorial, almanac-style internet & network health panel for Home Assistant — a companion to the [Almanac Weather Card](https://github.com/LoneWolf345/almanac-weather-card). Sand paper, serif figures, dotted-leader ledger rows.

<img src="docs/network-ledger.png" width="420" alt="The Network Ledger card showing live uptime, speeds, register, mesh, and dependency rows">

*A live card — real uptime from recorded history, eero speeds and mesh, Uptime Kuma latency and dependency checks.*

## What it shows

- **Uptime & incident streak** — twin lead figures computed **live from Home Assistant's recorded history** of an Uptime Kuma WAN monitor. Honest by design: the fine print shows the actual minutes lost and the real measurement window; no fabricated nines.
- **Speeds on the ink band** — the eero network's own modem-side speed test (↓/↑ Mbps). If the WAN is down the band turns terracotta and says so. If the eero status sensor is merely `unavailable`/`unknown` (HA restart, integration reload, cloud hiccup) the band stays ink and reads **THE WIRE, UNREPORTED** — never a false outage.
- **Unfiled, not down** — the same rule holds everywhere: a latency, dependency or profile sensor that is `unavailable`/`unknown` prints a tan "— unfiled" instead of "✖ down" or "✓ active", and a mesh node with no status reading gets a tan dot. Only real states (`disconnected`, `down`, `pending`, `paused`…) read as faults.
- **LTE backup chip** — appears **only when your eero network has backup internet**; shows STANDBY or CARRYING THE HOUSE.
- **The Register** — data drawn today / month to date, total devices, round-trip latency rows, and optional per-person eero profile rows (✓ active / ✖ paused).
- **The Mesh** — eero nodes **auto-discovered** from the entity/device registries, each drawn with **eero's official device mark** for its model (PoE Gateway, Outdoor 7, PoE 6/7 ceiling units; other models get a hand-drawn ink pebble), the model printed in agate after the name (Garage PoE 6, Backyard Outdoor 7), a green/terracotta status dot and the client count; the gateway is pinned to the top, the rest sort by clients; two nodes that share a room name (HA suffixes the second `_2`) both appear.
- **Distant Dependencies** — cloud services you rely on (Nabu Casa, Teslemetry, Anthropic…), deliberately separated: "not the wire's fault."
- **Tap anything** for its more-info/history dialog. Fully responsive (container queries; columns stack under 380px).

## Requirements

- [eero integration](https://github.com/schmittx/home-assistant-eero) (HACS) for network/mesh/usage entities.
- [Uptime Kuma](https://github.com/louislam/uptime-kuma) (e.g. the Home Assistant add-on) + the core **Uptime Kuma** integration for latency/status sensors.

## Installation (HACS)

1. HACS → Custom repositories → add this repo, category **Dashboard**
2. Install **Network Ledger Card**
3. Add to a dashboard:

```yaml
type: custom:network-ledger-card
prefix: robbins_dr              # your eero network's entity prefix
isp_name: Cox                   # text mark, or use isp_logo
isp_logo: /local/network-ledger/cox-logo.png   # optional image
wan_monitor: cox_first_hop      # Kuma monitor slug used for uptime history
latency:
  - { label: "Cox's door", monitor: cox_first_hop }
  - { label: "Wider internet", monitor: google_dns }
  - { label: "Backyard eero", entity: sensor.backyard_eero_rtt_avg, status_entity: binary_sensor.backyard_eero_reachable }  # any ms sensor, e.g. the core ping integration
dependencies:
  - { label: "Nabu Casa", monitor: nabu_casa_remote }
  - { label: "Teslemetry", monitor: teslemetry_api }
  - { label: "Anthropic", monitor: anthropic_api }
profiles:
  - { name: "James's Devices", entity: switch.james_devices_paused }
  - { name: "Henry's Devices", entity: switch.henrys_devices_paused }
```

| Option | Default | Description |
|---|---|---|
| `prefix` | *(required)* | eero network entity prefix (`sensor.<prefix>_status` etc.) |
| `title` | `The Network Ledger` | Masthead title |
| `isp_name` / `isp_logo` | `ISP` / — | Text or image mark for your provider |
| `wan_monitor` | — | Kuma monitor slug; drives uptime, streak, and the down banner |
| `latency` | `[]` | Register rows, up to three. `{label, monitor}` reads a Kuma pair; `{label, entity, status_entity?}` reads any millisecond sensor plus an optional up/on/connected status entity (e.g. the core **Ping** integration pointed at a wireless mesh node, which isolates the Wi-Fi backhaul from the ISP) |
| `dependencies` | `[]` | `{label, monitor}` chips for the dependency strip |
| `profiles` | `[]` | `{name, entity}` eero profile pause switches; `name` is shown exactly as written |
| `history_days` | `30` | History window requested (bounded by your recorder retention) |
| `router_uptime_entity` | `sensor.eero_uptime` | Router uptime sensor (row hidden if the entity doesn't exist) |
| `backup_active_entity` | `binary_sensor.internet_backup_active` | LTE-backup-active binary sensor |
| `mesh_logo` | eero brand logo | Masthead-right image; set `""` to hide it |
| `column_rule` | `false` | Draw a 1px newspaper column rule in the gutter to the card's left (color `--almanac-column-rule`, offset `--almanac-gutter`) |

## Theming hooks (newspaper mode)

| Variable | Default | Effect |
|---|---|---|
| `--almanac-paper` | `#f3e7d3` | Card background — set `transparent` to let a paper-toned page show through |
| `--almanac-column-rule` | `#2b2118` | Color of the `column_rule` line (`--almanac-gutter` sets its offset, default 16px) |

Pairs with the [Almanac Weather Card](https://github.com/LoneWolf345/almanac-weather-card) on a shared newspaper-style dashboard.

## Versioning

Home Assistant CalVer: `YYYY.M.PATCH`. The running version is the `NLC_VERSION` constant at the top of the card and is printed to the browser console when the resource loads.

## Development

`node smoke.mjs` runs a dependency-free harness against a stubbed DOM: it checks the uptime and streak maths from fixture history, the three-state band (connected / down / unreported), unfiled rows, escaping of hostile entity names and re-render dedupe.
