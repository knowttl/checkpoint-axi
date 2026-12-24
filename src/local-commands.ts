import { AxiError } from "axi-sdk-js";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { catalogue, commandEffect, commandHelp, DESCRIPTION, help, LIST_ROW_FIELDS, SETUP_GUIDANCE } from "./catalogue.js";
import { credentialStore } from "./profiles.js";
import { doctor } from "./doctor.js";
import { readCommand } from "./reads.js";
import { exceptionCommand } from "./exceptions.js";
import { emailWriteCommand, eventWriteCommand } from "./writes.js";
import { exceptionWriteCommand } from "./write-exceptions.js";
import { downloadCommand } from "./downloads.js";
import { setupHooks } from "./setup-hooks.js";
import type { gateway } from "./transport.js";

export async function localCommand(argv: string[], store: ReturnType<typeof credentialStore>, transport?: Parameters<typeof gateway>[3]): Promise<Record<string, unknown>> {
  // An invalid marker still lets help answer. Every write refuses it.
  const hostedHelp = () => { try { return store.hosted(); } catch { return false; } };
  if (argv.length === 1 && argv[0] === "--help") return help(hostedHelp());
  const name = !argv.length || argv[0]?.startsWith("--") ? "home" : argv[0] === "home" || argv[0] === "doctor" ? argv[0] : argv.slice(0, 2).join(" ");
  const entry = Object.hasOwn(catalogue, name) ? catalogue[name as keyof typeof catalogue] : undefined;
  const usage = (message = "Unknown command, argument, duplicate or invalid flag"): never => { throw new AxiError(message, "VALIDATION_ERROR", [
    `Valid commands: ${Object.keys(catalogue).join(", ")}; valid flags: ${entry ? Object.keys(entry.flags).map((flag) => `--${flag}`).join(", ") : "run checkpoint-axi --help"}`,
  ]); };
  if (!entry) return usage();
  const flags = new Map<string, string>();
  const isExceptionWrite = name === "exception create" || name === "exception update" || name === "exception remove" || name === "exception remove-items" || name === "exception clear";
  const isException = name === "exception list" || name === "exception show" || isExceptionWrite;
  const isDownload = name === "email download" || name === "attachment download" || name === "attachment download-all";
  const kind = isException && !argv[2]?.startsWith("--") ? argv[2] : undefined;
  const idIndex = isException ? 3 : 2;
  const entityId = (isDownload || name.endsWith(" show") || name === "exception update" || name === "exception remove") && !argv[idIndex]?.startsWith("--") ? argv[idIndex] : undefined;
  const attachmentId = name === "attachment download" && entityId !== undefined && !argv[3]?.startsWith("--") ? argv[3] : undefined;
  const start = name === "home" ? (argv[0] === "home" ? 1 : 0) : name === "doctor" ? 1
    : isException ? 2 + Number(kind !== undefined) + Number(entityId !== undefined) : entityId === undefined ? 2 : 3 + Number(attachmentId !== undefined);
  for (let index = start; index < argv.length; index++) {
    const flag = argv[index]!;
    if (!flag.startsWith("--")) usage();
    if (!Object.hasOwn(entry.flags, flag.slice(2)) || flags.has(flag)) {
      const label = flag.split("=")[0]!;
      usage(/^--[A-Za-z][A-Za-z0-9-]*$/.test(label) ? `Unknown or duplicate flag ${label}` : undefined);
    }
    if (["--help", "--offline", "--full", "--all", "--expand", "--wait", "--items", "--specific", "--original", "--execute", "--dry-run"].includes(flag)) flags.set(flag, "true");
    else {
      const value = argv[++index];
      if (!value || value.startsWith("--")) usage();
      flags.set(flag, value!);
    }
  }
  if (flags.has("--help")) return { command: name, effect: commandEffect(name), ...commandHelp(name as keyof typeof catalogue, hostedHelp()) };
  const available = isException ? name === "exception list" ? ["exceptions", "count", "total", "complete", "reason", "responseSchema", "help"] : ["exception", "responseSchema"]
    : name === "email search" || name === "event list" ? [name === "event list" ? "events" : "emails", "count", "total", "complete", "reason", "cursor", "expansion", "help"] : name.endsWith(" show") ? [name.split(" ")[0]!]
    : name === "doctor" ? ["region", "saas", "checks", "pass", "help"] : name === "auth status" ? ["profile", "source", "region", "origin", "saas", "clientSecret", "readOnly"]
    : name === "profile list" ? ["profiles", "count", "config"] : name === "config path" ? ["config", "state"]
      : name === "setup hooks" ? ["status", "integrations"] : ["bin", "description", "status", "profiles", "count", "emails", "events", "help"];
  const isWrite = name === "email quarantine" || name === "email restore" || name === "event action" || isExceptionWrite;
  if (name === "task show") available.push("wait", "help");
  if (isWrite) available.splice(0, available.length, "outcome", "preview", "auditId", "tasks", "response", "responseSchema", "help");
  if (isDownload) available.splice(0, available.length, "path", "size", "sha256");
  const rowFields: readonly string[] = name === "email search" || name === "event list" ? LIST_ROW_FIELDS[name] : [];
  const requested = flags.get("--fields")?.split(",") ?? available;
  const columns = requested.filter((field) => rowFields.includes(field));
  if (requested.some((field) => !available.includes(field) && !rowFields.includes(field)) || new Set(requested).size !== requested.length
    || (columns.length > 0 && columns.length !== requested.length)) {
    usage(`Invalid --fields; valid top-level fields: ${available.join(",")}${rowFields.length ? `; valid row fields: ${rowFields.join(",")}` : ""}`);
  }
  const fields = columns.length ? available : requested;
  const config = flags.get("--config");
  let result: Record<string, unknown>;
  if (name === "setup hooks") result = setupHooks();
  else if (isDownload) result = await downloadCommand(name, entityId, attachmentId, flags, store, transport);
  else if (name === "exception create" || name === "exception update" || name === "exception remove" || name === "exception remove-items" || name === "exception clear") result = await exceptionWriteCommand(name, kind, entityId, flags, store, transport);
  else if (name === "event action") result = await eventWriteCommand(flags, store, transport);
  else if (name === "email quarantine" || name === "email restore") result = await emailWriteCommand(name, flags, store, transport);
  else if (name === "exception list" || name === "exception show") result = await exceptionCommand(name, kind, entityId, flags, store, transport);
  else if (name === "email search" || name === "email show" || name === "event list" || name === "event show" || name === "task show") result = await readCommand(name, entityId, flags, store, transport);
  else if (name === "doctor") result = await doctor(store, config, flags.get("--profile"), flags.get("--saas"), transport);
  else if (name === "auth status") result = store.status(config, flags.get("--profile"));
  else if (name === "profile list") result = store.list(config);
  else if (name === "config path") result = { config: store.configPath(config), state: store.statePath() };
  else {
    const listed = store.list(config);
    // Selection errors matter when context exists, but a new installation has a useful empty home.
    const loaded = store.load(config);
    let status = "not configured";
    let configured = false;
    try {
      const selected = store.select(loaded.config, flags.get("--profile"));
      status = `configured: ${selected.name} (${selected.region}); not verified with the API`;
      configured = true;
    } catch (error) {
      if (!(error instanceof AxiError) || error.code !== "PROFILE_REQUIRED") throw error;
    }
    const executable = resolve(process.argv[1] ?? "bin/checkpoint-axi.js");
    const home = homedir();
    result = { bin: executable.startsWith(`${home}/`) ? `~${executable.slice(home.length)}` : executable,
      description: DESCRIPTION, status, profiles: listed.profiles, count: listed.count,
      help: [SETUP_GUIDANCE, "Run checkpoint-axi auth status to validate local credentials", "Run checkpoint-axi profile list to inspect configured profiles"] };
    if (configured && !flags.has("--offline")) {
      const end = new Date().toISOString();
      const start = new Date(Date.parse(end) - 86_400_000).toISOString();
      let succeeded = 0;
      let firstError: AxiError | undefined;
      for (const [key, command] of [["emails", "email search"], ["events", "event list"]] as const) {
        const bounded = new Map(flags);
        bounded.set("--limit", "5");
        bounded.set("--start-date", start);
        bounded.set("--end-date", end);
        try {
          const summary = await readCommand(command, undefined, bounded, store, transport, { requests: 2, milliseconds: 10_000 });
          result[key] = { rows: summary[key], count: summary.count, total: summary.total, complete: summary.complete,
            status: summary.count === 0 ? "empty" : "ok" };
          succeeded++;
        } catch (error) {
          if (!(error instanceof AxiError)) throw error;
          firstError ??= error;
          result[key] = { status: "error", code: error.code };
        }
      }
      if (!succeeded) throw firstError;
      result.status = succeeded === 2 ? "live" : "partial";
      result.help = ["Run checkpoint-axi email search for the full bounded search", "Run checkpoint-axi event list for the full bounded search",
        "Run checkpoint-axi home --offline for local status without API calls"];
    }
  }
  if (columns.length) {
    const key = name === "event list" ? "events" : "emails";
    result[key] = (result[key] as Record<string, unknown>[]).map((row) => Object.fromEntries(columns.map((field) => [field, row[field]])));
  }
  let truncated = false;
  // The confirmation is copied back verbatim, so it is never cut.
  const preview = (value: unknown, key?: string): unknown => {
    if (typeof value === "string" && value.length > 500 && !flags.has("--full") && key !== "confirm") {
      truncated = true;
      return `${value.slice(0, 500)}... (truncated, ${value.length} chars total)`;
    }
    if (Array.isArray(value)) return value.map((child) => preview(child));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name, child]) => [name, preview(child, name)]));
    return value;
  };
  const projected = Object.fromEntries(fields.filter((field) => result[field] !== undefined).map((field) => [field,
    field === "cursor" || isDownload ? store.redactor.value(result[field]) : preview(store.redactor.value(result[field]))])) as Record<string, unknown>;
  // Repeating a sent write would replay it, so only reads and previews offer --full.
  if (truncated && (!isWrite || projected.outcome === "preview")) projected.help = [...(Array.isArray(projected.help) ? projected.help : []), "Repeat the command with --full to see complete strings"];
  return projected;
}
