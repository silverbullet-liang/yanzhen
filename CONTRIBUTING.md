# Contributing

Thanks for helping Yanzhen.

## Ground rules

- This project is defensive only. Do not add features that attack, retaliate, proxy arbitrary traffic, or auto-disable the redirect rule.
- Keep the Worker zero-dependency and the CLI Python-stdlib-only unless discussed first.
- Do not commit real secrets, zone ids, site secrets or auth keys.

## Development

```bash
node --test tests/worker.test.mjs
python3 -m unittest discover -s tests -p 'test_cli*.py' -v
```

## Pull requests

1. Keep the change focused.
2. Add or update tests for codec, config or CLI behavior.
3. Update docs when config fields or behavior change.
4. State clearly whether the change touches the manual-recovery guarantee.

## Security reports

Open a private report or a minimal issue with reproduction steps. Do not include third-party site data or real credentials.
