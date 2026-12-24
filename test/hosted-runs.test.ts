import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { decode } from "@toon-format/toon";
import { main } from "../src/cli.js";
import { localFixture } from "./support/local-cli.js";
import { fakeGateway } from "./support/fake-gateway.js";

// Expected refusals, hints and help texts are those of release 0.1.6, which refused more than 20 targets per write.
// Fixtures follow guide pages 10-18, 28-30, 34-45 and 97-98.
const page = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const email = page("email-page"), event = page("event-page"), acknowledgement = page("event-action-page");
const SECTOOLS_HELP = "Run checkpoint-axi exception create --help; live response identities remain unverified until commissioning through Artium";
const commands = [
  { command: ["email", "quarantine"], rest: [], operation: "email.quarantine", field: "entityIds", refusal: "--ids must name 1-20 unique comma-separated entity IDs", help: [] },
  { command: ["email", "restore"], rest: [], operation: "email.restore", field: "entityIds", refusal: "--ids must name 1-20 unique comma-separated entity IDs", help: [] },
  { command: ["event", "action"], rest: ["--name", "dismiss"], operation: "event.action.dismiss", field: "eventIds", refusal: "Supply --name <action> and --ids with 1-20 unique comma-separated event IDs", help: [] },
  { command: ["exception", "remove-items", "click-time"], rest: [], operation: "exception.click-time.remove-items", field: "listItemIds", refusal: "Supply --ids with 1-20 unique comma-separated item IDs", help: [SECTOOLS_HELP] },
];
const cleanups: (() => unknown | Promise<unknown>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); process.exitCode = 0; });
const ids = (count: number) => Array.from({ length: count }, (_, index) => `synthetic-${index + 1}`);

async function setup(env: Record<string, string>, operations = commands.map((entry) => entry.operation)) {
  const local = localFixture();
  cleanups.push(local.cleanup);
  local.profile.profiles.example.writes = { allowWrites: true, operations };
  local.save();
  const log = join(local.directory, "writes.log");
  Object.assign(local.env, { CHECKPOINT_AXI_WRITE_LOG: log }, env);
  const requests: { method: string; path: string; body: any }[] = [];
  const envelope = (responseData: unknown) => JSON.stringify({ responseEnvelope: { requestId: "00000000-0000-4000-8000-000000000006", responseCode: 0 }, responseData });
  const server = await fakeGateway((request, response, body: any) => {
    const path = request.url!, id = path.split("/").at(-1)!;
    requests.push({ method: request.method!, path, body });
    if (path === "/auth/external") return response.end(JSON.stringify({ token: "synthetic-token-sentinel" }));
    if (path.includes("/search/entity/")) {
      const found = structuredClone(email.responseData[0]);
      found.entityInfo.entityId = id;
      Object.assign(found.entityPayload, { isQuarantined: false, isRestored: false });
      found.entityAvailableActions = [{ entityActionName: "quarantine" }, { entityActionName: "restore" }];
      return response.end(envelope([found]));
    }
    if (request.method === "GET") return response.end(envelope([{ ...event.responseData[0], eventId: id }]));
    const data = body.requestData;
    if (data.entityIds) return response.end(envelope(data.entityIds.map((entityId: string) => ({ entityId, taskId: "123456" }))));
    if (data.eventIds) return response.end(envelope(data.eventIds.map((eventId: string) => ({ ...acknowledgement.responseData[0], eventId }))));
    response.end(JSON.stringify({ provisional: "synthetic acknowledgement" }));
  });
  cleanups.push(server.close);
  const clock = { now: Date.now() };
  return { requests, log, run: async (args: string[]) => {
    let output = "";
    await main(args, { credentials: local.context, transport: { agent: server.agent, now: () => clock.now, wait: async (ms: number) => { clock.now += ms; } }, stdout: { write: (chunk) => { output += chunk; } } });
    const code = process.exitCode ?? 0;
    process.exitCode = 0;
    return { code, data: decode(output) as Record<string, any> };
  } };
}

const runs = commands.flatMap((entry) => [
  { ...entry, name: entry.command.join(" "), where: "hosted", env: { CHECKPOINT_AXI_HOSTED: "1" }, count: 20, allowed: true },
  { ...entry, name: entry.command.join(" "), where: "hosted", env: { CHECKPOINT_AXI_HOSTED: "1" }, count: 21, allowed: false },
  { ...entry, name: entry.command.join(" "), where: "not hosted", env: {}, count: 20, allowed: true },
  { ...entry, name: entry.command.join(" "), where: "not hosted", env: {}, count: 21, allowed: true },
]);
test.each(runs)("$name $where with $count targets, allowed: $allowed", async ({ command, rest, operation, field, refusal, help, env, count, allowed }) => {
  const cli = await setup(env as Record<string, string>);
  const targets = ids(count), args = [...command, "--ids", targets.join(","), ...rest];
  const preview = await cli.run(args);
  const sent = await cli.run([...args, "--execute", "--confirm", `${operation} ${targets.join(",")}`]);
  if (!allowed) {
    for (const result of [preview, sent]) expect(result).toEqual({ code: 2, data: { error: { code: "VALIDATION_ERROR", message: refusal }, help } });
    expect(cli.requests).toEqual([]);
    expect(existsSync(cli.log)).toBe(false);
    return;
  }
  expect(preview).toMatchObject({ code: 0, data: { outcome: "preview", preview: { operation, targets } } });
  expect(sent).toMatchObject({ code: 0, data: { outcome: "accepted" } });
  expect(cli.requests.filter(({ method, path }) => method === "POST" && path !== "/auth/external").map(({ body }) => body.requestData[field])).toEqual([targets]);
});

test.each([
  { args: ["email", "restore", "--ids", "synthetic-1"], help: [] },
  { args: ["event", "action", "--ids", "synthetic-1", "--name", "dismiss"], help: [] },
  { args: ["exception", "remove-items", "click-time", "--ids", "synthetic-1"], help: [SECTOOLS_HELP] },
  { args: ["exception", "remove", "phishing-allow", "synthetic-1"], help: ["Run checkpoint-axi exception create --help; inspect the preview before execution"] },
])("a hosted write that is not enabled keeps the earlier hint: $args.0 $args.1 $args.2", async ({ args, help }) => {
  const unlisted = await setup({ CHECKPOINT_AXI_HOSTED: "1" }, ["email.quarantine"]);
  expect((await unlisted.run(args)).data).toEqual({ error: { code: "OPERATION_NOT_WRITABLE", message: "Operation is outside the selected profile's exact write scope" }, help });
  const forced = await setup({ CHECKPOINT_AXI_HOSTED: "1", CHECKPOINT_AXI_READ_ONLY: "true" });
  expect((await forced.run(args)).data).toEqual({ error: { code: "WRITES_DISABLED", message: "Writes are disabled for the selected profile" }, help });
  expect([...unlisted.requests, ...forced.requests]).toEqual([]);
});

test("hosted help names the 20 target limit, and other help does not", async () => {
  const hosted = await setup({ CHECKPOINT_AXI_HOSTED: "1" }), native = await setup({});
  const removeItems = "Preview or remove 1-20 click-time items by caller-supplied IDs; existence is unverified (guide pages 97-98)";
  const shown = async (cli: typeof hosted) => Object.fromEntries(await Promise.all(commands.map(async ({ command }) => {
    const name = command.slice(0, 2).join(" ");
    return [name, (await cli.run([...name.split(" "), "--help"])).data.flags.ids];
  })));
  expect(await shown(hosted)).toEqual({
    "email quarantine": "Required comma-separated unique entity IDs; maximum 20",
    "email restore": "Required comma-separated unique entity IDs; maximum 20",
    "event action": "Required comma-separated unique event IDs; maximum 20",
    "exception remove-items": "Required 1-20 unique comma-separated click-time item IDs",
  });
  for (const text of Object.values(await shown(native))) expect(text).not.toContain("20");
  expect((await hosted.run(["exception", "remove-items", "--help"])).data.description).toBe(removeItems);
  expect((await hosted.run(["--help"])).data.commands["exception remove-items"]).toBe(removeItems);
  expect((await native.run(["--help"])).data.commands["exception remove-items"]).not.toContain("20");
});

test("an invalid hosted marker refuses a write before any request and still lets help answer", async () => {
  const cli = await setup({ CHECKPOINT_AXI_HOSTED: "yes" }, ["email.restore", "exception.phishing-allow.remove"]);
  for (const args of [["email", "restore", "--ids", "synthetic-1"], ["exception", "remove", "phishing-allow", "synthetic-1"]]) {
    expect(await cli.run(args)).toMatchObject({ code: 1, data: { error: { code: "CONFIG_INVALID", message: "Hosted marker must be 1, true, 0 or false" } } });
  }
  expect(cli.requests).toEqual([]);
  expect(await cli.run(["email", "restore", "--help"])).toMatchObject({ code: 0, data: { command: "email restore" } });
});
