# Architecture

Yanzhen is Cloudflare-only by design: Cloudflare Worker, WAF custom rules, Single Redirects, Workers KV. The architecture is intentionally small so a personal site can deploy it without extra infrastructure.

## Components

1. **origin reporter** — a tiny function on the origin that sends a 6-byte POST to `/eb32/site` when its state changes. No heartbeat, no probe, no listener.
2. **WAF filter** — blocks requests to `/eb32/site` and `/eb32/peer` without the shared key header. Worker routes are bound only to these two paths.
3. **edge controller (Worker)** — verifies keys, writes KV state, sends 32-byte signals to partners in weight order, enables the pre-created Single Redirect rule.
4. **partner worker** — receives `/eb32/peer`, verifies HMAC and sequence, runs the configured action table.
5. **CLI node** — a Python 3 stdlib program that turns a device into a node. It pulls presentation config from Worker and serves the breaker page locally.

## 6-byte origin report

Big-endian, body only (site id and key are headers `x-yz-site-id`, `x-yz-key`):

| Offset | Size | Field | Meaning |
|---:|---:|---|---|
| 0 | 1 | status | `0x00` normal/recovered, `0x01` suspected, `0x02` likely attack, `0x03` breaker already tripped |
| 1 | 3 | total | uint24, cumulative requests in this round (max 16,777,215) |
| 4 | 2 | per_min | uint16, requests in the last minute (max 65,535) |

Status mapping:

| Report status | Signal event_type | Enable 302? |
|---|---|---|
| `0x00` normal/recovered | `0x02` breaker off | No (manual removal only) |
| `0x01` suspected | `0x04` warning | No |
| `0x02` likely attack | `0x01` breaker on | Yes |
| `0x03` breaker tripped | `0x01` breaker on | Yes |

`peak` in the 32-byte signal is maintained by the Worker as the maximum `per_min` seen in the current round. `seq` is assigned by the Worker.

## 32-byte worker signal (v3)

Big-endian, fixed layout:

| Offset | Size | Field |
|---:|---:|---|
| 0 | 1 | magic `0x4B` |
| 1 | 1 | version `0x03` |
| 2 | 1 | event_type (`0x01` breaker on, `0x02` off, `0x03` mirror fail, `0x04` warning) |
| 3 | 1 | key_id |
| 4 | 1 | flags (bit0 ack, bit1 urgent, bit2 last copy) |
| 5 | 2 | site_id uint16 |
| 7 | 3 | seq uint24 |
| 10 | 4 | timestamp uint32 Unix seconds |
| 14 | 1 | ttl uint8 (default 240) |
| 15 | 1 | mirror_set uint8 |
| 16 | 2 | shard_id uint16 (index in sorted partner list) |
| 18 | 3 | peak uint24 (requests/minute) |
| 21 | 3 | per_min uint24 (requests/minute) |
| 24 | 8 | HMAC-SHA256(key, bytes 0-23) truncated to 8 bytes |

## Dispatch

- Partners are sorted by `weight` descending (ties keep config order). `weight: 0` is skipped.
- Sending is sequential, not parallel. Each request has a 300 ms timeout; the whole round has a 2000 ms budget.
- If the budget is exhausted, lower-weight partners simply do not receive the signal. That is the intended meaning of weight in v0.1.0.
- `flags` bit2 is set on the final attempted partner in the sorted list.

## State machine and manual recovery

The Worker can **enable** a pre-created Single Redirect rule but never disables it. Even a `0x00` report only writes state and sends a signal. Recovery requires a human to delete the rule in the Cloudflare dashboard. The Worker cannot observe whether the rule was actually deleted; operations docs must state this explicitly.

## Action table

Default actions by signal `event_type`:

| event_type | default actions |
|---|---|
| `0x01` breaker on | `log`, `enable_redirect` |
| `0x02` breaker off | `log` |
| `0x03` mirror fail | `log` |
| `0x04` warning | `log` |

Allowed action names: `log`, `enable_redirect`, `noop`, `webhook`. No arbitrary code execution. `actions` can be overridden in config; unset means defaults.

## Node types

- `html` — static breaker page mirror only.
- `dynamic-server` — user-owned dynamic server.
- `cli` — the bundled CLI node (Linux / Windows / Termux).

Workers only dispatch actions allowed for the node type; types are not mixed.
