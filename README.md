<p align="center">
  <img src="assets/logo.svg" width="120" alt="Yanzhen logo">
</p>

# Yanzhen (雁阵)

[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-%3E%3D3.9-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Status](https://img.shields.io/badge/status-v0.1.0--preview-yellow.svg)](CHANGELOG.md)
[![PRs](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

> An edge breaker relay for small sites under traffic attack: Cloudflare Worker redirects visitors to a pre-hosted static page, notifies partner workers with a 32-byte signed signal, and never auto-disables the redirect rule.

**English** · [简体中文](README.zh-CN.md) · [Architecture](docs/ARCHITECTURE.md) · [Deploy](docs/DEPLOY.md) · [CLI](docs/CLI.md)

## Why Yanzhen

When a small site is flooded, the bandwidth is not always the first thing to die — the host's daily hit quota, CPU limit or entry-process limit goes first. Yanzhen moves the "receive" side to the edge:

- **6-byte origin report** — status, total requests, per-minute requests.
- **32-byte worker signal** — fixed layout, HMAC-SHA256 truncated to 8 bytes, supports arbitrary partner count with weights.
- **Sequential weighted fan-out** — send to partners one by one, in weight order, with a 2 s total budget.
- **Edge 302 via Single Redirects** — visitors never invoke the Worker once the rule is enabled.
- **Manual recovery** — only a human can delete the rule in the Cloudflare dashboard. The Worker has no auto-disable capability.
- **CLI node built in** — Python 3 stdlib only; detects Linux / Windows / Termux, pulls the display page from Worker config, starts a persistent local server, exposes it through a tunnel and registers with an auth key.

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

The display page content is part of the Worker config (`display`). The CLI fetches it from `/cli/config`, so the page shown by every CLI node is controlled centrally in the Worker.

## Quick start

### 1. Deploy the Worker

```bash
cd worker
cp wrangler.toml.example wrangler.toml   # fill in KV namespace id
wrangler kv namespace create YANZHEN_KV
wrangler kv key put --binding=YANZHEN_KV "yz:config" --path=config.example.json
wrangler secret put CF_API_TOKEN
wrangler secret put YANZHEN_AUTH_KEY
wrangler deploy
```

Then add a WAF custom rule: `/eb32/site` and `/eb32/peer` require `x-yz-key`, everything else gets 403 before reaching the Worker. See [docs/DEPLOY.md](docs/DEPLOY.md).

### 2. Run the CLI node

```bash
curl -L -o yanzhen-cli.zip https://github.com/silverbullet-liang/yanzhen/releases/latest/download/yanzhen-cli.zip
unzip yanzhen-cli.zip && cd yanzhen-cli
python3 yanzhen.py start --worker https://<your-worker>.workers.dev
```

On Windows use `yanzhen.cmd`; on Termux use `sh yanzhen.sh`. The first run asks you to read and type `AGREE` to the user agreement, privacy policy and disclaimer. See [docs/CLI.md](docs/CLI.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — signal layout, state machine, action table.
- [Deploy](docs/DEPLOY.md) — Worker, KV, WAF, Single Redirect setup.
- [CLI](docs/CLI.md) — install, persistence, tunnels, join, uninstall.
- [User Agreement](docs/USER_AGREEMENT.md) ([中文](docs/USER_AGREEMENT.zh-CN.md)) · [Privacy Policy](docs/PRIVACY_POLICY.md) ([中文](docs/PRIVACY_POLICY.zh-CN.md)) · [Disclaimer](docs/DISCLAIMER.md) ([中文](docs/DISCLAIMER.zh-CN.md))
- [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

## Security notes

- This is defensive traffic absorption and evidence logging, not hack-back. Do not use it to attack anyone.
- The Worker never disables the redirect rule automatically. Recovery is manual by design.
- Source IPs, database addresses and host credentials must never be published in incident write-ups.
- Legal documents in `docs/` are templates and must be reviewed by qualified counsel before production use.

## Community

- Site: https://kimi-game-rank.de5.net
- Repository: https://github.com/silverbullet-liang/yanzhen

## License

AGPL-3.0-only. See [LICENSE](LICENSE).
