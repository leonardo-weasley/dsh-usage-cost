# dsh-usage-cost

A DeepSeek Harness (DSH) plugin that adds a **Used quota** section to the Token usage popover (estimated session cost split by model, plus the current model's four prices) and a **Usage prices** page in the sidebar with a spend dashboard and a price table. Everything stays on this machine; the plugin makes no external network calls.

[中文](README.md) · [GitHub repository](https://github.com/leonardo-weasley/dsh-usage-cost)

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.1-4D6BFE.svg)](https://github.com/deepseek-ai/deepseek-harness)

## Features

- **Used quota in the chat popover**: estimated cost for this session split by model, and the current model's Input / Output / Cache Read / Cache Write prices in US$ per 1M tokens. It still opens when "Performance & usage" is set to Compact.
- **Usage prices page in the sidebar**:
  - Spend dashboard: all-time total, range picker (today / yesterday / last 7 days / last 30 days / this month / last month / custom), range spend, API requests, and tokens.
  - Cumulative spend chart: actual spend in green; the dashed yellow tail is a linear forecast to the end of the range. Hovering shows the bucket's amount and cumulative value; the forecast tail is hoverable too; a long leading stretch of zero spend is compressed.
  - Usage details: per-model requests, uncached input, cache read, cache write, output, and cost for the selected range, sortable by cost.
  - Price table: edit in place and save, add or delete models, or paste one JSON table to merge several models at once.
- **Fast reopening**: per-session request samples are cached locally; running sessions are read from memory. The panel paints the previous result first and refreshes in the background.
- **Price rules**: up to 10 decimals, non-negative; invalid or negative values become 0.

## Requirements

- Tested on DeepSeek Harness `0.3.0-rc.1`.
- A DSH profile with the plugin system (Desktop or a web profile).

## Installation

Install straight from GitHub:

```bash
dsh plugin --profile <profile> add github:leonardo-weasley/dsh-usage-cost
```

Local development install:

```bash
git clone https://github.com/leonardo-weasley/dsh-usage-cost
dsh plugin --profile <profile> add ./dsh-usage-cost
```

(The second command runs from the parent of the cloned `dsh-usage-cost` directory.)

After installing, confirm `usage-cost` is enabled in Plugins and restart / refresh DSH. Then:

- the Token usage pill below the composer gains a **Used quota** section;
- a **Usage prices** entry appears in the left sidebar.

> Desktop manages its profile itself; the Plugins page also installs a local directory or package.

## Usage

- **Prices**: open **Usage prices** in the sidebar and edit the four prices (US$ per 1M tokens) in **模型价格**. Keys may be `model` or `provider/model`.
- **Dashboard**: the management page opens with the spend dashboard on top; **用量详情** opens the per-model table.
- **Chat popover**: open the Token usage pill to see the Used quota section.

### Price import format

```json
{
  "deepseek-chat": { "input": 0.27, "output": 1.1, "cacheRead": 0.07, "cacheWrite": 0.27 },
  "opencode/claude-sonnet-4": { "input": 3, "output": 15, "cacheRead": 0.3, "cacheWrite": 3.75 }
}
```

Fields may be omitted (counted as 0).

## Data and privacy

- `$DSH_HOME/usage-cost/prices.json`: the price table (`DSH_HOME` defaults to `~/.dsh`).
- `$DSH_HOME/usage-cost/usage-samples.json`: cached request samples extracted from local session logs (time, provider/model, token buckets), with no message text, used to speed up the dashboard.
- The plugin reads only local session logs and the local price table. It calls no external APIs and uploads nothing.
- A corrupt price table is preserved first as `prices.json.<reason>-<timestamp>` and then rebuilt.

## Calculation notes

- Token counts come from the provider-reported usage in session logs, the same source as DSH's own Token usage statistics.
- Usage is attributed by provider/model and priced with that model's table entry. Unpriced models show `—` and are excluded from the total.
- **This is an estimate, not a bill**: tiered rates, discounts, and per-image charges are not modelled.
- The pill is hidden until a session has produced token usage.

## Custom icon

The sidebar entry's default icon is an inline SVG data URI (a coin with a dollar sign) in `client.js`, with three variants:

- `ICON_MONO_LIGHT` — light theme (default `#202124`)
- `ICON_MONO_DARK` — dark theme (default `#ffffff`)
- `ICON_COLOR` — hover (default `#3b82f6`)

To use your own icon, search `client.js` for `iconUri`:

- Replace the `<svg>` markup inside `iconUri` (currently a coin), or replace the three `ICON_*` constants with your own image source, such as `data:image/png;base64,...` or `data:image/svg+xml,...`.
- The rendered size follows `.uc-nav` (16px) and DSH's sidebar.
- To also show an icon in the Plugins page, put an icon file at the package root, set a top-level `"icon": "./icon.svg"` in `package.json` (or export `"./icon": "./icon.svg"`), and add it to `files`.
- Icons are bundled locally; nothing is fetched at runtime.

## Development

- `index.js`: Host side (price table, per-session usage, dashboard aggregation and cache).
- `client.js`: client side (React; no build step).
- `docs/DETAIL.md`: detailed behavior notes (Chinese and English).
- After editing, reload the plugin (or reinstall / restart DSH) and refresh the page.

## License

MIT, see [LICENSE](LICENSE).
