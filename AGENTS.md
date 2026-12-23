# Agent rules

Use Node.js 24 or later and pnpm through Corepack.
Setup, the check commands, test environment, public repository hygiene and release rules are in [CONTRIBUTING.md](CONTRIBUTING.md).
Run `corepack pnpm test` for the full suite and `corepack pnpm run test:selective` for lint, the suite and the spec, docs and identifier checks.
Layout, security boundaries and write safeguards are in [CONTRIBUTING.md](CONTRIBUTING.md#layout-and-boundaries) and [docs/design.md](docs/design.md).
Never add free origins, arbitrary HTTP, secrets in argv or output, or write-policy bypasses.
Never hand-edit generated files or changelogs; regenerate them with the scripts.
Never use live tenants, tenant identifiers, credentials, customer domains or internal hosts in code, fixtures, docs or pull requests.
Do not add hosted checks for pull requests or pushes, and keep the checks that gate release publication in `release-please.yml`.
Read the canonical test-quality rules in the verification skill.
Follow the bstack Non-negotiables in /bstack-mode.
Keep each full Markdown sentence on its own line and use plain dashes.
