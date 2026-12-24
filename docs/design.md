# Design and delivery boundaries

[Credentials and transport](#credentials-and-transport) | [Safety](#read-write-and-download-safety) | [API coverage](#api-coverage-ledger) | [Slices](#slices-and-integration) | [Change recipe](#change-recipe-and-tests)

The v1 design covers the full Harmony Email & Collaboration API in twelve slices.
See the [API coverage ledger](#api-coverage-ledger) for shipped capabilities and commissioning deferrals by slice.
The executable catalogue is separate from the planned inventory; inventory metadata never enables dispatch.
The source is the [Email Security API Reference Guide, 23 October 2026](https://sc1.checkpoint.com/documents/Harmony_Email_and_Collaboration_API_Reference/CP_Check_Point_Email_Security_API_Reference_Guide.pdf).
`inventory/specs.json` pins its URL, SHA-256, byte length and page count.
Unlike Tenable's committed JSON specs, the vendor PDF stays outside git because redistribution permission is unconfirmed.
This inventory is a page-cited coverage ledger, not a generated OpenAPI schema or a claim of endpoint completeness inferred from PDF samples.
Default spec checks are offline; explicit `--pdf` verification checks supplied bytes.

## Credentials and transport

One strict profile contains `region`, `clientId`, a `clientSecret` SecretRef, optional `saas`, optional `scope`, `downloads` and `writes`.
`saas` defaults to `office365_emails`; `doctor`, `email search` and `event list` expose `--saas` as a per-call override.
Only the fixed seven-gateway region map is supported; profiles cannot supply an origin.
`src/private-file.ts` owns platform read security; configuration and secret source rules follow the AXI credential standard.
Config/profile precedence, strict env-profile completeness and private-file rules are documented in [configuration](configuration.md).
C1-C2 have no private writes or token persistence.
All resolved secret forms are registered for raw, JSON-escaped and URL-encoded output redaction before use, with percent escapes matched in any case.
The client secret, the JSON credential pair and the bearer token (bare and as `Bearer <token>`) of at least 8 characters are also registered in base64 and base64url form at each of the three byte offsets, plain, percent-encoded or JSON-escaped.
When a secret ends inside a base64 character, the match takes in that character and its padding.
Shorter values and the other strings of a token response are hidden in raw, JSON-escaped and URL-encoded form only.

C2 provides one closed HTTPS transport boundary with TLS verification, redirect refusal and a fresh `x-av-req-id` UUID per request.
The guide uses `POST /auth/external` with `clientId` and `accessKey` (the client secret), then Bearer authorization under `/app/hec-api/v1.0` (pages 8-10).
Tokens stay in memory and are never cached to disk; reads permit at most one token re-exchange per invocation after a 401.
Action requests never reauthenticate or retry, including on 401 or 429.
Token response shape and lifetime are undocumented; the owner will commission all slices together through Artium after the full build.
Only a pass/fail commissioning note may enter this public repository.
Automated tests never contact that tenant.
The provisional token field candidates and commissioning failure code are documented in [read transport](reads.md#doctor-and-transport).
Doctor performs one page of the default 24-hour entity search for the selected SaaS and discards the data.
The transport normalizes object/array response data and preserves scroll metadata for the read slices.
Auth, re-exchange, retries and delays share the [invocation budgets](reads.md#doctor-and-transport).
C3-C4 share bound continuation cursors and collection row limits for email search and event list in `src/reads.ts`.

## Read, write and download safety

Email reads decode schema-derived synthetic responses rather than copy inconsistent JSON samples.
Scroll cursors bind profile, client identity, origin, operation and selectors, including the original date window.
Search limits, page replay limitations, completion status and output previews are documented in [read guidance](reads.md#email-reads).
Exception requests are spaced at 1 request/second for Anti-Phishing and 10 requests/second otherwise.
Reads retry 429 at most twice, respecting `Retry-After`; writes never retry.

The API client's own permissions decide access, and profile settings only restrict, as described in [configuration](configuration.md#write-and-download-permissions).
The C6 write coordinator requires that no restriction refuses the operation, then preview, `--execute`, exact confirmation naming every target, and durable redacted intent before a single send.
`CHECKPOINT_AXI_READ_ONLY` overrides configured write permission.
The guide sets no maximum on `entityIds`, `eventIds` or `listItemIds` (pages 28-29, 42-43, 97-98), so there is no target count limit outside hosted runs.
With `CHECKPOINT_AXI_HOSTED=1` a write takes at most 20 targets, the maximum of release 0.1.6, because a hosting service's existing roles were granted under it.
The target list is capped at 64 KiB because `--ids` and `--confirm` each carry every target and Linux caps one argument at 128 KiB.
The guide's 18 November 2026 revision adds rate limits of 20 requests per second, 300 per minute, 1200 per 5 minutes and 10000 per hour (page 9).
Every session waits so that it never sends more than 20 requests in one second or 300 in one minute, honouring `Retry-After` within the 60-second budget.
The limits across separate runs cannot be tracked by one process, so callers pace repeated runs themselves.
The mutation request budget is three plus two per target plus spare requests for 429 retries, the larger of ten or one per five targets, and never less than 44.
It covers authentication, one re-exchange, an initial and a final read of every target and the single send, so about 140 targets fit in one run.
The gateway records the one fact that decides an ambiguous outcome, whether the mutating request was handed to the network.
A refused connection or failed TLS handshake during that send counts as handed over, so it stays `OUTCOME_UNKNOWN` rather than risking a false claim that nothing was sent.
Any failure before that point keeps its code, reports `outcome: NOT_SENT` and is journaled `NOT_SENT`.
Ambiguous outcomes report `OUTCOME_UNKNOWN` and are never replayed.
The guide documents no 401 or 403 answer for write routes, so an HTTP error to a write stays `OUTCOME_UNKNOWN` with its `vendorStatus` rather than a definite failure.
`inventory/commands.json` labels every command `read`, `write` or `local`, and each command's `--help` shows the same `effect`.
Entity/event actions return `accepted` and `taskId`, since execution is asynchronous.
Each write transport consumes a one-use coordinator authorization bound to the operation, targets, profile and region.
Before a send, the coordinator repeats the slice-specific state check described below and checks that the selected profile has not changed.
The API offers no conditional entity-action request, so this cannot prevent a concurrent server-side change after preflight.
The journal and its lock must be private regular files in a private directory; symlinks, hard-linked journals, insecure modes, an incomplete journal or an existing lock block execution.
POSIX files are created with mode 0600 and the directory with 0700.
On Windows, newly created files and the journal directory receive protected DACLs granting FullControl only to the current user, SYSTEM and Administrators; existing paths must already satisfy this policy.
Journal records contain only redacted metadata, never headers, message bodies, credentials or tokens.
The intent is synced before the final state check and send; POSIX directory entries are also synced for crash durability.
`src/writes.ts` owns these checks; `test/writes.test.ts` exercises ordering, unsafe journals, scope changes and ambiguous acknowledgements with synthetic data.
Operation names are `email.quarantine`, `email.restore`, `event.action.<name>` and `exception.<kind>.<create|update|remove|remove-items|clear>`.
Event action names must be validated against `availableEventActions`.
C7 validates each event's identity and available action on initial and final reads through the C6 coordinator, with exact operation `event.action.<name>` and the shared target list cap.
The event transport consumes a one-use authorization and sends `eventIds`, `eventActionName: [name]` and `eventActionParam: [""]` to the closed `/action/event` route (pages 42-45).
Acknowledgements must identify every requested event, its freshly read entity and a task ID; any ambiguous response becomes `OUTCOME_UNKNOWN` without replay.
No generic event no-op is inferred from action history or event state.
The guide contradicts itself on parameters: `availableEventActions` contains parameter objects and repeated `severityChange` names (pages 36-37), while `eventActionParam` is an array of strings (page 43).
Per the C7 decision, no parameter selector is added: nonempty parameter objects or repeated action names refuse `ENDPOINT_UNVERIFIED`, while event show preserves them for inspection.
Serialization and parameterized execution are deferred to live commissioning through Artium; name-only request behavior is also uncommissioned.
C8 creates, replaces and removes one Anti-Phishing allow/block or Spam allow exception through the same coordinator (pages 61-69, 75-82).
Private JSON input contains documented requestData fields directly, with a nonempty matching criterion and a boolean ignoringSpfCheck when supplied.
Create confirmation identifies the canonical payload SHA-256; update/remove confirmation identifies the exception ID.
Create preflight requires a complete bounded list to detect an identical rule; update/remove preflight validates one matching detail or an empty result.
An identical create/replacement or absent remove is a no-op; incomplete or malformed preflight fails closed.
The closed transport consumes one authorization and sends POST create, PUT replacement or bodyless POST remove, without retry or reauthentication.
Exception reads and sends share their family rate spacer.
C8 rechecks forced read-only, exact operation scope and profile identity after send pacing, immediately before the mutation request.
Revocation at that check aborts with the original scope/configuration error and records `NOT_SENT`; `test/exception-writes.test.ts` covers revocation during pacing for every C8 operation.
Only a successful response envelope is acknowledged as accepted; remove also accepts the documented envelope code 204.
No task ID or created exception ID is invented; reconcile with list/show after submission.
Live exception behavior remains uncommissioned until the owner tests all slices through Artium.
C9 sends documented anomaly create/remove and click-time create/single-item update/remove/remove-items requests through the C6 coordinator (pages 84-99).
The guide supplies no response schemas for these reads or acknowledgements, so C9 does not invent identities, existence checks or no-op detection.
Previews explicitly mark target state unverified; the coordinator's initial and final state callbacks retain that uncertainty without making an undocumented existence preflight.
All writes still require exact operation scope, explicit execution, confirmation of every caller-supplied target, durable redacted intent and a scope/configuration check immediately before the single send.
Create confirmations bind the complete private input by payload SHA-256; anomaly remove confirms the caller's ruleId; click-time update/remove confirms the item ID and remove-items confirms every unique ID in order.
Successful HTTP status with valid JSON (or an empty HTTP 204) is accepted, provided any supplied responseEnvelope also reports success; raw bounded JSON is preserved as response with responseSchema: unverified.
No created ID, task ID or count is inferred from the acknowledgement; ambiguous responses are never retried.
Fixtures for these undocumented responses are arbitrary provisional JSON, not claimed schema-derived vendor responses.
Clearing a list requires confirmation including the freshly read count, which C9 cannot establish from an undocumented list shape.
Therefore exception clear click-time refuses ENDPOINT_UNVERIFIED before authentication, including previews, until commissioning supplies a trustworthy count contract (pages 87-88, 96-97).
Click-time update exposes only PUT items/{item_id}; collection PUT items (pages 93-94) is deferred to commissioning.
Clear, collection PUT, response identities, existence/no-op detection and acknowledgement shapes are explicit live-commissioning follow-ups through Artium.
C10 sends malware/URL/DLP POST create, POST create-specific at /exceptions and PUT update at the family root through the C6 coordinator (pages 102-107, 113-117, 123-127).
Create-specific is selected with --specific; updates identify the target in the private input body and take no positional ID.
Both operations confirm a SHA-256 binding the complete normalized payload and route choice.
Input contracts follow documented request bodies, not unpublished parameter tables; optionality and additional payload fields remain unverified.
Like C9, response identities and no-op state remain explicitly unverified, without invented existence reads.
Durable intent, final scope checks, rate spacing, single-send behavior and unverified JSON acknowledgements follow the C9 contract.
All six malware/URL/DLP remove/clear commands refuse `ENDPOINT_UNVERIFIED` before configuration or authentication until manual commissioning resolves the guide's identical create/delete descriptions.
The closed transport also refuses sectool deletes; no guessed request is executable.
Downloads are reads, refused only by `downloads.allow: false`, and need a new exclusive 0600 `--out` file, a 50 MiB cap and verified `x-av-sha256`.
They never stream to stdout and report only path, size and SHA-256.
The C11 download module buffers at most 50 MiB per response, validates the mandatory hash and writes only verified bytes to the exclusively created private file; failures remove that file.
Windows output receives the same protected DACL used for other private writes.
The closed transport exposes only the three documented download routes, with read retry and token re-exchange bounds.
Email requires profile scope as the scopes header; attachment downloads use the optional scope query, with --scope overriding profile scope.
Email/ZIP hash headers are absent from the guide, so their availability and all download scope behavior remain explicitly unverified until commissioning.
The approved mandatory hash check applies to all three commands even when an uncommissioned server omits the header.
An HTTP 200 attachment ZIP may be partial (page 136); no completeness or automatic extraction is implied.
Hosted downloads will reuse Artium's artifact mechanism in C12.

## API coverage ledger

Page numbers are printed guide pages.
Rows remain planned or excluded except the shipped C2-C11 capabilities (with explicit commissioning deferrals).
Inventory metadata never enables command dispatch.
Legacy whitelist/blacklist reads remain recorded separately from the eight exception kinds: phishing-allow, phishing-block, spam-allow, anomaly, click-time, malware, url and dlp.

| Capability | Pages | Slice | Disposition | Effect | Reason |
|---|---|---|---|---|---|
| `auth exchange and doctor` | 8-9 | C2 | auth | read | Shipped in C2; accepted catalog exception: responses without one unambiguous token fail `AUTH_SHAPE_UNVERIFIED` until owner commissioning in #37. |
| `email search and show` | 10-27 | C3 | read | read | Shipped in C3; GET entity detail and POST search/query with bounded scroll. |
| `event list and show` | 34-42 | C4 | read | read | Shipped in C4; GET event detail and POST event/query with bounded scroll. |
| `task show` | 30-33 | C4 | read | read | Shipped in C4; GET task status and per-action details for asynchronous actions. |
| `legacy exception reads` | 49-55 | C5 | read | read | Shipped in C5 through phishing-allow and phishing-block list/show; same whitelist/blacklist routes. |
| `exception list and show for eight kinds` | 55-131 | C5 | read | read | Shipped in C5; documented family/item reads; anomaly show refuses ENDPOINT_UNVERIFIED pending response identity commissioning. |
| `email quarantine and restore` | 28-30 | C6 | write | write | Shipped in C6; POST action/entity through the gated coordinator with durable intent, exact confirmation, re-read and no retry. |
| `event action` | 42-45 | C7 | write | write | Shipped in C7; gated POST action/event validates availableEventActions; parameterized actions refuse ENDPOINT_UNVERIFIED pending commissioning. |
| `phishing create update remove` | 61-69 | C8 | write | write | Shipped in C8; gated allow/block create, PUT replacement and bodyless POST remove with exact scope and confirmation. |
| `spam create update remove` | 75-83 | C8 | write | write | Shipped in C8; gated allow-list create, PUT replacement and bodyless POST remove with exact scope and confirmation. |
| `anomaly create remove` | 84-87 | C9 | write | write | Shipped in C9; gated shared POST distinguished by documented request bodies; response identities remain unverified. |
| `click-time create update remove remove-items clear` | 91-100 | C9 | write | write | Shipped in C9; gated item writes; clear refuses ENDPOINT_UNVERIFIED and collection PUT is deferred until commissioning. |
| `malware create update` | 102-106 | C10 | write | write | Shipped in C10; gated create, create-specific and PUT modify checkpoint2; response identities remain unverified. |
| `url create update` | 113-117 | C10 | write | write | Shipped in C10; gated create, create-specific and PUT modify avanan_url; response identities remain unverified. |
| `dlp create update` | 123-127 | C10 | write | write | Shipped in C10; gated create, create-specific and PUT modify avanan_dlp; response identities remain unverified. |
| `malware remove clear` | 107-110 | C10 | unverified | write | Refuse two ambiguous deletes with ENDPOINT_UNVERIFIED pending commissioning. |
| `url remove clear` | 117-120 | C10 | unverified | write | Refuse two ambiguous deletes with ENDPOINT_UNVERIFIED pending commissioning. |
| `dlp remove clear` | 128-131 | C10 | unverified | write | Refuse two ambiguous deletes with ENDPOINT_UNVERIFIED pending commissioning. |
| `email and attachment downloads` | 131-137 | C11 | download | read | Shipped in C11; private files, 50 MiB cap and mandatory SHA-256; scopes and email/ZIP hash availability remain unverified. |
| `audit logs` | 138 | C12 | excluded | read | Outside this API; use Check Point Portal APIs separately. |

## Slices and integration

1. C1: package, strict ESM, local commands, credentials schema, generated docs, PDF provenance and offline checks.
2. C2: regional authentication, transport and bounded `doctor`; owner commissioning follows the full build through Artium.
3. C3: email reads.
4. C4: event and task reads.
5. C5: every exception family's reads.
6. C6: write coordinator and email quarantine/restore.
7. C7: event actions.
8. C8: Anti-Phishing and Spam writes.
9. C9: anomaly and click-time writes.
10. C10: malware, URL and DLP create/update; six deletes implemented but refused.
11. C11: downloads, final skills/docs and release preparation; see [release guidance](../CONTRIBUTING.md#releases) for publication mechanics.
12. C12: separate Artium PR with credential schema, adapter, write policy, hosted artifacts, tool schema/maps, inventory, exact package/integrity pins and full-content skill overlay.

## Change recipe and tests

`scripts/generate-docs.ts` generates the README group overview, full command reference and skill from the command catalogue, and owns the compact [investigation guide](agent-guide.md) prose.
`docs:check` detects drift after build, and `spec:check` detects coverage/provenance drift without networking.
The identifier guard permits public vendor gateways, documentation hosts, reserved example domains, documentation IP ranges and explicitly synthetic UUIDs only.
It is a guardrail alongside staged review, not a substitute for checking public-repository hygiene.
Tests use real local commands, isolated HOME/XDG directories, synthetic fixtures and a deny-network preload inherited by subprocesses.
The packaged baseline packs and installs real local dependency tarballs offline before running both bins.
C2 transport tests use a registered loopback TLS fake gateway without enabling external networking.
There is no hosted pull-request test workflow, and release publication runs `test:selective` on the release tag before it publishes.
