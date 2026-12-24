import { exceptionFamilies } from "./exceptions.js";

export const FILTER_OPERATORS = ["is", "contains", "startsWith", "isEmpty", "isNot", "notContains", "isNotEmpty", "greaterThan", "lessThan"] as const;

export const DESCRIPTION = "Inspect Check Point Email Security through compact, guarded AXI commands";
export const SETUP_GUIDANCE = "Run checkpoint-axi config path; configure a region, clientId and clientSecret env/file SecretRef";
export const TASK_WAIT_GUIDANCE = "Task show reads once by default; use task show <id> --wait --timeout 30 for bounded read-only polling.\n"
  + "--timeout is required with --wait (integer seconds, range 1-60); --poll-interval defaults to 2 seconds (range 1-10), and --wait-requests defaults to 10 total HTTP requests (range 2-10), including auth and retries.\n"
  + "Wait stops on completed, failed or stopped; init, inprogress and paused remain non-terminal.\n"
  + "The task snapshot contains the final status; wait reports terminal, polls (validated status snapshots) and reason (terminal, timeout or budget).\n"
  + "A non-terminal stop exits 0 with the last snapshot and a read-only next-step hint; inspect wait even on exit 0 and include task,wait,help with --fields.\n"
  + "Timeout covers auth, requests, retries and delays within the shared 8 MiB response cap; failures before any snapshot remain errors.\n"
  + "Waiting never resubmits an action or changes remote state; a failed or stopped task is terminal, not successful execution.";
export const DETAIL_EXPANSION_GUIDANCE = "Email search and event list accept --expand for read-only show details in each successful row's detail field.\n"
  + "Expansion is off by default; --expand-limit caps detail attempts (default 5, range 1-8), and --expand-requests caps total HTTP requests (default 10, range 2-10), including auth, list pages and retries.\n"
  + "Both limit flags require --expand; listing runs first and shares the 60-second and 8 MiB transport budgets with detail reads.\n"
  + "Inspect the expansion object's expanded, complete and notExpanded fields for every unexpanded ID and its reason: item-cap-reached, request-cap-reached, budget-exhausted or per-item-error (with an error code).\n"
  + "Partial expansion keeps every list row and successful detail; list complete/cursor describe pagination separately.\n"
  + "Use --fields emails,expansion or --fields events,expansion to retain expansion status; --full restores full strings after redaction.\n"
  + "With --all, list pages can consume the entire request budget before any detail is expanded; reduce the list limit or use individual show reads for remaining IDs.\n"
  + "Expansion never downloads files, invokes available actions or changes remote state.";
export const EMAIL_PAYLOAD_ATTRIBUTES = ["subject", "fromEmail", "attachmentCount", "internetMessageId", "received", "size", "emailLinks", "attachments", "mode", "recipients", "fromDomain", "fromUser", "fromName", "to", "toUser", "cc", "ccUser", "bcc", "bccUser", "replyToEmail", "replyToNickname", "isRead", "isDeleted", "isIncoming", "isInternal", "isOutgoing", "isQuarantined", "isQuarantineNotification", "isRestored", "isRestoreRequested", "isRestoreDeclined", "saasSpamVerdict", "SpfResult"].map((name) => `entityPayload.${name}`);
export const EMAIL_FILTER_GUIDANCE = "saasAttrName is a field path, not a closed enum (guide pages 19-20). Documented examples: "
  + EMAIL_PAYLOAD_ATTRIBUTES.slice(0, 3).join(", ") + ". Other documented email payload paths (pages 15-16, 24-25): "
  + EMAIL_PAYLOAD_ATTRIBUTES.slice(3).join(", ")
  + `. saasAttrOp: ${FILTER_OPERATORS.join(", ")}. The guide defines operators globally, without a per-field compatibility matrix; examples pair fromEmail with is and attachmentCount with greaterThan. saasAttrValue is a string.`;

export const EVENT_STATES = ["new", "detected", "pending", "remediated", "dismissed", "exception"] as const;
export const LIST_ROW_FIELDS = { "email search": ["id", "subject", "state", "verdict"], "event list": ["id", "type", "state", "severity"] } as const;

const common = {
  config: "Config path; default CHECKPOINT_AXI_CONFIG or platform path",
  profile: "Profile name; default CHECKPOINT_AXI_PROFILE, env profile, config default, or sole profile",
  fields: "Comma-separated output fields; default all",
  full: "Show full strings instead of 500-character previews; default false",
  help: "Show concise command help; default false",
};
const paging = {
  "start-date": "ISO timestamp with timezone; default 24 hours before end-date; maximum window 31 days",
  "end-date": "ISO timestamp with timezone; default now",
  limit: "Maximum rows; default 50, range 1-1000; cannot combine with --all",
  all: "Read up to 1000 rows / 10 HTTP requests / 60 seconds / 8 MiB; default false",
  cursor: "Opaque continuation bound to profile, region, operation and selectors; repeat original selectors",
};
const exceptionType = `Required for ${["malware", "url", "dlp"].map((kind) => `${kind}: ${exceptionFamilies[kind as "malware" | "url" | "dlp"].types.join(",")}`).join("; ")}`;

const expansion = {
  expand: "Opt in to read-only show details on returned rows; default false; partial expansion is reported separately",
  "expand-limit": "Maximum detail attempts; default 5, range 1-8; requires --expand",
  "expand-requests": "Total HTTP request cap including auth, list pages, detail and retries; default 10, range 2-10; requires --expand",
};

const writeFlags = { ...common,
  ids: "Required comma-separated unique entity IDs; at most 64 KiB in total, no vendor count limit",
  execute: "Send once after all write gates; default false (preview)",
  "dry-run": "Explicit preview; cannot combine with --execute",
  confirm: "Exact operation followed by a space and the comma-separated IDs in supplied order",
};
const exceptionWriteFlags = { ...common, execute: writeFlags.execute, "dry-run": writeFlags["dry-run"],
  confirm: "Exact operation followed by a space and every target from preview (payload sha256 for create and malware/url/dlp update, exception ID or comma-separated item IDs otherwise)" };
const input = "Required absolute private JSON file containing documented requestData fields directly; fields depend on kind; update sends a replacement PUT";

// Only shipped commands belong here. Inventory records are evidence, never dispatch.
export const catalogue = {
  "email download": { description: "Download an email to a new private file, refused only by downloads.allow false, with a 50 MiB cap and mandatory SHA-256 verification; scopes and email hash availability are unverified (guide pages 131-132)",
    flags: { config: common.config, profile: common.profile, help: common.help, out: "Required absolute new output file; mode 0600, never stdout or overwrite", original: "Download original email without processing modifications; default false" },
    examples: ["checkpoint-axi email download <entity-id> --out /absolute/message", "checkpoint-axi email download <entity-id> --original --out /absolute/original"] },
  "attachment download": { description: "Download one attachment to a new private file, refused only by downloads.allow false, with a 50 MiB cap and verified x-av-sha256; scope behavior is unverified (guide pages 133-135)",
    flags: { config: common.config, profile: common.profile, help: common.help, out: "Required absolute new output file; mode 0600, never stdout or overwrite", scope: "Optional authorized scope query; default profile scope when configured; live behavior unverified" },
    examples: ["checkpoint-axi attachment download <entity-id> <attachment-id> --out /absolute/attachment", "checkpoint-axi attachment download <entity-id> <attachment-id> --scope <scope> --out /absolute/attachment"] },
  "attachment download-all": { description: "Download available attachments as a ZIP to a new private file, refused only by downloads.allow false, with a 50 MiB cap and mandatory SHA-256 verification; ZIP hash availability and scopes are unverified; HTTP 200 may contain only some attachments (guide pages 135-137)",
    flags: { config: common.config, profile: common.profile, help: common.help, out: "Required absolute new output file; mode 0600, never stdout or overwrite", scope: "Optional authorized scope query; default profile scope when configured; live behavior unverified" },
    examples: ["checkpoint-axi attachment download-all <entity-id> --out /absolute/attachments", "checkpoint-axi attachment download-all <entity-id> --scope <scope> --out /absolute/attachments"] },
  "exception create": { description: "Preview or create one exception of any kind; anomaly/click-time/malware/url/dlp response identities are unverified (guide pages 61-64, 75-78, 84-85, 91-93, 102-105, 113-116, 123-126)",
    flags: { ...exceptionWriteFlags, input, specific: "Malware/url/dlp only: use the documented create-specific /exceptions route; default false; included in confirmation digest" },
    examples: ["checkpoint-axi exception create phishing-allow --input /absolute/rule.json", "checkpoint-axi exception create spam-allow --input /absolute/rule.json --execute --confirm 'exception.spam-allow.create sha256:<preview-digest>'"] },
  "exception update": { description: "Preview or replace one exception; phishing/spam/click-time require an ID; malware/url/dlp identify it in --input without an ID; anomaly unsupported (guide pages 64-67, 78-81, 94-96, 105-107, 116-117, 126-127)",
    flags: { ...exceptionWriteFlags, input },
    examples: ["checkpoint-axi exception update phishing-block <id> --input /absolute/rule.json", "checkpoint-axi exception update spam-allow <id> --input /absolute/rule.json --execute --confirm 'exception.spam-allow.update <id>'"] },
  "exception remove": { description: "Preview or remove one phishing/spam/anomaly/click-time exception by ID; malware/url/dlp refuse ENDPOINT_UNVERIFIED before authentication (guide pages 67-69, 81-82, 85-87, 98-99, 108-110, 119-120, 129-131)",
    flags: exceptionWriteFlags,
    examples: ["checkpoint-axi exception remove phishing-allow <id>", "checkpoint-axi exception remove spam-allow <id> --execute --confirm 'exception.spam-allow.remove <id>'"] },
  "exception remove-items": { description: "Preview or remove click-time items by caller-supplied IDs; existence is unverified (guide pages 97-98)",
    flags: { ...exceptionWriteFlags, ids: "Required unique comma-separated click-time item IDs; at most 64 KiB in total" },
    examples: ["checkpoint-axi exception remove-items click-time --ids <id1>,<id2>", "checkpoint-axi exception remove-items click-time --ids <id1>,<id2> --execute --confirm 'exception.click-time.remove-items <id1>,<id2>'"] },
  "exception clear": { description: "Refuse click-time/malware/url/dlp clear with ENDPOINT_UNVERIFIED until commissioning establishes counts and delete contracts (guide pages 87-88, 96-97, 107-110, 117-120, 128-131)",
    flags: exceptionWriteFlags,
    examples: ["checkpoint-axi exception clear click-time", "checkpoint-axi exception clear click-time --dry-run"] },
  "event action": { description: "Preview or request a name-only event action; parameterized actions refuse ENDPOINT_UNVERIFIED pending commissioning (guide pages 35-37, 42-45)",
    flags: { ...writeFlags, ids: "Required comma-separated unique event IDs; at most 64 KiB in total, no vendor count limit", name: "Required available action name; nonempty action parameters are unverified" },
    examples: ["checkpoint-axi event action --ids <id> --name dismiss", "checkpoint-axi event action --ids <id> --name dismiss --execute --confirm 'event.action.dismiss <id>'"] },
  "email quarantine": { description: "Preview or request asynchronous email quarantine through the gated write coordinator (guide pages 28-30)", flags: writeFlags,
    examples: ["checkpoint-axi email quarantine --ids <id>", "checkpoint-axi email quarantine --ids <id> --execute --confirm 'email.quarantine <id>'"] },
  "email restore": { description: "Preview or request asynchronous email restore through the gated write coordinator (guide pages 28-30)", flags: writeFlags,
    examples: ["checkpoint-axi email restore --ids <id>", "checkpoint-axi email restore --ids <id> --execute --confirm 'email.restore <id>'"] },
  "exception list": { description: "List bounded exceptions for phishing-allow, phishing-block, spam-allow, anomaly, click-time, malware, url or dlp (guide pages 49-123)",
    flags: { ...common, type: exceptionType,
      items: "Click-time item routes instead of list routes; default false", limit: paging.limit, all: "Return up to 1000 rows within transport budgets; no server continuation parameter is documented" },
    examples: ["checkpoint-axi exception list phishing-allow", "checkpoint-axi exception list malware --type hash", "checkpoint-axi exception list click-time --items --all"] },
  "exception show": { description: "Show an exception by kind and ID/value; anomaly refuses ENDPOINT_UNVERIFIED pending commissioning (guide pages 52-123)",
    flags: { ...common, type: exceptionType, items: "Click-time item route instead of list route; default false" },
    examples: ["checkpoint-axi exception show phishing-block <id>", "checkpoint-axi exception show url <value> --type allow-url", "checkpoint-axi exception show click-time <id> --items --full"] },
  "event list": { description: "List security events with bounded scroll continuation (API guide pages 37-42)", flags: { ...common, ...paging, ...expansion,
    fields: `Comma-separated row fields: ${LIST_ROW_FIELDS["event list"].join(",")}; or top-level events,count,total,complete,reason,cursor,expansion,help; default all`,
    saas: "Comma-separated SaaS overrides; default selected profile saas or office365_emails",
    "event-types": "Comma-separated event types; default unfiltered",
    "event-states": `Comma-separated event states: ${EVENT_STATES.join(", ")}; default unfiltered`,
    states: "Alias for --event-states; cannot combine with --event-states",
    severities: "Nonempty comma-separated severity strings; vendor documents no fixed severity list; unrecognised severities can return an empty result; default unfiltered",
    "event-ids": "Comma-separated event IDs; default unfiltered",
    "confidence-indicator": "Confidence indicator selector; default unfiltered",
    description: "Description selector; default unfiltered",
  }, examples: ["checkpoint-axi event list", "checkpoint-axi event list --limit 5 --expand --event-types phishing", "checkpoint-axi event list --cursor <cursor>"] },
  "event show": { description: "Show one event, actions taken and available actions (API guide pages 34-37)", flags: common,
    examples: ["checkpoint-axi event show <id>", "checkpoint-axi event show <id> --full"] },
  "task show": { description: "Show asynchronous task status and per-action details, optionally waiting within explicit bounds (API guide pages 30-33)", flags: { ...common,
    wait: "Poll existing task status only; default false; requires --timeout; terminal: completed, failed, stopped",
    timeout: "Total wait timeout in integer seconds, range 1-60; required with --wait; includes auth and retries",
    "poll-interval": "Seconds between status reads; default 2, range 1-10; requires --wait",
    "wait-requests": "Total HTTP request cap including auth and retries; default 10, range 2-10; requires --wait",
  }, examples: ["checkpoint-axi task show <id>", "checkpoint-axi task show <id> --wait --timeout 30 --fields task,wait,help", "checkpoint-axi task show <id> --full"] },
  "email search": { description: "Search emails with a bounded date window and scroll continuation (API guide pages 18-27)", flags: { ...common,
    fields: `Comma-separated row fields: ${LIST_ROW_FIELDS["email search"].join(",")}; or top-level emails,count,total,complete,reason,cursor,expansion,help; default all`,
    saas: "SaaS override; default selected profile saas or office365_emails",
    "saas-entity": "Optional SaaS entity type selector",
    ...paging, ...expansion,
    filter: `JSON array of {saasAttrName, saasAttrOp, saasAttrValue} filters. ${EMAIL_FILTER_GUIDANCE}`,
  }, examples: ["checkpoint-axi email search", "checkpoint-axi email search --limit 5 --expand --saas office365_emails", "checkpoint-axi email search --cursor <cursor>"] },
  "email show": { description: "Show one email with verdicts, actions and available actions (API guide pages 10-18)", flags: common,
    examples: ["checkpoint-axi email show <id>", "checkpoint-axi email show <id> --full"] },
  doctor: { description: "Check regional API authentication and one bounded email search without printing tenant data", flags: { ...common, saas: "SaaS override; default selected profile saas or office365_emails" },
    examples: ["checkpoint-axi doctor", "checkpoint-axi doctor --profile example --saas office365_emails"] },
  "setup hooks": { description: "Install or repair user-level Claude Code, Codex and OpenCode session integrations; explicit opt-in only", flags: { help: "Show command help" },
    examples: ["checkpoint-axi setup hooks", "checkpoint-axi setup hooks --help"] },
  home: { description: "Show up to five emails and events from the last 24 hours; --offline reads local profile status only", flags: { ...common, offline: "Local status only; never resolve secrets or contact the API; default false" },
    examples: ["checkpoint-axi", "checkpoint-axi home --profile example", "checkpoint-axi home --offline"] },
  "auth status": { description: "Validate the selected local profile and secret source without API calls", flags: common,
    examples: ["checkpoint-axi auth status", "checkpoint-axi auth status --profile example"] },
  "profile list": { description: "List file profiles without resolving secrets; --profile does not filter this list", flags: common,
    examples: ["checkpoint-axi profile list", "checkpoint-axi profile list --config /example/config.json"] },
  "config path": { description: "Show config and state paths without reading files; --profile does not affect paths", flags: common,
    examples: ["checkpoint-axi config path", "checkpoint-axi config path --fields config"] },
} as const;

// A hosted run takes at most 20 targets per write, so its help keeps the limit texts of release 0.1.6.
const hostedTexts: Record<string, { description?: string; ids: string }> = {
  "email quarantine": { ids: "Required comma-separated unique entity IDs; maximum 20" },
  "email restore": { ids: "Required comma-separated unique entity IDs; maximum 20" },
  "event action": { ids: "Required comma-separated unique event IDs; maximum 20" },
  "exception remove-items": { description: "Preview or remove 1-20 click-time items by caller-supplied IDs; existence is unverified (guide pages 97-98)",
    ids: "Required 1-20 unique comma-separated click-time item IDs" },
};
export function commandHelp(name: keyof typeof catalogue, hosted: boolean) {
  const entry = catalogue[name], kept = hosted ? hostedTexts[name] : undefined;
  return kept ? { ...entry, description: kept.description ?? entry.description, flags: { ...entry.flags, ids: kept.ids } } : entry;
}

export type CommandEffect = "read" | "write" | "local";
const localCommands = new Set(["setup hooks", "auth status", "profile list", "config path"]);
const readCommands = new Set(["email download", "attachment download", "attachment download-all", "exception list", "exception show", "event list", "event show", "task show", "email search", "email show", "doctor", "home"]);
/** Every command outside the known read and local sets is a write, so a new command is never labelled a read by default. */
export function commandEffect(command: string): CommandEffect { return localCommands.has(command) ? "local" : readCommands.has(command) ? "read" : "write"; }

export function help(hosted: boolean): Record<string, unknown> {
  return { description: DESCRIPTION, commands: Object.fromEntries(Object.keys(catalogue).map((name) => [name, commandHelp(name as keyof typeof catalogue, hosted).description])), effects: Object.fromEntries(Object.keys(catalogue).map((name) => [name, commandEffect(name)])),
    flags: common, version: "-v, -V, --version: print the bare version", examples: catalogue.home.examples };
}
