<p align="center">
  <img src="assets/banner.svg" alt="Yanzhen banner" width="100%">
</p>

# Yanzhen · 雁阵

[![Release](https://img.shields.io/github/v/release/silverbullet-liang/yanzhen?label=release&color=007AFF)](https://github.com/silverbullet-liang/yanzhen/releases/latest)
[![License](https://img.shields.io/github/license/silverbullet-liang/yanzhen?color=blue)](LICENSE)
[![Stars](https://img.shields.io/github/stars/silverbullet-liang/yanzhen?style=flat&color=yellow)](https://github.com/silverbullet-liang/yanzhen/stargazers)
[![Forks](https://img.shields.io/github/forks/silverbullet-liang/yanzhen?style=flat)](https://github.com/silverbullet-liang/yanzhen/forks)
[![Last commit](https://img.shields.io/github/last-commit/silverbullet-liang/yanzhen)](https://github.com/silverbullet-liang/yanzhen/commits/main)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-%3E%3D3.9-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![PRs](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

**English** · [简体中文](README.zh-CN.md) · [Architecture](docs/ARCHITECTURE.md) · [Deploy](docs/DEPLOY.md) · [CLI](docs/CLI.md)

> **For small sites under traffic attack:** Cloudflare Worker turns the edge into a breaker, redirects visitors to a pre-hosted static page, and notifies partner workers with a 32-byte signed signal. Recovery is manual by design.

## Why people star it

- **Stops the quota bleed, not just the bandwidth.** When a host's daily hit limit or entry-process quota is what dies first, the Worker simply stops sending requests to the origin.
- **Tiny protocol, easy to audit.** A 6-byte origin report and a 32-byte worker signal with HMAC-SHA256; no JSON payload between workers, no heavy dependencies.
- **Built for small operators.** One Worker + KV + a CLI you can run on Linux, Windows, or Termux.
- **Manual recovery guarantee.** The Worker can enable a Single Redirect rule but never disables it. A human must delete the rule in the Cloudflare dashboard.
- **Zero-dependency CLI.** Single Python 3 file using only the standard library; pulls the display page from Worker config so all nodes show the same page.

## What it does

- Receives a 6-byte origin report: status, total requests, per-minute requests.
- Sends 32-byte signals to any number of partner workers in weight order, sequentially with a 2 s budget.
- Uses Cloudflare Single Redirects for 302 at the rules layer, so visitors never invoke the Worker once enabled.
- Supports three node types: `html`, `dynamic-server`, `cli`.
- Ships a CLI that handles consent, OS detection, config fetch, local static server, tunnel detection (cloudflared/ngrok/manual), auth-key join, persistence and aggregate reporting.

## Quick start

### Deploy the Worker

```bash
cd worker
cp wrangler.toml.example wrangler.toml   # fill in your KV namespace id
wrangler kv namespace create YANZHEN_KV
wrangler kv key put --binding=YANZHEN_KV "yz:config" --path=config.example.json
wrangler secret put CF_API_TOKEN
wrangler secret put YANZHEN_AUTH_KEY
wrangler deploy
```

Then add a WAF custom rule so `/eb32/site` and `/eb32/peer` require `x-yz-key` and everything else is blocked before reaching the Worker. Full walkthrough: [docs/DEPLOY.md](docs/DEPLOY.md).

### Download and run the CLI

```bash
curl -L -o yanzhen-cli.zip https://github.com/silverbullet-liang/yanzhen/releases/latest/download/yanzhen-cli.zip
unzip yanzhen-cli.zip && cd yanzhen-cli
python3 yanzhen.py start --worker https://<your-worker>.workers.dev
```

Windows: `yanzhen.cmd`; Termux: `sh yanzhen.sh`. First run prints the legal summary and requires typing `AGREE`. Guide: [docs/CLI.md](docs/CLI.md).

## Architecture

```text
origin (6-byte report)
        │  x-yz-site-id + x-yz-key
        ▼
  Cloudflare WAF ──► Worker /eb32/site
                        │
                        ├─► Workers KV (state, seq, logs)
                        ├─► Single Redirect rule (enable only)
                        └─► partners (weight desc, sequential, 32-byte signal)
                                    │
                                    ▼
                            partner Worker /eb32/peer
                                    │
                                    └─► action table: log / enable_redirect / webhook / noop
```

Display content lives in Worker config under `display`; the CLI fetches it from `/cli/config`, so every CLI node serves the same page.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — signal layout, state machine, action table.
- [Deploy](docs/DEPLOY.md) — Worker, KV, WAF, Single Redirect setup.
- [CLI Guide](docs/CLI.md) — consent, persistence, tunnels, join, uninstall.
- [User Agreement](docs/USER_AGREEMENT.md) ([中文](docs/USER_AGREEMENT.zh-CN.md))
- [Privacy Policy](docs/PRIVACY_POLICY.md) ([中文](docs/PRIVACY_POLICY.zh-CN.md))
- [Disclaimer](docs/DISCLAIMER.md) ([中文](docs/DISCLAIMER.zh-CN.md))
- [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

## Who it is for

- Personal sites on free hosting with daily hit/entry-process quotas.
- Small communities that want a static breaker page during an attack.
- Operators willing to run a lightweight node on a VPS, PC, or Termux device.
- Not for: attacking anyone, hack-back, open proxying, or bypassing lawful controls.

## Keywords

`Cloudflare Workers` · `DDoS mitigation` · `edge breaker` · `WAF` · `Single Redirects` · `Workers KV` · `self-hosted` · `Termux` · `Python CLI` · `edge security`

## Community

- Site: https://kimi-game-rank.de5.net
- Repository: https://github.com/silverbullet-liang/yanzhen
- If this saves your site someday, a star helps others find it.

## License

MIT. See [LICENSE](LICENSE).
