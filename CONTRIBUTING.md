# Contributing

Keep changes focused and describe the problem, consequence, fix, scope and verification in the pull request.
Follow [the design](docs/design.md) and use strict ESM, TypeScript and pnpm conventions from [package.json](package.json).
Keep domain data as JSON and encode TOON only at the CLI boundary.
Validate external data once, reject unknown command input, and use precise names.
Do not add arbitrary HTTP, free origins, credential flags or write-policy bypasses.
Do not refactor adjacent code or hand-edit generated artifacts or changelogs.

## Layout and boundaries

`src/catalogue.ts` owns executable commands and generated command documentation.
`src/profiles.ts` owns strict profile selection and SecretRefs; `src/private-file.ts` owns file read security.
`docs/design.md` owns security invariants and planned slices.
`inventory/specs.json` pins the vendor PDF URL and byte hash; the PDF is not redistributed.
The planned inventory never enables execution.
Only the seven public region gateways are allowed; never introduce a free origin or arbitrary HTTP.
Secrets never enter argv or output, and tokens belong only in memory.
Writes must require operation scope, preview, exact confirmation and durable redacted intent; forced read-only always wins.
`scripts/isolated.ts` isolates HOME, XDG directories and agent configuration for tests.

## Verification

Use Node.js 24 or later and pnpm through Corepack for development.
Install dependencies with `corepack pnpm install --frozen-lockfile --ignore-scripts`, then run these checks before review:

```sh
corepack pnpm run build
corepack pnpm run lint
corepack pnpm test
corepack pnpm run spec:check
corepack pnpm run docs:check
corepack pnpm run identifiers:check
```

Automated checks must work offline with synthetic data, the network-deny guard and isolated HOME/XDG/agent directories.
The test command builds, typechecks and runs the full suite with the network-deny guard.
`corepack pnpm run test:selective` first installs dependencies from the lockfile with `corepack pnpm run deps`, then runs lint, the full suite and the spec, docs and identifier checks.
The full suite is short, so no selection map is kept.
Write and review tests by the bstack verification skill.
Repeat tests that touch async work or I/O after fixing failures.
Never use a live tenant, customer identifiers or real credentials.
Hosted pull-request test CI is deliberately absent.
The maintainer's merge gate runs `corepack pnpm run test:selective` and an independent review before merge.

After catalogue changes, build and run `docs:generate`, then `docs:check`.
After an explicit PDF review, update the source pin and design ledger, run `spec:generate`, then `node scripts/specs.ts --check --pdf <local-path>`.
Tenable commits its JSON specification snapshots; this project does not commit the Check Point PDF because redistribution permission has not been established.
The default specification check verifies local provenance and generated inventory without fetching the PDF.

## Public repository hygiene

Never commit secrets, authorization headers, tenant responses, customer identifiers, private paths or internal infrastructure details.
Use synthetic examples and page-cited public API facts.
Run the identifier guard and review the staged diff before committing.
Keep process notes outside git, each full Markdown sentence on its own line, and use plain dashes.
Do not add agent co-author trailers automatically.

## Releases

The package version, release manifest, changelog and tags record released versions.
Release-please prepares subsequent versions from conventional commits without a one-time `release-as` override.
The only hosted workflow is `release-please.yml`; pull-request test workflows are deliberately absent.
Release publication only installs, builds, packs and publishes the tarball with npm OIDC trusted publishing and provenance.
It runs no lint, tests or metadata checks, so the merge gate above is the only verification of a released commit.
No npm publishing token is used.
Do not hand-edit the changelog or generated release artifacts.
