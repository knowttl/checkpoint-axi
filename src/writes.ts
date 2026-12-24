import { AxiError } from "axi-sdk-js";
import { randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import { credentialStore, type SelectedProfile } from "./profiles.js";
import { gateway } from "./transport.js";
import { protectWindowsFile, windowsAcl } from "./private-file.js";
import { responseInvalid } from "./response-invalid.js";

type Store = ReturnType<typeof credentialStore>;
type Flags = Map<string, string>;
const fail = (code: string, message: string, help: string[] = []): never => { throw new AxiError(message, code, help); };
export type WriteAuthorization = Readonly<{ operation: string; targets: readonly string[]; profile: string; region: string }>;
const authorizations = new WeakSet<WriteAuthorization>();
// The guide sets no target maximum (pages 28-29, 42-43, 97-98). --ids and --confirm each carry every target, and Linux caps one argument at 128 KiB.
export const MAX_TARGET_BYTES = 64 * 1024;
export const validTargets = (targets: readonly string[]) => targets.length > 0 && new Set(targets).size === targets.length && Buffer.byteLength(targets.join(",")) <= MAX_TARGET_BYTES;
// Authentication, one re-exchange, an initial and a final read of every target, the single send and spare requests for 429 retries.
export const retrySpare = (targets: number) => Math.max(10, Math.ceil(targets / 5));
export const mutationRequests = (targets: number) => 3 + 2 * targets + retrySpare(targets);
export const TARGETS_HINT = "Supply unique comma-separated IDs totalling at most 64 KiB. The API sets no maximum count, but its limit of 300 requests per minute fits about 140 targets in one run";

/** The targets one write takes. A hosted run keeps the maximum of 20 and the error texts of release 0.1.6. */
export function targetRule(store: Store) {
  return store.hosted()
    ? { valid: (targets: readonly string[]) => validTargets(targets) && targets.length <= 20, unique: "1-20 unique", total: "", help: undefined }
    : { valid: validTargets, unique: "unique", total: " totalling at most 64 KiB", help: [TARGETS_HINT] };
}

/** Profile settings only restrict: forced read-only or allowWrites false refuses writes, and an operations list allows only its operations. */
export function requireWriteScope(store: Store, profile: SelectedProfile, operation: string, hostedHelp: string[] = []): void {
  const access = store.access(profile);
  // Whoever reads a hosted run's hint cannot change its settings, so it gets the hint of release 0.1.6.
  const hint = (text: string) => store.hosted() ? hostedHelp : [text];
  if (!access.writes) fail("WRITES_DISABLED", "Writes are disabled for the selected profile", hint(access.forcedReadOnly
    ? `CHECKPOINT_AXI_READ_ONLY is true and refuses every write, including "${operation}"`
    : `writes.allowWrites is false in the selected profile and refuses "${operation}". Remove it or set it to true`));
  if (access.operations && !access.operations.includes(operation)) fail("OPERATION_NOT_WRITABLE", "Operation is outside the selected profile's exact write scope",
    hint(`writes.operations restricts the selected profile. Add "${operation}" to it or remove the list`));
}

export function consumeWriteAuthorization(authorization: WriteAuthorization, operation: string, targets: readonly string[], profile: string, region: string): boolean {
  if (!authorizations.delete(authorization)) return false;
  return authorization.operation === operation && authorization.profile === profile && authorization.region === region
    && validTargets(targets)
    && targets.every((target) => authorization.targets.includes(target));
}

// Metadata only, never message payloads, headers, credentials or API bodies.
function journal(store: Store) {
  const path = store.writeLogPath();
  function append(record: Record<string, unknown>) {
    let lock: number | undefined;
    let fd: number | undefined;
    try {
      const directory = dirname(path);
      const created = mkdirSync(directory, { recursive: true, mode: 0o700 });
      if (process.platform === "win32" && created !== undefined) protectWindowsFile(directory);
      const parent = lstatSync(directory);
      if (!parent.isDirectory() || parent.isSymbolicLink() || process.platform !== "win32"
        && (parent.uid !== process.getuid!() || (parent.mode & 0o077) !== 0)) throw new Error("Insecure journal directory");
      if (process.platform === "win32") windowsAcl(directory, true);
      lock = openSync(`${path}.lock`, "wx", 0o600);
      if (process.platform === "win32") protectWindowsFile(`${path}.lock`);
      try {
        fd = openSync(path, constants.O_RDWR | constants.O_APPEND | constants.O_CREAT | constants.O_EXCL, 0o600);
        if (process.platform === "win32") protectWindowsFile(path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        const existing = lstatSync(path);
        if (!existing.isFile() || existing.isSymbolicLink() || existing.nlink !== 1 || process.platform !== "win32"
          && (existing.uid !== process.getuid!() || (existing.mode & 0o077) !== 0)) throw new Error("Insecure journal file");
        if (process.platform === "win32") windowsAcl(path, true);
        fd = openSync(path, constants.O_RDWR | constants.O_APPEND | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW));
      }
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1 || process.platform !== "win32"
        && (stat.uid !== process.getuid!() || (stat.mode & 0o077) !== 0)) throw new Error("Insecure journal file");
      if (process.platform === "win32") windowsAcl(path, true);
      const contents = readFileSync(fd, "utf8");
      if (contents && !contents.endsWith("\n")) throw new Error("Incomplete journal");
      for (const line of contents.split("\n").filter(Boolean)) {
        const entry = JSON.parse(line) as Record<string, unknown>;
        if (!entry || !["intent", "outcome"].includes(String(entry.kind)) || typeof entry.auditId !== "string") throw new Error("Invalid journal");
        if (record.kind === "intent" && entry.kind === "intent" && entry.auditId === record.auditId) throw new Error("Duplicate intent");
      }
      const line = Buffer.from(JSON.stringify(store.redactor.value({ ...record, time: new Date().toISOString() })) + "\n");
      let offset = 0;
      while (offset < line.length) {
        const written = writeSync(fd, line, offset, line.length - offset);
        if (!written) throw new Error("Incomplete journal write");
        offset += written;
      }
      fsyncSync(fd);
      // The directory entry must survive a crash too, before sending anything.
      if (process.platform !== "win32") {
        const stop = created === undefined ? directory : dirname(created);
        let current = directory;
        for (;;) {
          const directoryFd = openSync(current, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
          try { fsyncSync(directoryFd); } finally { closeSync(directoryFd); }
          if (current === stop) break;
          current = dirname(current);
        }
      }
    } catch {
      fail(record.kind === "intent" ? "INTENT_NOT_RECORDED" : "OUTCOME_NOT_RECORDED",
        record.kind === "intent" ? "Durable write intent could not be recorded; nothing was sent" : "Write outcome could not be recorded; reconcile before any further action",
        [`Audit ID: ${String(record.auditId)}`, "Check CHECKPOINT_AXI_WRITE_LOG and its private directory permissions; never replay an ambiguous action"]);
    } finally {
      if (fd !== undefined) closeSync(fd);
      if (lock !== undefined) { closeSync(lock); unlinkSync(`${path}.lock`); }
    }
  }
  return append;
}

// Domain callers bind the operation and single send; flags cannot supply routes.
export async function coordinateWrite(args: {
  operation: string; targets: readonly string[]; flags: Flags; store: Store; scope: { profile: string; region: string };
  checkScope: () => void;
  readState: () => Promise<{ noop: boolean; state: unknown }>;
  send: (authorization: WriteAuthorization, checkScopeBeforeSend: () => void) => Promise<Record<string, unknown>>;
  /** True once the mutating request was handed to the network; the only fact that makes a failure ambiguous. */
  sent: () => boolean;
}): Promise<Record<string, unknown>> {
  const { operation, targets, flags, store, checkScope, readState, send } = args;
  const rule = targetRule(store);
  if (!rule.valid(targets)) fail("VALIDATION_ERROR", `Supply ${rule.unique} targets${rule.total}`, rule.help);
  if (flags.has("--execute") && flags.has("--dry-run")) fail("VALIDATION_ERROR", "--execute cannot combine with --dry-run");
  checkScope();
  const current = await readState();
  const confirmation = `${operation} ${targets.join(",")}`;
  const preview = { operation, effect: "disruptive", targets, noop: current.noop, currentState: current.state, confirm: confirmation };
  if (!flags.has("--execute")) return { outcome: "preview", preview };
  if (current.noop) return { outcome: "noop", preview };
  if (!flags.has("--confirm")) fail("CONFIRM_REQUIRED", "Exact target confirmation is required", [`Repeat with --confirm '${confirmation}'`]);
  if (flags.get("--confirm") !== confirmation) fail("CONFIRM_MISMATCH", "Confirmation does not exactly match the operation and every target", [`Repeat with --confirm '${confirmation}'`]);
  checkScope();
  const auditId = randomUUID();
  const record = journal(store);
  const meta = { auditId, ...args.scope, operation, targets, effect: "disruptive" };
  record({ ...meta, kind: "intent" });
  let fresh: Awaited<ReturnType<typeof readState>>;
  // Every failure before the request reaches the network is journaled NOT_SENT and keeps its specific code.
  const notSent = (error: unknown) => {
    record({ ...meta, kind: "outcome", outcome: "NOT_SENT" });
    const reason = error instanceof AxiError ? error : new AxiError("The write stopped before its request", "NOT_SENT");
    const message = /nothing was sent/i.test(reason.message) ? reason.message : `Nothing was sent: ${reason.message}`;
    return Object.assign(new AxiError(message, reason.code, [`Audit ID: ${auditId}`, ...reason.suggestions]), { cause: error, outcome: "NOT_SENT" });
  };
  try { fresh = await readState(); checkScope(); }
  catch (error) { throw notSent(error); }
  if (fresh.noop) {
    record({ ...meta, kind: "outcome", outcome: "NOT_SENT" });
    return { outcome: "noop", preview, auditId };
  }
  const authorization: WriteAuthorization = Object.freeze({ operation, targets: Object.freeze([...targets]), ...args.scope });
  authorizations.add(authorization);
  let result: Record<string, unknown>;
  let scopeRevoked = false;
  try { result = await send(authorization, () => {
    try { checkScope(); }
    catch (error) { scopeRevoked = true; throw error; }
  }); }
  catch (error) {
    if (scopeRevoked || !args.sent()) throw notSent(error);
    record({ ...meta, kind: "outcome", outcome: "OUTCOME_UNKNOWN" });
    throw Object.assign(new AxiError("Action outcome is unknown; never replay automatically", "OUTCOME_UNKNOWN", [
      `Audit ID: ${auditId}`, "Inspect the write journal and read back every target before deciding what to do next",
    ]), { cause: error });
  }
  finally { authorizations.delete(authorization); }
  record({ ...meta, kind: "outcome", outcome: "accepted" });
  return { outcome: "accepted", auditId, ...result };
}

const entity = z.object({ entityInfo: z.object({ entityId: z.string(), saasEntityType: z.string() }),
  entityPayload: z.object({ isQuarantined: z.boolean().optional(), isRestored: z.boolean().optional() }),
  entityAvailableActions: z.array(z.object({ entityActionName: z.string() })) });
const task = z.object({ entityId: z.string(), taskId: z.union([z.string().regex(/^[A-Za-z0-9_-]+$/), z.number().int().nonnegative()]) });

const event = z.object({ eventId: z.string(), entityId: z.string(), state: z.string(),
  availableEventActions: z.array(z.object({ actionName: z.string(), actionParameter: z.record(z.string(), z.unknown()) })) });
const eventTask = task.extend({ eventId: z.string() });

export async function eventWriteCommand(flags: Flags, store: Store, transport?: Parameters<typeof gateway>[3]) {
  const targets = flags.get("--ids")?.split(",") ?? [];
  const action = flags.get("--name");
  const rule = targetRule(store);
  if (!rule.valid(targets) || targets.some((id) => !/^[A-Za-z0-9][A-Za-z0-9_-]{0,255}$/.test(id))
    || !action || !/^[a-z][A-Za-z0-9_-]{0,127}$/.test(action)) {
    return fail("VALIDATION_ERROR", `Supply --name <action> and --ids with ${rule.unique} comma-separated event IDs`, rule.help);
  }
  if (flags.has("--execute") && flags.has("--dry-run")) return fail("VALIDATION_ERROR", "--execute cannot combine with --dry-run");
  store.readOnly();
  const profile = store.select(store.load(flags.get("--config"), true).config, flags.get("--profile"));
  const operation = `event.action.${action}`;
  const checkScope = () => {
    requireWriteScope(store, profile, operation);
    const fresh = store.select(store.load(flags.get("--config"), true).config, flags.get("--profile"));
    if (JSON.stringify(fresh) !== JSON.stringify(profile)) fail("CONFIG_CHANGED", "Profile changed during the write; nothing was sent");
  };
  checkScope();
  const session = gateway(profile, store.credentials(profile, true), store.redactor, transport, true, mutationRequests(targets.length));
  const entities = new Map<string, string>();
  const readState = async () => {
    const states = [];
    for (const id of targets) {
      const page = await session.read({ path: `/event/${encodeURIComponent(id)}` });
      const parsed = event.safeParse(page.records[0]);
      if (page.records.length !== 1 || !parsed.success || parsed.data.eventId !== id) {
        throw responseInvalid("Event preflight returned a missing, mismatched or malformed event",
          { responseData: page.dataIsArray ? page.records : page.records[0] }, [["responseData"]]);
      }
      const value = parsed.data;
      const offered = value.availableEventActions.filter((item) => item.actionName === action);
      if (!offered.length) fail("ACTION_UNAVAILABLE", "Requested action is unavailable for an event target");
      // Guide pp.36-37 uses objects, but p.43 requires strings; never guess serialization.
      if (offered.length !== 1 || Object.keys(offered[0]!.actionParameter).length) {
        fail("ENDPOINT_UNVERIFIED", "Parameterized event actions require live commissioning through Artium", ["Run checkpoint-axi event show <id> to inspect available actions; parameter serialization is unverified (guide pages 36-37, 43)"]);
      }
      entities.set(id, value.entityId);
      states.push({ id, state: value.state, action });
    }
    return { noop: false, state: states };
  };
  return coordinateWrite({ operation, targets, flags, store, scope: { profile: profile.name, region: profile.region }, checkScope, readState, sent: session.mutationSent, send: async (authorization) => {
    const page = await session.eventAction(authorization, action, targets);
    const parsed = z.array(eventTask).safeParse(page.records);
    if (!parsed.success || parsed.data.length !== targets.length || new Set(parsed.data.map((item) => item.eventId)).size !== targets.length
      || parsed.data.some((item) => !targets.includes(item.eventId) || entities.get(item.eventId) !== item.entityId
        || store.redactor.text(String(item.taskId)) !== String(item.taskId))) {
      throw responseInvalid("Action response did not identify a task for every event target",
        { responseData: page.dataIsArray ? page.records : page.records[0] }, [["responseData"]]);
    }
    return { tasks: parsed.data.map((item) => ({ ...item, outcome: "accepted" })), help: ["Run checkpoint-axi task show <taskId> to inspect asynchronous execution; accepted does not mean completed"] };
  } });
}

export async function emailWriteCommand(name: "email quarantine" | "email restore", flags: Flags, store: Store, transport?: Parameters<typeof gateway>[3]) {
  const targets = flags.get("--ids")?.split(",") ?? [];
  const rule = targetRule(store);
  if (!rule.valid(targets) || targets.some((id) => !/^[A-Za-z0-9][A-Za-z0-9_-]{0,255}$/.test(id))) {
    return fail("VALIDATION_ERROR", `--ids must name ${rule.unique} comma-separated entity IDs`, rule.help);
  }
  if (flags.has("--execute") && flags.has("--dry-run")) return fail("VALIDATION_ERROR", "--execute cannot combine with --dry-run");
  store.readOnly();
  const loaded = store.load(flags.get("--config"), true);
  const profile = store.select(loaded.config, flags.get("--profile"));
  const operation = name.replace(" ", ".");
  const checkScope = () => {
    requireWriteScope(store, profile, operation);
    const fresh = store.select(store.load(flags.get("--config"), true).config, flags.get("--profile"));
    if (JSON.stringify(fresh) !== JSON.stringify(profile)) fail("CONFIG_CHANGED", "Profile changed during the write; nothing was sent");
  };
  checkScope();
  const session = gateway(profile, store.credentials(profile, true), store.redactor, transport, true, mutationRequests(targets.length));
  const action = name === "email quarantine" ? "quarantine" : "restore";
  let pending = targets;
  const readState = async () => {
    const states = [];
    for (const id of targets) {
      const page = await session.read({ path: `/search/entity/${encodeURIComponent(id)}` });
      const parsed = entity.safeParse(page.records[0]);
      if (page.records.length !== 1 || !parsed.success || parsed.data.entityInfo.entityId !== id
        || !["office365_emails_email", "google_mail_email"].includes(parsed.data.entityInfo.saasEntityType)) {
        throw responseInvalid("Email preflight returned a missing, mismatched or malformed entity",
          { responseData: page.dataIsArray ? page.records : page.records[0] }, [["responseData"]]);
      }
      const value = parsed.data;
      const noop = action === "quarantine" ? value.entityPayload.isQuarantined === true
        : value.entityPayload.isRestored === true && value.entityPayload.isQuarantined === false;
      if (!noop && !value.entityAvailableActions.some((item) => item.entityActionName === action)) fail("ACTION_UNAVAILABLE", "Requested action is unavailable for an email target");
      states.push({ id, noop, isQuarantined: value.entityPayload.isQuarantined, isRestored: value.entityPayload.isRestored });
    }
    pending = states.filter((state) => !state.noop).map((state) => state.id);
    return { noop: pending.length === 0, state: states };
  };
  return coordinateWrite({ operation, targets, flags, store, scope: { profile: profile.name, region: profile.region }, checkScope, readState, sent: session.mutationSent, send: async (authorization) => {
    const page = await session.emailAction(authorization, action, pending);
    const parsed = z.array(task).safeParse(page.records);
    if (!parsed.success || parsed.data.length !== pending.length || new Set(parsed.data.map((item) => item.entityId)).size !== pending.length
      || parsed.data.some((item) => !pending.includes(item.entityId) || store.redactor.text(String(item.taskId)) !== String(item.taskId))) {
      throw responseInvalid("Action response did not identify a task for every target",
        { responseData: page.dataIsArray ? page.records : page.records[0] }, [["responseData"]]);
    }
    return { tasks: parsed.data.map((item) => ({ ...item, outcome: "accepted" })), help: ["Run checkpoint-axi task show <taskId> to inspect asynchronous execution; accepted does not mean completed"] };
  } });
}
