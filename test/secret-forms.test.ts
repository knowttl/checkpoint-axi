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
