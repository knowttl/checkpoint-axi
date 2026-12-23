import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { decode } from "@toon-format/toon";
import { main } from "../src/cli.js";
import { catalogue, commandEffect } from "../src/catalogue.js";
import { localFixture } from "./support/local-cli.js";
import { fakeGateway } from "./support/fake-gateway.js";

const email = JSON.parse(readFileSync(new URL("./fixtures/email-page.json", import.meta.url), "utf8"));
const cleanups: (() => unknown | Promise<unknown>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); process.exitCode = 0; });

async function run(args: string[], handler: Parameters<typeof fakeGateway>[0]) {
  const local = localFixture();
  cleanups.push(local.cleanup);
  local.profile.profiles.example.writes = { allowWrites: true, operations: ["email.restore"] };
  local.save();
  local.env.CHECKPOINT_AXI_WRITE_LOG = join(local.directory, "writes.log");
  const server = await fakeGateway(handler);
  cleanups.push(server.close);
  let output = "";
  await main(args, { credentials: local.context, transport: { agent: server.agent }, stdout: { write: (chunk) => { output += chunk; } } });
  process.exitCode = 0;
  return decode(output) as Record<string, any>;
}

test("publishes one effect per command and labels every confirmed command a write", () => {
  const published = (JSON.parse(readFileSync("inventory/commands.json", "utf8")) as { commands: { command: string; effect: string }[] }).commands;
  expect(published.map(({ command }) => command).sort()).toEqual(Object.keys(catalogue).sort());
  for (const { command, effect } of published) {
    expect(effect, command).toBe(commandEffect(command));
    expect(effect === "write", command).toBe(Object.hasOwn(catalogue[command as keyof typeof catalogue].flags, "execute"));
  }
  expect(commandEffect("email download")).toBe("read");
  expect(commandEffect("a future command")).toBe("write");
});

test("help reports the effect", async () => {
  const handler: Parameters<typeof fakeGateway>[0] = (_request, response) => response.end("{}");
  expect(await run(["email", "restore", "--help"], handler)).toMatchObject({ command: "email restore", effect: "write" });
  expect(await run(["email", "show", "--help"], handler)).toMatchObject({ command: "email show", effect: "read" });
});

test("passes on the vendor's refusal of a confirmed write", async () => {
  const sent: string[] = [];
  const result = await run(["email", "restore", "--ids", "synthetic-email-1", "--execute", "--confirm", "email.restore synthetic-email-1"], (request, response) => {
    if (request.url === "/auth/external") return response.end(JSON.stringify({ token: "synthetic-token-sentinel" }));
    if (request.url?.includes("/search/entity/")) return response.end(JSON.stringify(email));
    sent.push(request.url!);
    response.statusCode = 403;
    response.end(JSON.stringify({ responseEnvelope: { responseCode: 403, responseText: "Forbidden" } }));
  });
  expect(sent).toHaveLength(1);
  expect(result.error).toMatchObject({ code: "OUTCOME_UNKNOWN", vendorStatus: 403 });
});
