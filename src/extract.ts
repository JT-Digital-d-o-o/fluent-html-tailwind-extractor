/**
 * Per-content extraction — finds the Tailwind classes a fluent-html source file
 * will emit at render time. **v4-native, vocab-driven:** the method↔class
 * mapping is `classVocab` + `emitClasses` imported from `fluent-html/class-vocab`
 * (the single source of truth, C-05). There is no local method table to drift.
 *
 * @module
 */
import { classVocab, emitClasses, variantKeySpecs, DIRECT_VARIANTS } from "fluent-html/class-vocab";
import type { VariantKeySpec } from "fluent-html/class-vocab";

const VOCAB_BY_METHOD = new Map(classVocab.map((def) => [def.method, def]));

/** Object-variant style keys → their emit spec (shared derivation, C-05). */
const KEY_SPECS: ReadonlyMap<string, VariantKeySpec> = new Map(variantKeySpecs.map((s) => [s.key, s]));

/** Tier-1 variant method/nested-key names → Tailwind prefix (`xl2` → `2xl`). */
const TIER1: Readonly<Record<string, string>> = DIRECT_VARIANTS;

/** A fluent styling call whose argument(s) the static scanner couldn't resolve to a literal. */
export type UnresolvedCall = { readonly file?: string; readonly method: string; readonly argText: string };

/**
 * Strip `//` line and block comments so documentation mentioning a fluent call
 * (`// .maxW(width) is invisible to Oxide`) isn't scanned — it would safelist a
 * phantom class or, worse, fail `onUnresolved: "error"` on a non-existent call.
 * String/template literals are preserved (so `"https://…"` keeps its `//`).
 */
export function stripComments(content: string): string {
  return content.replace(
    /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (_m, stringLiteral) => stringLiteral ?? "",
  );
}

/**
 * Strip TypeScript `as` cast expressions so they don't break literal-arg parsing.
 * Handles: `as const`, `as SomeType`, `as Type<Generic>`, `as "literal"`.
 */
export function stripTypeCasts(content: string): string {
  return content.replace(/\s+as\s+(?:const|"[^"]*"|'[^']*'|[A-Za-z_]\w*(?:<[^>]*>)?)/g, "");
}

/** Find the index of the `)` matching the `(` at `openIndex`, skipping strings/templates. */
function findMatchingParen(content: string, openIndex: number): number {
  let depth = 1;
  for (let i = openIndex + 1; i < content.length; i++) {
    const ch = content[i];
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return i;
    } else if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < content.length && content[i] !== quote) {
        if (content[i] === "\\") i++;
        i++;
      }
    } else if (ch === "`") {
      i++;
      while (i < content.length && content[i] !== "`") {
        if (content[i] === "\\") i++;
        i++;
      }
    }
  }
  return -1;
}

/** Split an argument list on top-level commas (respecting quotes, parens, and brackets). */
function splitTopLevel(argText: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < argText.length; i++) {
    const ch = argText[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    else if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < argText.length && argText[i] !== quote) {
        if (argText[i] === "\\") i++;
        i++;
      }
    } else if (ch === "," && depth === 0) {
      parts.push(argText.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(argText.slice(start));
  return parts;
}

/** Parse an argument list to string literals/numbers, or `null` if any arg is non-literal. */
function parseLiteralArgs(argText: string): string[] | null {
  const trimmed = argText.trim();
  if (trimmed === "") return [];
  const out: string[] = [];
  for (const raw of splitTopLevel(trimmed)) {
    const t = raw.trim();
    const dq = /^"([^"]*)"$/.exec(t);
    const sq = dq ? null : /^'([^']*)'$/.exec(t);
    if (dq) out.push(dq[1]!);
    else if (sq) out.push(sq[1]!);
    else if (/^-?\d+(?:\.\d+)?$/.test(t)) out.push(t);
    else return null; // variable / expression / call — not statically resolvable
  }
  return out;
}

/**
 * Arg counts a vocab emit-shape legitimately accepts. A wrong count means the
 * `.method(` text match isn't actually this fluent utility — e.g. the v6
 * form-binding `f.hidden(name, value)` (2 args) vs the 0-arg display `.hidden()`,
 * or `f.select(name, options[])` (2 args) vs the 1-arg user-select `.select(v)`.
 * `custom` arity is opaque (explicit emit fn) → left unguarded.
 */
function arityOk(kind: string, n: number): boolean {
  switch (kind) {
    // Fixed-arity shapes — a mismatch is definitely a name collision.
    case "static": return n === 0; // `.hidden()`  (not form-binding `f.hidden(a,b)`)
    case "prefix": // `.select("none")`  (not form-binding `f.select(name, opts)`)
    case "value": return n === 1;
    // Variable-arity shapes (`.rounded("t","lg")`, `.p("x","4")`, `.w("px",180)`)
    // and `custom` — opaque arity, leave unguarded to never drop a legit class.
    default: return true;
  }
}

/** Scan every `.method(` call for one vocab method; classify each site as resolved or unresolved. */
function scanMethod(content: string, method: string): { classes: string[]; unresolved: string[] } {
  const def = VOCAB_BY_METHOD.get(method)!;
  const classes: string[] = [];
  const unresolved: string[] = [];
  const callRe = new RegExp(`\\.${method}\\s*\\(`, "g");
  let m: RegExpExecArray | null;
  while ((m = callRe.exec(content)) !== null) {
    // Receiver guard: a fluent method is never called on a Capitalized
    // namespace/class, so skip static-method collisions like `Buffer.from(…)`,
    // `Readable.from(…)`, `Array.from(…)` that share a vocab method name.
    let r = m.index - 1;
    while (r >= 0 && /[\w$]/.test(content[r]!)) r--;
    if (/^[A-Z]/.test(content.slice(r + 1, m.index))) continue;

    const parenStart = content.indexOf("(", m.index);
    const parenEnd = findMatchingParen(content, parenStart);
    if (parenEnd === -1) continue;
    const argText = content.slice(parenStart + 1, parenEnd);

    // Arity guard: a wrong arg count means the name collided with a non-utility
    // call (see {@link arityOk}) — skip rather than mis-flag it as unresolved.
    const argCount = argText.trim() === "" ? 0 : splitTopLevel(argText).length;
    if (!arityOk(def.emit.kind, argCount)) continue;

    const args = parseLiteralArgs(argText);
    if (args === null) unresolved.push(argText.trim());
    else classes.push(...emitClasses(def.emit, args));
  }
  return { classes, unresolved };
}

/** Extract classes from `.setClass("…")` / `.addClass("…")` literal calls. */
function extractDirectClasses(content: string): string[] {
  const classes: string[] = [];
  const regex = /\.(?:setClass|addClass)\s*\(\s*["']([^"']+)["']\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    classes.push(...match[1]!.split(/\s+/).filter(Boolean));
  }
  return classes;
}

/**
 * Parse one variant-object value expression into emit args.
 *  - `true` → `[]` (flag / bare form); `false` / `undefined` → skip (no class)
 *  - string / number literal → one arg
 *  - `[…]` tuple of literals → its members
 *  - `{…}` → nested variant object (caller recurses)
 *  - anything else (variable, ternary, call) → unresolved
 */
type ParsedValue =
  | { kind: "args"; args: string[] }
  | { kind: "skip" }
  | { kind: "nested"; body: string }
  | { kind: "unresolved" };

function parseVariantValue(valueText: string): ParsedValue {
  const t = valueText.trim();
  if (t === "true") return { kind: "args", args: [] };
  if (t === "false" || t === "undefined") return { kind: "skip" };
  const single = parseLiteralArgs(t);
  if (single !== null && single.length === 1) return { kind: "args", args: single };
  if (t.startsWith("[") && t.endsWith("]")) {
    const members = parseLiteralArgs(t.slice(1, -1));
    return members === null ? { kind: "unresolved" } : { kind: "args", args: members };
  }
  if (t.startsWith("{") && t.endsWith("}")) return { kind: "nested", body: t.slice(1, -1) };
  return { kind: "unresolved" };
}

/**
 * Emit the classes of one variant-object body under `prefix`, recursing into
 * nested tier-1 keys (`.md({ hover: { bg } })` → `md:hover:bg-…`). Keys that
 * are neither style keys nor tier-1 names are skipped silently — TypeScript
 * already rejects them in real fluent code, so a match here is a same-named
 * non-fluent call. Spreads and non-literal values on real style keys are
 * reported unresolved (covered by `staticManifest`).
 */
function extractVariantObjectBody(
  body: string,
  prefix: string,
  classes: string[],
  unresolved: UnresolvedCall[],
  file: string | undefined,
): void {
  if (body.trim() === "") return;
  for (const raw of splitTopLevel(body)) {
    const entry = raw.trim();
    if (entry === "") continue;
    if (entry.startsWith("...")) {
      unresolved.push({ ...(file !== undefined ? { file } : {}), method: `variant-object spread under ${prefix}:`, argText: entry });
      continue;
    }
    const m = /^(?:"([^"]+)"|'([^']+)'|([A-Za-z_$][\w$]*))\s*:([\s\S]*)$/.exec(entry);
    if (!m) continue;
    const key = m[1] ?? m[2] ?? m[3]!;
    const value = parseVariantValue(m[4]!);
    const tierPrefix = Object.prototype.hasOwnProperty.call(TIER1, key) ? TIER1[key]! : undefined;
    if (tierPrefix !== undefined) {
      if (value.kind === "nested") extractVariantObjectBody(value.body, `${prefix}:${tierPrefix}`, classes, unresolved, file);
      else if (value.kind === "unresolved") unresolved.push({ ...(file !== undefined ? { file } : {}), method: key, argText: m[4]!.trim() });
      continue;
    }
    const spec = KEY_SPECS.get(key);
    if (spec === undefined) continue; // not fluent — same-named key on a non-Tag object
    if (value.kind === "skip") continue;
    if (value.kind !== "args") {
      unresolved.push({ ...(file !== undefined ? { file } : {}), method: key, argText: m[4]!.trim() });
      continue;
    }
    for (const cls of emitClasses(spec.emit, [...spec.pre, ...value.args])) classes.push(`${prefix}:${cls}`);
  }
}

/** Tier-1 variant calls (`.hover({…})`, `.md({…})`, `.xl2({…})`). */
const TIER1_CALL_RE = new RegExp(`\\.(${Object.keys(DIRECT_VARIANTS).join("|")})\\s*\\(`, "g");

/**
 * Extract variant-prefixed classes from object-variant calls — the tier-1
 * methods and the generic `.variant(name, {…})` — including nested tier-1 keys
 * (`.md({ hover: { shadow: "lg" } })` → `md:hover:shadow-lg`). Resolved
 * literals only; dynamic values are reported unresolved (→ `staticManifest`).
 */
function extractVariantClasses(
  content: string,
  file: string | undefined,
): { classes: string[]; unresolved: UnresolvedCall[] } {
  const classes: string[] = [];
  const unresolved: UnresolvedCall[] = [];

  TIER1_CALL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TIER1_CALL_RE.exec(content)) !== null) {
    // Receiver guard (as in scanMethod): skip Capitalized receivers.
    let r = m.index - 1;
    while (r >= 0 && /[\w$]/.test(content[r]!)) r--;
    if (/^[A-Z]/.test(content.slice(r + 1, m.index))) continue;

    const parenStart = content.indexOf("(", m.index);
    const parenEnd = findMatchingParen(content, parenStart);
    if (parenEnd === -1) continue;
    const argText = content.slice(parenStart + 1, parenEnd).trim();
    // A variant call takes exactly one object literal — anything else is a
    // same-named non-fluent call (`el.focus()`, `stream.first(cb)`).
    if (!argText.startsWith("{") || !argText.endsWith("}")) continue;
    extractVariantObjectBody(argText.slice(1, -1), TIER1[m[1]!]!, classes, unresolved, file);
  }

  const variantRe = /\.variant\s*\(/g;
  while ((m = variantRe.exec(content)) !== null) {
    const parenStart = content.indexOf("(", m.index);
    const parenEnd = findMatchingParen(content, parenStart);
    if (parenEnd === -1) continue;
    const args = splitTopLevel(content.slice(parenStart + 1, parenEnd));
    if (args.length !== 2) continue;
    const nameArg = args[0]!.trim();
    const name = /^"([^"]*)"$/.exec(nameArg)?.[1] ?? /^'([^']*)'$/.exec(nameArg)?.[1];
    const objText = args[1]!.trim();
    if (!objText.startsWith("{") || !objText.endsWith("}")) continue;
    if (name === undefined) {
      unresolved.push({ ...(file !== undefined ? { file } : {}), method: "variant", argText: nameArg });
      continue;
    }
    extractVariantObjectBody(objText.slice(1, -1), name, classes, unresolved, file);
  }

  return { classes, unresolved };
}

/**
 * The default Tailwind class-candidate regex — exported so apps stop
 * cargo-culting a subtly-divergent copy (F-C-054). Mirrors Tailwind's built-in
 * scan so this extractor can fully replace it (HTML `class="…"`, template
 * literals, etc.).
 */
export function extractDefaultClasses(content: string): string[] {
  // A class-shaped token; a `(...)` group is matched ONLY inside an arbitrary `[...]`
  // value (`bg-[url(/x.png)]`). Never consume a bare `(`, so a fluent call expression
  // like `setHtmx(routes.list)` is not swallowed whole as a class token.
  return content.match(/[:\w\-/.@#]*\[[^\]]*\][:\w\-/.@#[\]]*|[:\w\-/.@#]+/g) ?? [];
}

function scanInternal(
  content: string,
  file: string | undefined,
  includeDefaults: boolean,
): { classes: Set<string>; unresolved: UnresolvedCall[] } {
  const classes = new Set<string>();
  const unresolved: UnresolvedCall[] = [];
  const stripped = stripTypeCasts(stripComments(content));

  // Default + top-level direct classes are LITERAL in source, so Tailwind v4's
  // own scanner already sees them — they belong in the full scan but NOT in a
  // safelist (only the invisible, method-generated classes need force-listing).
  if (includeDefaults) {
    for (const cls of extractDefaultClasses(stripped)) classes.add(cls);
    for (const cls of extractDirectClasses(stripped)) classes.add(cls);
  }
  // Variant styles live in object literals (`.hover({ bg: "…" })`), not method
  // calls, so the flat method scan and the variant-object scan can't double-count.
  for (const def of classVocab) {
    const r = scanMethod(stripped, def.method);
    for (const c of r.classes) classes.add(c);
    for (const argText of r.unresolved) unresolved.push({ ...(file !== undefined ? { file } : {}), method: def.method, argText });
  }
  // Variant-prefixed classes are NOT literal in source — always included.
  const variants = extractVariantClasses(stripped, file);
  for (const cls of variants.classes) classes.add(cls);
  unresolved.push(...variants.unresolved);

  return { classes, unresolved };
}

/** Scan one source string → every class candidate it emits + the unresolved call-sites. */
export function scan(content: string, file?: string): { classes: Set<string>; unresolved: UnresolvedCall[] } {
  return scanInternal(content, file, true);
}

/**
 * Scan one source string → only the classes invisible to Tailwind v4's auto
 * scanner (method-generated + variant-prefixed), for safelisting. Excludes
 * literal default/direct tokens that v4 already detects.
 */
export function scanFluent(content: string, file?: string): { classes: Set<string>; unresolved: UnresolvedCall[] } {
  return scanInternal(content, file, false);
}

/**
 * Extract the Tailwind classes a fluent-html source string emits — the
 * per-content building block. v4 + vocab-driven. Returns resolved classes only;
 * use {@link scan} (or `generateFluentSafelist`) when you need the unresolved
 * call-sites too.
 */
export function extractClasses(content: string): string[] {
  return Array.from(scan(content).classes);
}
