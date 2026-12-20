# Worker deployment

## 1. Prerequisites

- A Cloudflare zone you control.
- Node.js 18+ and Wrangler (`npm i -g wrangler` or `npx wrangler`).
- A Cloudflare API token with **Zone → Rulesets → Edit** permission (limited to the target zone).

## 2. Create KV and deploy

```bash
cd worker
wrangler kv namespace create YANZHEN_KV
cp wrangler.toml.example wrangler.toml   # paste the KV id
```

Put your config into KV key `yz:config`:

```bash
wrangler kv key put --binding=YANZHEN_KV "yz:config" --path=config.example.json
```

Set secrets:

```bash
wrangler secret put CF_API_TOKEN
wrangler secret put YANZHEN_AUTH_KEY
```

Deploy:

```bash
wrangler deploy
```

Bind Worker routes to `/eb32/site` and `/eb32/peer` in the Worker settings (or via `routes` in `wrangler.toml`).

## 3. Config fields

Required:

- `sites`: array of `{ id, secret }` — origin report credentials. `id` is uint16.
- `partners`: array of `{ url, weight, type? }` — HTTPS partner Worker URLs. `weight` 1–1000, `0` disables. `type` is `html | dynamic-server | cli`.
- `mirrors`: at least two HTTPS URLs; `mirrors[0]` is written into the redirect rule when enabled.
- `redirect_rule_id`: `"<zone_id>/<ruleset_id>/<rule_id>"` of the pre-created Single Redirect rule.
- `network_secret`: shared secret for partner Workers (also used as HMAC key).
- `display`: content served by CLI nodes: `{ title, subtitle, body, theme, links[], html }`. If `html` is non-empty it is served verbatim; otherwise a simple page is generated. This merges the "server display content" into Worker config.

Optional:

- `auth_keys`: array of CLI registration keys (or use `YANZHEN_AUTH_KEY` secret).
- `actions`: map of event_type string → action array (`log`, `enable_redirect`, `noop`, `webhook`).
- `webhook_url`: HTTPS endpoint for the `webhook` action.

## 4. WAF rules

Create custom rules in the target zone (adapt header names to your config):

1. Block `/eb32/site` when header `x-yz-key` is missing or wrong.
2. Block `/eb32/peer` when header `x-yz-key` is missing or wrong.
3. Block non-POST requests to both paths.

Example expression (verify with Cloudflare Rules Simulator before saving):

```text
(http.request.uri.path eq "/eb32/site" and not any(http.request.headers["x-yz-key"][*] eq "<network_secret>"))
```

WAF only does coarse filtering. Site id and node whitelist checks happen inside the Worker.

## 5. Single Redirect rule

Create a Single Redirect rule in the zone matching all paths, 302 to `mirrors[0]`, and **keep it disabled**. The Worker enables it via the Rulesets API when it receives status `0x02` or `0x03`, and updates the target URL.

- The Worker never disables it. Recovery is manual: delete the rule in the Cloudflare dashboard.
- After manual deletion, the origin may send status `0x00` to sync state; the Worker does not call the disable API.
- The Worker cannot detect whether the rule was manually deleted.

## 6. Smoke test

```bash
curl https://<worker-host>/cli/ping
curl https://<worker-host>/cli/config
```

Then send a test report with the site key and a 6-byte body:

```bash
printf '\x02\x00\x01\x00\x3c' > /tmp/report.bin   # status=2, total=256, per_min=60
curl -X POST https://<worker-host>/eb32/site \
  -H "x-yz-site-id: 1001" -H "x-yz-key: <site-secret>" \
  --data-binary @/tmp/report.bin
```

## 7. CLI registration

Set `YANZHEN_AUTH_KEY` (or add `auth_keys`) and give the key to CLI users. The CLI posts to `/cli/join` with its public URL; the Worker stores a node in KV and the dispatcher includes it in the partner list (weight 1 by default).
