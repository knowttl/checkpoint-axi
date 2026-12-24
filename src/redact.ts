// Percent escapes compare with their hex digits in any case. Upper-casing
// them keeps every index, so a match in the copy is a match in the text.
const upperEscapes = (text: string): string => text.includes("%") ? text.replace(/%[0-9a-f]{1,2}/gi, (escape) => escape.toUpperCase()) : text;

// Replaces one form in one linear pass.
function replaceForm(text: string, form: string, replacement: string): string {
  if (!form.includes("%")) return text.split(form).join(replacement);
  const haystack = upperEscapes(text), needle = upperEscapes(form);
  let result = "", from = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, from)) {
    result += text.slice(from, at) + replacement;
    from = at + needle.length;
  }
  return result + text.slice(from);
}

export class SecretRedactor {
  private readonly secrets = new Set<string>();

  add(secret: string | undefined): void {
    if (!secret) return;
    this.secrets.add(secret);
    this.secrets.add(JSON.stringify(secret).slice(1, -1));
    if (secret.isWellFormed()) this.secrets.add(encodeURIComponent(secret));
  }

  text(value: string): string {
    for (const secret of [...this.secrets].sort((a, b) => b.length - a.length)) value = replaceForm(value, secret, "***redacted***");
    return value;
  }

  value(value: unknown): unknown {
    if (typeof value === "string") return this.text(value);
    if (Array.isArray(value)) return value.map((child) => this.value(child));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, child]) => [this.text(key), this.value(child)]));
    return value;
  }
}
