import { expect, test } from "vitest";
import { SecretRedactor } from "../src/redact.js";

// The client secret and tokens in every percent-escape case. Every printed
// line and error passes through text(). Synthetic values only.
const secret = "synthetic?client>secret/1 two";
let count = 0;
const mixed = (text: string) => text.replace(/%[0-9A-F]{2}/g, (escape) => count++ % 2 ? escape.toLowerCase() : escape);
const lower = (text: string) => text.replace(/%[0-9A-F]{2}/g, (escape) => escape.toLowerCase());

test.each([["lowercase", lower], ["mixed-case", mixed]])("hides %s percent escapes of a registered secret", (_name, change) => {
  const redactor = new SecretRedactor();
  redactor.add(secret);
  const wrapped = change(encodeURIComponent(JSON.stringify({ accessKey: secret })));
  const text = `seen ${change(encodeURIComponent(secret))} and ${wrapped}`;
  expect(text).toMatch(/%[0-9a-f]{2}/);
  expect(redactor.text(text)).toBe(`seen ***redacted*** and ${wrapped.replace(/synthetic.*two/, "***redacted***")}`);
  expect(redactor.text(text)).not.toMatch(/synthetic/);
});

test("leaves other percent escapes as they were", () => {
  const redactor = new SecretRedactor();
  redactor.add(secret);
  expect(redactor.text("path%2fto%3Fq")).toBe("path%2fto%3Fq");
});

test.each(["%", "%2", "%2f", "%%", "100%a", "a%af"])("hides the secret right after %s, plain and percent-encoded", (before) => {
  for (const key of ["abc?def/ghi+1:2", "2f?bar>key/1+2", "key10?a>b/c+d~"]) {
    const redactor = new SecretRedactor();
    redactor.add(key);
    for (const form of [key, encodeURIComponent(key), mixed(encodeURIComponent(key)), lower(encodeURIComponent(key))]) {
      const shown = redactor.text(`x ${before}${form} ${before}`);
      expect(shown, `${before} ${form}`).toBe(`x ${before}***redacted*** ${before}`);
    }
  }
});

test("goes on one character after a failed anchor", () => {
  const redactor = new SecretRedactor();
  redactor.add("2/");
  expect(redactor.text("2%2%2F and 2%2%2f")).toBe("2%***redacted*** and 2%***redacted***");
});

test("matches letters outside an escape exactly", () => {
  const redactor = new SecretRedactor();
  redactor.add("abc?DEF");
  expect(redactor.text("abc%3fDEF")).toBe("***redacted***");
  expect(redactor.text("ABC%3fDEF")).toBe("ABC%3fDEF");
  redactor.add("ab?CDEFG");
  expect(redactor.text("ab%3fCDEFG")).toBe("***redacted***");
  expect(redactor.text("AB%3fCDEFG")).toBe("AB%3fCDEFG");
});

test("hides a value of 8 characters in base64, and a shorter one only in raw, escaped and encoded form", () => {
  const redactor = new SecretRedactor();
  redactor.add("eight888");
  redactor.add("seven77");
  expect(redactor.text(Buffer.from("eight888").toString("base64"))).toContain("***redacted***");
  expect(redactor.text(Buffer.from("seven77").toString("base64"))).toBe(Buffer.from("seven77").toString("base64"));
});

// Lengths 3n, 3n+1 and 3n+2. The last two end inside a base64 character, which then holds 2 or 4 bits of the secret.
const lengths = ["synthetic??>", "synthetic??>s", "synthetic??>s\u007f"];
const spellings: [string, (text: string) => string][] = [["base64", (text) => text], ["base64url", (text) => text.replaceAll("+", "-").replaceAll("/", "_")],
  ["percent-encoded base64", encodeURIComponent], ["lowercase percent-encoded base64", (text) => lower(encodeURIComponent(text))], ["JSON-escaped base64", (text) => text.replaceAll("/", "\\/")]];

test.each(lengths.flatMap((key) => spellings.map(([name, spell]) => ({ key, bytes: key.length, name, spell }))))("hides a $bytes byte secret in $name with its last character and padding", ({ key, spell }) => {
  const redactor = new SecretRedactor();
  redactor.add(key);
  expect(redactor.text(`a ${spell(Buffer.from(key).toString("base64"))} b`)).toBe("a ***redacted*** b");
});

test.each(lengths)("hides every character that ends the secret inside longer base64 text: %j", (key) => {
  const redactor = new SecretRedactor();
  redactor.add(key);
  for (const before of ["", "x", "xy"]) for (const after of ["", "\0", "tail", "\u00ff\u00ff"]) {
    const start = Math.ceil(before.length * 8 / 6), secretEnd = Math.ceil((before.length + key.length) * 8 / 6);
    const text = Buffer.concat([Buffer.from(before), Buffer.from(key), Buffer.from(after, "latin1")]).toString("base64");
    expect(redactor.text(text), `${before.length} before, ${after.length} after`).toBe(`${text.slice(0, start)}***redacted***${after ? text.slice(secretEnd) : ""}`);
  }
});

test("a base64 match does not swallow the start of another secret, and keeps a character that holds no secret bits", () => {
  const redactor = new SecretRedactor();
  redactor.add("synthetic??>s");
  redactor.add("czecond-secret");
  const core = Buffer.from("synthetic??>s").toString("base64").slice(0, 17);
  expect(redactor.text(`${core}czecond-secret`)).toBe("***redacted******redacted***");
  expect(redactor.text(`${core}!`)).toBe("***redacted***!");
  expect(redactor.text(`${core}A`)).toBe("***redacted***A");
});

test("two secrets that differ only in the bits of their last character are both hidden", () => {
  const redactor = new SecretRedactor();
  redactor.add("synthetic-key1");
  redactor.add("synthetic-key2");
  redactor.add("synthetic-key1");
  for (const key of ["synthetic-key1", "synthetic-key2"]) expect(redactor.text(Buffer.from(key).toString("base64"))).toBe("***redacted***");
});
