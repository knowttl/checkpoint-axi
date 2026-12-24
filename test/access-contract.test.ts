import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { decode } from "@toon-format/toon";
import { main } from "../src/cli.js";
import { localFixture } from "./support/local-cli.js";
import { fakeGateway } from "./support/fake-gateway.js";

// Synthetic fixtures follow guide pages 10-18 (GET search/entity), 28-30 (POST action/entity) and 131-132 (GET download/entity).
const email = JSON.parse(readFileSync(new URL("./fixtures/email-page.json", import.meta.url), "utf8"));
const content = Buffer.from("synthetic message bytes");
const sha256 = createHash("sha256").update(content).digest("hex");
const environment = { CHECKPOINT_AXI_REGION: "eu", CHECKPOINT_AXI_CLIENT_ID: "synthetic-env-client", CHECKPOINT_AXI_CLIENT_SECRET: "synthetic-env-secret", CHECKPOINT_AXI_SCOPE: "synthetic:scope" };
const cleanups: (() => unknown | Promise<unknown>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); process.exitCode = 0; });

function entity(id: string) {
  const page = structuredClone(email);
  page.responseData[0].entityInfo.entityId = id;
  return page;
}

async function setup(profile: Record<string, unknown> = {}, env: Record<string, string> = {}) {
  const local = localFixture();
  cleanups.push(local.cleanup);
  Object.assign(local.profile.profiles.example, { scope: "synthetic:scope", ...profile });
  local.save();
  local.env.CHECKPOINT_AXI_WRITE_LOG = join(local.directory, "writes.log");
  Object.assign(local.env, env);
  const requests: string[] = [];
  const server = await fakeGateway((request, response, body) => {
    requests.push(request.url!);
    if (request.url === "/auth/external") return response.end(JSON.stringify({ token: "synthetic-token-sentinel" }));
    if (request.url?.includes("/download/")) { response.writeHead(200, { "x-av-sha256": sha256 }); return response.end(content); }
    const id = request.url?.match(/\/search\/entity\/([^/?]+)$/)?.[1];
    if (id) return response.end(JSON.stringify(entity(decodeURIComponent(id))));
    const ids = (body as { requestData: { entityIds: string[] } }).requestData.entityIds;
    response.end(JSON.stringify({ responseEnvelope: { requestId: "00000000-0000-4000-8000-000000000006", responseCode: 0 }, responseData: ids.map((entityId, index) => ({ entityId, taskId: String(index + 1) })) }));
  });
  cleanups.push(server.close);
  const run = async (args: string[]) => {
    let output = "";
    await main(args, { credentials: local.context, transport: { agent: server.agent }, stdout: { write: (chunk) => { output += chunk; } } });
    const code = process.exitCode ?? 0;
    process.exitCode = 0;
    return { code, output, data: decode(output) as Record<string, any> };
  };
  return { local, requests, run };
}

async function restore(cli: Awaited<ReturnType<typeof setup>>, ids = ["synthetic-email-1"]) {
  const preview = await cli.run(["email", "restore", "--ids", ids.join(",")]);
  if (preview.data.outcome !== "preview") return { preview, sent: undefined };
  return { preview, sent: await cli.run(["email", "restore", "--ids", ids.join(","), "--execute", "--confirm", preview.data.preview.confirm]) };
}

test.each([
  ["a file profile with no setting", {}, {}],
  ["allowWrites true without a list", { writes: { allowWrites: true } }, {}],
  ["an environment profile with no setting", {}, environment],
  ["an explicit read-only false", {}, { CHECKPOINT_AXI_READ_ONLY: "false" }],
])("%s allows writes, still through preview and exact confirmation", async (_name, profile, env) => {
  const cli = await setup(profile, env);
  const { preview, sent } = await restore(cli);
  expect(preview.data).toMatchObject({ outcome: "preview", preview: { confirm: "email.restore synthetic-email-1" } });
  expect(sent?.data).toMatchObject({ outcome: "accepted", auditId: expect.any(String) });
  expect(cli.requests.filter((path) => path.endsWith("/action/entity"))).toHaveLength(1);
  expect((await cli.run(["auth", "status"])).data).toMatchObject({ readOnly: false });
});

test.each([
  ["read-only override", { writes: { allowWrites: true } }, { CHECKPOINT_AXI_READ_ONLY: "true" }, "WRITES_DISABLED", /CHECKPOINT_AXI_READ_ONLY/],
  ["read-only override on an environment profile", {}, { ...environment, CHECKPOINT_AXI_READ_ONLY: "1" }, "WRITES_DISABLED", /CHECKPOINT_AXI_READ_ONLY/],
  ["allowWrites false", { writes: { allowWrites: false } }, {}, "WRITES_DISABLED", /allowWrites is false/],
  ["an operations list without the operation", { writes: { operations: ["email.quarantine"] } }, {}, "OPERATION_NOT_WRITABLE", /Add "email.restore"/],
  ["an empty operations list", { writes: { allowWrites: true, operations: [] } }, {}, "OPERATION_NOT_WRITABLE", /Add "email.restore"/],
])("%s refuses writes before authentication and names the setting", async (_name, profile, env, code, hint) => {
  const cli = await setup(profile, env);
  const result = await cli.run(["email", "restore", "--ids", "synthetic-email-1"]);
  expect(result.data).toMatchObject({ error: { code }, help: [expect.stringMatching(hint)] });
  expect(cli.requests).toEqual([]);
  const listed = (profile as { writes?: { operations?: string[] } }).writes?.operations;
  expect((await cli.run(["auth", "status"])).data).toMatchObject({ readOnly: !listed?.length });
});

test("an operations list keeps exactly its operations", async () => {
  const cli = await setup({ writes: { operations: ["email.restore"] } });
  expect((await restore(cli)).sent?.data).toMatchObject({ outcome: "accepted" });
  expect((await cli.run(["email", "quarantine", "--ids", "synthetic-email-1"])).data).toMatchObject({ error: { code: "OPERATION_NOT_WRITABLE" } });
});

test("sends more than twenty targets in one batch, because the guide sets no maximum", async () => {
  const cli = await setup();
  const ids = Array.from({ length: 25 }, (_, index) => `synthetic-email-${index + 1}`);
  const { sent } = await restore(cli, ids);
  expect(sent?.data).toMatchObject({ outcome: "accepted", tasks: expect.any(Array) });
  expect(sent?.data.tasks).toHaveLength(25);
  expect(cli.requests.filter((path) => path.endsWith("/action/entity"))).toHaveLength(1);
});

test.each([
  ["no setting", {}, {}, true],
  ["an environment profile", {}, environment, true],
  ["read-only, because a download only reads", {}, { CHECKPOINT_AXI_READ_ONLY: "true" }, true],
  ["allow false", { downloads: { allow: false } }, {}, false],
])("email download with %s", async (_name, profile, env, allowed) => {
  const cli = await setup(profile, env);
  const out = join(cli.local.directory, "message.eml");
  const result = await cli.run(["email", "download", "synthetic-email-1", "--out", out]);
  if (allowed) expect(result.data).toMatchObject({ path: out, size: content.length, sha256 });
  else {
    expect(result.data).toMatchObject({ error: { code: "DOWNLOADS_DISABLED" } });
    expect(cli.requests).toEqual([]);
  }
  expect(existsSync(out)).toBe(allowed);
});

// The hosted marker only limits targets per write (hosted-runs.test.ts). Artium writes every hosted profile with downloads.allow false for tool runs,
// sets CHECKPOINT_AXI_READ_ONLY=true unless the stored credential sets writes.allowWrites true, and its stored
// credential schema requires an operations list with allowWrites. These are the three shapes a hosted run receives.
test("a hosted run whose credential has no write setting still refuses writes and downloads", async () => {
  const cli = await setup({ downloads: { allow: false } }, { CHECKPOINT_AXI_READ_ONLY: "true" });
  expect((await cli.run(["email", "restore", "--ids", "synthetic-email-1"])).data).toMatchObject({ error: { code: "WRITES_DISABLED" } });
  expect((await cli.run(["email", "download", "synthetic-email-1", "--out", join(cli.local.directory, "message.eml")])).data).toMatchObject({ error: { code: "DOWNLOADS_DISABLED" } });
  expect(cli.requests).toEqual([]);
});

test("a hosted run with Artium's selected operations allows exactly those operations", async () => {
  const cli = await setup({ downloads: { allow: false }, writes: { allowWrites: true, operations: ["email.restore"] } }, { CHECKPOINT_AXI_READ_ONLY: "false" });
  expect((await restore(cli)).sent?.data).toMatchObject({ outcome: "accepted" });
  expect((await cli.run(["email", "quarantine", "--ids", "synthetic-email-1"])).data).toMatchObject({ error: { code: "OPERATION_NOT_WRITABLE" } });
});

test("a hosted artifact transfer downloads but cannot write", async () => {
  const cli = await setup({ downloads: { allow: true }, writes: { allowWrites: false, operations: [] } }, { CHECKPOINT_AXI_READ_ONLY: "true" });
  const out = join(cli.local.directory, "message.eml");
  expect((await cli.run(["email", "download", "synthetic-email-1", "--out", out])).data).toMatchObject({ path: out });
  expect((await cli.run(["email", "restore", "--ids", "synthetic-email-1"])).data).toMatchObject({ error: { code: "WRITES_DISABLED" } });
});
