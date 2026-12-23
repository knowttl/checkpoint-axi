import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { decode } from "@toon-format/toon";
import { main } from "../src/cli.js";
import { localFixture } from "./support/local-cli.js";
import { fakeGateway } from "./support/fake-gateway.js";

// Synthetic fixtures follow guide pages 9 (rate limits), 10-18 (GET search/entity) and 28-30 (POST action/entity).
const email = JSON.parse(readFileSync(new URL("./fixtures/email-page.json", import.meta.url), "utf8"));
const cleanups: (() => unknown | Promise<unknown>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); process.exitCode = 0; });
const ids = (count: number, length = 24) => Array.from({ length: count }, (_, index) => `synthetic-${String(index).padStart(length - 10, "0")}`);

type Hook = (state: { reads: number; clock: { now: number } }) => { status?: number; headers?: Record<string, string>; entityId?: string } | void;
async function setup(hook: Hook = () => {}) {
  const local = localFixture();
  cleanups.push(local.cleanup);
  local.env.CHECKPOINT_AXI_WRITE_LOG = join(local.directory, "writes.log");
  const clock = { now: 1_800_000_000_000 };
  const times: number[] = [];
  const state = { reads: 0, sends: 0, clock };
  const server = await fakeGateway((request, response, body) => {
    times.push(clock.now);
    if (request.url === "/auth/external") return response.end(JSON.stringify({ token: "synthetic-token-sentinel" }));
    const id = request.url?.match(/\/search\/entity\/([^/?]+)$/)?.[1];
    if (id) {
      state.reads++;
      const answer = hook(state);
      if (answer?.status) { response.writeHead(answer.status, answer.headers ?? {}); return response.end(); }
      const page = structuredClone(email);
      page.responseData[0].entityInfo.entityId = answer?.entityId ?? decodeURIComponent(id);
      return response.end(JSON.stringify(page));
    }
    state.sends++;
    const targets = (body as { requestData: { entityIds: string[] } }).requestData.entityIds;
    response.end(JSON.stringify({ responseEnvelope: { requestId: "00000000-0000-4000-8000-000000000006", responseCode: 0 }, responseData: targets.map((entityId, index) => ({ entityId, taskId: String(index + 1) })) }));
  });
  cleanups.push(server.close);
  const run = async (args: string[]) => {
    let output = "";
    await main(args, { credentials: local.context, transport: { agent: server.agent, now: () => clock.now, wait: async (ms: number) => { clock.now += ms; } }, stdout: { write: (chunk) => { output += chunk; } } });
    const code = process.exitCode ?? 0;
    process.exitCode = 0;
    return { code, output, data: decode(output) as Record<string, any> };
  };
  const journal = () => readFileSync(local.env.CHECKPOINT_AXI_WRITE_LOG!, "utf8").trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
  return { run, state, times, journal };
}
async function restore(cli: Awaited<ReturnType<typeof setup>>, targets: string[]) {
  const preview = await cli.run(["email", "restore", "--ids", targets.join(",")]);
  expect(preview.data.outcome).toBe("preview");
  cli.state.reads = 0;
  cli.times.length = 0;
  return cli.run(["email", "restore", "--ids", targets.join(","), "--execute", "--confirm", preview.data.preview.confirm]);
}

test("a deadline that passes after the last read stops before the send and is reported and journaled as not sent", async () => {
  const targets = ids(3);
  const cli = await setup((state) => { if (state.reads === 2 * targets.length) state.clock.now += 61_000; });
  const result = await restore(cli, targets);
  expect(cli.state.sends).toBe(0);
  expect(result.data.error).toMatchObject({ code: "TIME_BUDGET", outcome: "NOT_SENT", message: "Nothing was sent: Write session time budget exhausted" });
  expect(cli.journal().at(-1)).toMatchObject({ kind: "outcome", outcome: "NOT_SENT" });
});

test("a request budget spent on 429 retries stops before the send with advice to split the batch", async () => {
  const targets = ids(21);
  // Twelve 429 answers, at most two per read, use up the spare requests so the budget ends exactly at the send.
  const cli = await setup((state) => state.reads <= 18 && state.reads % 3 !== 0 ? { status: 429, headers: { "retry-after": "0" } } : undefined);
  const result = await restore(cli, targets);
  expect(cli.state.sends).toBe(0);
  expect(result.data.error).toMatchObject({ code: "REQUEST_BUDGET", outcome: "NOT_SENT", message: "Nothing was sent: Request budget exhausted" });
  expect(result.data.help).toEqual(expect.arrayContaining([expect.stringMatching(/^Split the batch/)]));
  expect(cli.journal().at(-1)).toMatchObject({ kind: "outcome", outcome: "NOT_SENT" });
});

test("an invalid answer to the last read stops before the send and keeps its issue paths", async () => {
  const cli = await setup((state) => state.reads === 2 ? { entityId: "synthetic-other" } : undefined);
  const result = await restore(cli, ids(1));
  expect(cli.state.sends).toBe(0);
  expect(result.data.error).toMatchObject({ code: "RESPONSE_INVALID", outcome: "NOT_SENT", issuePaths: ['$["responseData"]'] });
});

test("a few 429 answers before the send still leave room to send once", async () => {
  const targets = ids(21);
  const cli = await setup((state) => state.reads <= 6 && state.reads % 3 !== 0 ? { status: 429, headers: { "retry-after": "2" } } : undefined);
  const result = await restore(cli, targets);
  expect(result.data.outcome).toBe("accepted");
  expect(cli.state.sends).toBe(1);
});

const busiest = (times: number[], window: number) => Math.max(...times.map((start) => times.filter((time) => time >= start && time < start + window).length));

test("a write run keeps to 20 requests per second and 300 per minute, so about 140 targets fit in one run", async () => {
  const cli = await setup();
  const result = await restore(cli, ids(140));
  expect(result.data.outcome).toBe("accepted");
  expect(busiest(cli.times, 1_000)).toBeLessThanOrEqual(20);
  expect(busiest(cli.times, 60_000)).toBeLessThanOrEqual(300);
}, 30_000);

test("a batch too large for one minute of requests stops before the send instead of passing the vendor's rate limit", async () => {
  const cli = await setup();
  const result = await restore(cli, ids(200));
  expect(cli.state.sends).toBe(0);
  expect(result.data.error).toMatchObject({ outcome: "NOT_SENT", message: expect.stringMatching(/^Nothing was sent: /) });
  expect(result.data.help).toEqual(expect.arrayContaining([expect.stringMatching(/^Split the batch/)]));
  expect(busiest(cli.times, 60_000)).toBeLessThanOrEqual(300);
}, 30_000);

test("the preview confirmation is never cut, so a long batch can be executed with the text it gave", async () => {
  const cli = await setup();
  const targets = ids(20, 40);
  const preview = await cli.run(["email", "restore", "--ids", targets.join(",")]);
  expect(preview.data.preview.confirm).toBe(`email.restore ${targets.join(",")}`);
  const sent = await cli.run(["email", "restore", "--ids", targets.join(","), "--execute", "--confirm", preview.data.preview.confirm]);
  expect(sent.data.outcome).toBe("accepted");
  expect(cli.state.sends).toBe(1);
});

test.each([
  ["just under 64 KiB", 255, "preview"],
  ["just over 64 KiB", 256, "VALIDATION_ERROR"],
])("valid 256-character IDs totalling %s", async (_name, count, outcome) => {
  const cli = await setup();
  const targets = ids(count, 256);
  expect(Buffer.byteLength(targets.join(",")) <= 64 * 1024).toBe(count === 255);
  const result = await cli.run(["email", "restore", "--ids", targets.join(",")]);
  if (outcome === "preview") expect(result.data.outcome).toBe("preview");
  else {
    expect(result.data.error).toMatchObject({ code: outcome });
    expect(cli.times).toHaveLength(0);
  }
}, 30_000);
