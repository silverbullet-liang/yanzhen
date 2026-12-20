# Changelog

## v0.1.1 — 2026-12-20

- License changed from AGPL-3.0 to MIT.
- README refresh (EN/ZH): banner, dynamic badges, use cases, keywords and star call-to-action.
- CLI distribution zip updated with bilingual legal docs and LICENSE.

## v0.1.0 — 2026-12-20

Initial preview.

- Worker: 6-byte origin report, 32-byte v3 signal codec with HMAC, sequential weighted dispatch, WAF-friendly routes, KV state/log, Single Redirect enable only, action dispatcher.
- Config: `sites`, `partners` (any count, weights, node types), `mirrors`, `redirect_rule_id` (`zone/ruleset/rule`), `display` page content served to CLI nodes.
- CLI: Python 3 stdlib only; consent gate; Linux/Windows/Termux detection; config fetch; local static server; cloudflared/ngrok tunnel detection with manual fallback; auth-key join; persistence helpers; aggregate reporting.
- Docs: README (EN/ZH), architecture, deploy, CLI guide, user agreement, privacy policy, disclaimer.
- Tests: Node codec/config tests, Python CLI unit tests.
