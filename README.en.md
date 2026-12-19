# dsh-connect-qoder

Connect Qoder (Lingma CN / Global) models to DeepSeek Harness, with a multi-account pool, daily check-in, credit readouts and model management.

[中文](README.md) · [Changelog](CHANGELOG.md) · [PAT guide](docs/PAT.md) · [Privacy](docs/PRIVACY.md) · [Issues](https://github.com/jiajie-dev/dsh-connect-qoder/issues)

<img src="docs/assets/dsh-connect-qoder-usage-card.png" width="640" alt="Qoder plugin UI (earlier version): CN / Global tabs, account pool, check-in and model management" />

> The screenshot above shows an earlier version. Configuration is now embedded in the plugin detail page (dark theme), under the CN / Global tabs, instead of an expanded card in the plugin list.

## Features

- Separate CN / Global tabs; each region lists models only after a PAT is configured.
- Multi-PAT account pool: rank by availability, soon-to-expire credits and manual order; fail over on errors, and test or check in each account.
- Credits and campaigns: show balance and soon-to-expire hints (no exact expiry time); quote campaigns as-is and keep exclusive credit packages separate.
- Model management: refresh the catalog, toggle models, inspect multiplier / context / reasoning tiers and run per-model probes.
- Local security: the PAT stays on this machine; outbound requests use a local shim and cosy sessions, never pi-ai.

## Install

This repository's version is not published to npm yet. Install it from this repository:

```bash
git clone https://github.com/jiajie-dev/dsh-connect-qoder.git
cd dsh-connect-qoder
pnpm install
pnpm run check
dsh plugin --profile desktop add .
```

Restart DSH, open **Plugins** in the main window's left sidebar, and open Qoder under **Installed**. Its configuration appears directly below the description: add a PAT in the CN / Global tab, then refresh models from Qoder.
The installed package is `@jiajie-dev/dsh-connect-qoder`; the DSH settings namespace and routes remain `dsh-connect-qoder`, so existing configuration is preserved.

## Configuration notes

- PAT: use `QODERCN_PERSONAL_ACCESS_TOKEN` for CN and `QODER_PERSONAL_ACCESS_TOKEN` for Global; the value saved on the plugin detail page wins. See [docs/PAT.md](docs/PAT.md).
- Account pool: when enabled, availability, soon-to-expire credits and manual order decide the serving account; failures move to the next account. Check-in and tests are manual and do nothing when the pool is empty.
- Auto check-in: `autoCheckin` is off by default; on the 10:00 window it reads the campaign status (claimStatus / reads the campaign status) before claiming, and writes progress to `.qoder-auto-checkin.<region>.json` (issue #36).
- Window timestamps: the check-in window is written to the `windows` field of `.qoder-pool.<region>.json` and survives restarts.
- Retry budget: `regions.<region>.retry` uses `maxRetries`, `initialDelayMs` and `maxDelayMs`; `queueWaitMs: 0 = off`. On upstream queueing the plugin waits once for the declared delay before retrying (issue #29).
- Two queue states: `serviceAvailable: true` means waiting in line and switching accounts can help; `serviceAvailable: false` means the upstream service is refusing requests and switching accounts does not help.
- Quota: plan expiry (`planExpiresAtMs`) is not credit-package / credit package expiry; ranking only considers expiring credit packages (issue #31).
- Cooldown: when upstream gives no recovery time, the state is `unknown-cooldown` and the plugin retries every 30 min (issue #32).

## Diagnostics

```bash
cd ~/.dsh/profiles/desktop
pnpm exec dsh-connect-qoder doctor
pnpm exec dsh-connect-qoder status
```

`doctor` is fully local; `status` reads the upstream model catalog and usage, so it needs a PAT.

## Notes

- For personal study and research only; use it in line with Qoder's terms of service.
- Screenshots and docs use fake data; see [docs/PRIVACY.md](docs/PRIVACY.md).
- Credits and third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- MIT © LaoDing; see [LICENSE](LICENSE).
