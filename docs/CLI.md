# CLI Guide

`yanzhen.py` is a single-file Python 3 program using only the standard library. It turns a Linux, Windows or Termux device into a Yanzhen CLI node.

## Download

- Release asset: `yanzhen-cli.zip` on the GitHub Releases page.
- Or use the source tree directly: `python3 cli/yanzhen.py`.

Wrappers:

- Linux / Termux: `sh yanzhen.sh ...` or `python3 yanzhen.py ...`
- Windows: `yanzhen.cmd ...`

## First run

```bash
python3 yanzhen.py start --worker https://<your-worker>.workers.dev
```

Optional flags:

- `--auth-key <key>` — registration key from the Worker operator.
- `--public-url https://...` — skip tunnel detection and use a known URL.
- `--port 8787` — local listen port (default 8787).
- `--no-service` — skip persistence installation.

Flow:

1. **Agreement** — prints a summary of the User Agreement, Privacy Policy and Disclaimer. Type `AGREE` to continue. Anything else exits. Consent, version and text hash are saved to `~/.yanzhen/consent.json`.
2. **OS detection** — reports `linux`, `windows` or `termux`.
3. **Worker ping** — checks `/cli/ping` and version compatibility.
4. **Config fetch** — gets `/cli/config`, including the Worker-configured `display` content (title, body, theme, links or raw HTML) and node limits. Saved to `~/.yanzhen/config.json`.
5. **Local server** — starts a Python HTTP server bound to `127.0.0.1:<port>`; `/health` returns JSON, everything else serves the display page.
6. **Public access** — tries providers in order: `cloudflared` quick tunnel, `ngrok`, then asks for a manual HTTPS URL. `frp` is supported by using a manual URL from your own frp setup.
7. **Join** — posts `{ auth_key, node_type: "cli", public_url, os, cli_version }` to `/cli/join`; stores `node_id` and node token in `~/.yanzhen/node.json`.
8. **Persistence** — Linux writes a `systemd --user` unit `yanzhen.service`; Windows writes a Startup `.bat`; Termux writes `~/.termux/boot/yanzhen.sh` and calls `termux-wake-lock` if available.
9. **Reporting** — posts aggregate counts every `report_interval_s` to `/cli/report` with the node token.

## Other commands

```bash
python3 yanzhen.py status      # show OS, config, node id, public URL
python3 yanzhen.py stop        # stop systemd unit or local pid
python3 yanzhen.py uninstall   # stop and remove local config/node files/service
```

## Risks you accept

The CLI node runs on your device and may be attacked. You should expect:

- abnormal battery drain, heat, CPU/memory load, device lag, crashes or data loss;
- bandwidth use and possible traffic charges;
- public IP exposure and scans;
- tunnel provider outages or policy changes;
- legal responsibility for how you use the node.

Read `docs/DISCLAIMER.md` before running. The node never executes arbitrary code from the Worker: Worker-side actions are limited to the fixed allowlist (`log`, `enable_redirect`, `noop`, `webhook`), and the CLI node itself only serves the Worker-configured static page and reports aggregate stats.

## Uninstall checklist

1. `python3 yanzhen.py uninstall`
2. Ask the Worker operator to remove the node from the partner list.
3. Remove the tunnel configuration (cloudflared / ngrok / frp) you created.
