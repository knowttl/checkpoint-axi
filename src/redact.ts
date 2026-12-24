// Values shorter than this are hidden in plain, escaped and encoded form only,
// because their base64 cores would be too short to be unambiguous.
const MIN_ENCODED_SECRET = 8;

// A form to find in text. Its percent escapes match with their hex digits in
// any case, every other character exactly. The search looks for the longest
// part without such digits, so the text itself is never rewritten to match.
type Form = { text: string; anyCase: Set<number>; anchor: string; offset: number };

const compiled = new Map<string, Form>();
function compileForm(text: string): Form {
  const known = compiled.get(text);
  if (known) return known;
  const anyCase = new Set<number>();
  for (const { index } of text.matchAll(/%[0-9a-f]{2}/gi)) {
    for (const at of [index + 1, index + 2]) if (/[a-f]/i.test(text[at]!)) anyCase.add(at);
  }
  let offset = 0, length = 0;
  for (let start = 0, at = 0; at <= text.length; at++) {
    if (at < text.length && !anyCase.has(at)) continue;
    if (at - start > length) { offset = start; length = at - start; }
    start = at + 1;
  }
  const form = { text, anyCase, anchor: text.slice(offset, offset + length), offset };
  compiled.set(text, form);
  return form;
}

// Whether the form stands at this place in the text.
function formAt(text: string, at: number, form: Form): boolean {
  if (at < 0 || at + form.text.length > text.length) return false;
  for (let index = 0; index < form.text.length; index++) {
    const found = text[at + index]!, wanted = form.text[index]!;
    if (found !== wanted && !(form.anyCase.has(index) && found.toLowerCase() === wanted.toLowerCase())) return false;
  }
  return true;
}

function indexOfForm(text: string, form: Form, from: number): number {
  for (let at = text.indexOf(form.anchor, from + form.offset); at !== -1; at = text.indexOf(form.anchor, at + 1)) {
    if (formAt(text, at - form.offset, form)) return at - form.offset;
  }
  return -1;
}

// Replaces one form, left to right, up to where end() says the match stops. A
// random credential fails the comparison within a few characters, so only a
// form that repeats itself costs more time.
function replaceForm(text: string, form: string, replacement: string, end?: (text: string, from: number) => number): string {
  if (!end && !form.includes("%")) return text.split(form).join(replacement);
  const wanted = compileForm(form);
  let result = "", from = 0;
  for (let at = indexOfForm(text, wanted, 0); at !== -1; at = indexOfForm(text, wanted, from)) {
    result += text.slice(from, at) + replacement;
    from = at + form.length;
    if (end) from = end(text, from);
  }
  return result + text.slice(from);
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const TAIL = /([\w+/-]|\\\/|%2b|%2f)(?:=|%3d){0,2}/iy;
const spelled: Record<string, string> = { "-": "+", "_": "/", "\\/": "/", "%2b": "+", "%2f": "/" };

export class SecretRedactor {
  // Each form, with the base64 characters that hold the secret's last bits when it ends inside one.
  private readonly secrets = new Map<string, string>();

  private register(form: string, tail = ""): void {
    const known = this.secrets.get(form) ?? "";
    this.secrets.set(form, known.includes(tail) ? known : known + tail);
  }

  // Where a match ends once it takes in the tail character and its padding.
  // Another secret that starts there stays whole, so that it is still found.
  private tailEnd(text: string, from: number, tail: string): number {
    TAIL.lastIndex = from;
    const [match, char] = TAIL.exec(text) ?? [];
    if (!match || !tail.includes(spelled[char!.toLowerCase()] ?? char!)) return from;
    for (let at = from; at < from + match.length; at++) {
      for (const form of this.secrets.keys()) if (formAt(text, at, compileForm(form))) return at;
    }
    return from + match.length;
  }

  add(secret: string | undefined, base64 = true): void {
    if (!secret) return;
    this.register(secret);
    this.register(JSON.stringify(secret).slice(1, -1));
    if (secret.isWellFormed()) this.register(encodeURIComponent(secret));
    if (!base64 || secret.length < MIN_ENCODED_SECRET) return;
    const bytes = Buffer.from(secret);
    // Each of the three byte alignments gives a stable core inside longer base64 text.
    for (const offset of [0, 1, 2]) {
      const encoded = Buffer.concat([Buffer.alloc(offset), bytes]).toString("base64");
      const end = Math.floor((offset + bytes.length) * 8 / 6);
      const core = encoded.slice(Math.ceil(offset * 8 / 6), end);
      // One or two bytes past a group of three leave 2 or 4 secret bits at the top of the next character.
      const over = (offset + bytes.length) % 3, first = BASE64.indexOf(encoded[end]!);
      const tail = over ? BASE64.slice(first, first + (over === 1 ? 16 : 4)) : "";
      for (const form of [core, core.replaceAll("+", "-").replaceAll("/", "_"), encodeURIComponent(core), core.replaceAll("/", "\\/")]) this.register(form, tail);
    }
  }

  text(value: string): string {
    for (const [form, tail] of [...this.secrets].sort(([a], [b]) => b.length - a.length)) {
      value = replaceForm(value, form, "***redacted***", tail ? (text, from) => this.tailEnd(text, from, tail) : undefined);
    }
    return value;
  }

  value(value: unknown): unknown {
    if (typeof value === "string") return this.text(value);
    if (Array.isArray(value)) return value.map((child) => this.value(child));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, child]) => [this.text(key), this.value(child)]));
    return value;
  }
}
