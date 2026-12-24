# Configuration

Configured `home` (also no arguments) shows up to five emails and five events from the past 24 hours.
Each resource is bounded by two HTTP requests including authentication, ten seconds and 8 MiB of JSON.
Home performs no detail expansion or writes; use `email search` or `event list` to investigate beyond these bounds.
Inspect each summary's `status`, `count`, optional `total` and `complete`; a limited page is not a full inventory.
Empty summaries succeed; `status: partial` preserves the successful resource and reports the other's error code.
If both resources fail, the command exits 1 with the first structured error.
Use `home --offline` for local profile status without resolving secrets or calling the API.

Run `checkpoint-axi setup hooks` only on explicit request to install or repair user-level Claude Code and Codex SessionStart hooks and an OpenCode ambient context plugin.
Setup preserves unrelated settings, repeats without rewriting unchanged files and repairs executable paths after relocation.
Setup never creates or edits Codex's `config.toml`.
Codex 0.124 and later run hooks by default, so set `[features] hooks = true` there yourself only if you turned hooks off.
Codex 0.124.0 to 0.128.0 name this setting `codex_hooks`.
Claude settings use `$CLAUDE_CONFIG_DIR/settings.json`, defaulting to `~/.claude/settings.json`.
Codex hooks use `$CODEX_HOME/hooks.json`, defaulting to `~/.codex/hooks.json`.
The OpenCode plugin uses `$XDG_CONFIG_HOME/opencode/plugins/axi-checkpoint-axi-hook.js`, defaulting to `~/.config/opencode/plugins/axi-checkpoint-axi-hook.js`.
Setup uses the portable `checkpoint-axi-hook` name on non-Windows systems only when PATH resolves it to this installation before any empty or relative PATH entry; otherwise it uses the absolute Node executable and hook script.
Claude uses executable-plus-arguments hooks, Codex uses a shell command, and OpenCode launches the executable with separate arguments.
Only recognized hook executable or Node script positions identify managed Claude and Codex entries; unrelated arguments mentioning the hook name are preserved.
Failures exit 1 with `HOOK_SETUP_FAILED`, identify affected paths and may leave other integrations successfully installed; fix those paths and repeat setup.
The integration runs `checkpoint-axi-hook`, showing the same bounded read-only home view with a 25-second hook timeout.
No ordinary command writes agent configuration, and setup never changes profile permissions.
To remove the integrations, delete their SessionStart entries from the Claude and Codex files and remove the OpenCode plugin file at those effective paths.

See [environment variables and platform defaults](../README.md#configuration) for the complete variable table.

`config path` reports platform paths without reading files.
Config defaults to `$XDG_CONFIG_HOME/checkpoint-axi/config.json` (or `~/.config/checkpoint-axi/config.json`) on Linux/macOS, and `%APPDATA%\checkpoint-axi\config.json` on Windows.
State defaults to `$XDG_STATE_HOME/checkpoint-axi` (or `~/.local/state/checkpoint-axi`), and `%LOCALAPPDATA%\checkpoint-axi` on Windows.
Windows ignores XDG variables.
XDG and Windows base-directory overrides must be absolute; relative values use the platform defaults.
If APPDATA or LOCALAPPDATA is absent or relative, the Windows defaults are `~/AppData/Roaming` and `~/AppData/Local` respectively.
No command discovers profile configuration from the current directory or writes profile configuration.
Only explicit `setup hooks` writes agent configuration.

Create a config file with this synthetic shape and protect it from group/other writes:

```json
{
  "version": 1,
  "defaultProfile": "example",
  "profiles": {
    "example": {
      "region": "eu",
      "clientId": "synthetic-client",
      "clientSecret": { "env": "CHECKPOINT_AXI_CLIENT_SECRET" },
      "saas": "office365_emails"
    }
  }
}
```

Supply the secret through your environment or an absolute private file SecretRef, never chat, argv or an inline config value.
Omitting `clientSecret` defaults its reference to `CHECKPOINT_AXI_CLIENT_SECRET`.
`auth status` resolves the selected reference locally and reports only its kind (`env` or `file`); it never prints the value, client ID, variable name or secret file path.
It confirms local readiness, not API authentication.
`profile list` and `home --offline` never resolve secret files.
Supported regions are `us`, `eu`, `ca`, `au`, `uk`, `uae` and `in`; there is no origin override.
The host-facing [credential schema](../axi-credential.schema.json) describes one strict profile.

Config precedence is `--config`, then `CHECKPOINT_AXI_CONFIG`, then the platform path.
Profile precedence is `--profile`, `CHECKPOINT_AXI_PROFILE`, complete env profile, config default, sole file profile, then an explicit missing/ambiguous error.
An env profile requires `CHECKPOINT_AXI_REGION`, `CHECKPOINT_AXI_CLIENT_ID` and `CHECKPOINT_AXI_CLIENT_SECRET` together; optional `CHECKPOINT_AXI_SAAS` and `CHECKPOINT_AXI_SCOPE` cannot stand alone.
File-selected metadata never mixes with env-profile fields, though an explicit SecretRef can name an environment variable.
Environment profiles have no `writes` or `downloads` object, so only `CHECKPOINT_AXI_READ_ONLY` restricts them.
`CHECKPOINT_AXI_READ_ONLY` accepts `1`/`true` or `0`/`false` case-insensitively; any other value fails closed.
A hosting service sets `CHECKPOINT_AXI_HOSTED` to `1`/`true` to mark a [hosted run](#hosted-runs).
It accepts the same values, and any other value refuses every write.
`CHECKPOINT_AXI_WRITE_LOG` overrides the write journal, defaulting to `writes.log` in the platform state directory.
An empty override uses that default.

POSIX reads reject symlinks, foreign ownership, group/other-writable config and any group/other access to secret files.
Secret file content is UTF-8 with a leading BOM and trailing whitespace removed.
On Windows, regular files and reparse points are checked without interpreting mode bits; `auth status`, `doctor`, configured home reads and email, event, task and exception API commands also verify a protected DACL for the current user, SYSTEM and Administrators.

## SaaS and scope

`saas` is one non-blank SaaS application name, not a gateway, host or authentication URL.
Obtain the exact API application name for your tenant from its administrator or Check Point support.
If omitted, it defaults to `office365_emails`, selecting Microsoft 365 email; choose the appropriate name when targeting another application.
`office365_emails` is valid; `https://example.test/auth` and `example.test/auth` are invalid because slash (`/`) is not allowed.
A profile takes one value, not a comma-separated list.
`doctor` and `email search` accept `--saas <name>` for a single-call override; `event list --saas <names>` accepts a comma-separated list.

`scope` is a download scope value supplied by your tenant administrator or Check Point support for the intended download.
Use printable ASCII with no spaces (characters `!` through `~`); comma-separated values are sent verbatim.
For example, `synthetic:scope` has a valid form, while `synthetic scope` does not; the example is not a tenant-authorized value.
There is no default: omitted means unset.
Do not guess a tenant-authorized value.
See [download requirements](downloads.md) for how email and attachment commands use scope, the remaining verification limits, and the download output checks.

## Hosted runs

A hosting service such as artium-axi sets `CHECKPOINT_AXI_HOSTED=1`.
A hosted run then takes at most 20 targets per write, as release 0.1.6 did, and refuses more before any request, in previews too.
This covers `email quarantine`, `email restore`, `event action` and `exception remove-items`, and their help names the limit.
A refused write does not advise changing the profile, because whoever reads the hint cannot change it.
Nothing else depends on the marker, so the hosting service still passes every write and download restriction itself.

## Write and download permissions

The API client's own permissions in the tenant decide what a command may do, and the profile settings below only add restrictions.
With no setting, a file profile or an environment profile allows reads, downloads and writes.
Every write still needs a preview, `--execute`, the exact `--confirm` and a durable redacted intent before one send.
`CHECKPOINT_AXI_READ_ONLY=1` refuses every write and wins over every profile setting.

| Setting | Absent | Present |
|---|---|---|
| `writes.allowWrites` | Writes allowed | `false` refuses every write, `true` allows writes unless an operations list restricts them |
| `writes.operations` | Every write allowed | Only the exact listed operations, and an empty list allows none |
| `downloads.allow` | Downloads allowed | `false` refuses downloads |

Downloads only read from the API, so `CHECKPOINT_AXI_READ_ONLY` does not refuse them, and the new-file-only, 0600 and 50 MiB rules always apply.
Existing profiles keep their meaning: `allowWrites: false` and an operations list restrict exactly as before.
No command writes a profile, so no command adds restrictive defaults.
See [operation gates](writes.md) and [download requirements](downloads.md).
A profile setting never executes an operation by itself.

