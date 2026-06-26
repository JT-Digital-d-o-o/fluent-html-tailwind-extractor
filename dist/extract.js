/**
 * Per-content extraction — finds the Tailwind classes a fluent-html source file
 * will emit at render time. **v4-native, vocab-driven:** the method↔class
 * mapping is `classVocab` + `emitClasses` imported from `fluent-html/class-vocab`
 * (the single source of truth, C-05). There is no local method table to drift.
 *
 * @module
 */
import { classVocab, emitClasses } from "fluent-html/class-vocab";
const VOCAB_BY_METHOD = new Map(classVocab.map((def) => [def.method, def]));
/**
 * Strip `//` line and block comments so documentation mentioning a fluent call
 * (`// .maxW(width) is invisible to Oxide`) isn't scanned — it would safelist a
 * phantom class or, worse, fail `onUnresolved: "error"` on a non-existent call.
 * String/template literals are preserved (so `"https://…"` keeps its `//`).
 */
export function stripComments(content) {
    return content.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_m, stringLiteral) => stringLiteral ?? "");
}
/**
 * Strip TypeScript `as` cast expressions so they don't break literal-arg parsing.
 * Handles: `as const`, `as SomeType`, `as Type<Generic>`, `as "literal"`.
 */
export function stripTypeCasts(content) {
    return content.replace(/\s+as\s+(?:const|"[^"]*"|'[^']*'|[A-Za-z_]\w*(?:<[^>]*>)?)/g, "");
}
/** Find the index of the `)` matching the `(` at `openIndex`, skipping strings/templates. */
function findMatchingParen(content, openIndex) {
    let depth = 1;
    for (let i = openIndex + 1; i < content.length; i++) {
        const ch = content[i];
        if (ch === "(")
            depth++;
        else if (ch === ")") {
            depth--;
            if (depth === 0)
                return i;
        }
        else if (ch === '"' || ch === "'") {
            const quote = ch;
            i++;
            while (i < content.length && content[i] !== quote) {
                if (content[i] === "\\")
                    i++;
                i++;
            }
        }
        else if (ch === "`") {
            i++;
            while (i < content.length && content[i] !== "`") {
                if (content[i] === "\\")
                    i++;
                i++;
            }
        }
    }
    return -1;
}
/** Split an argument list on top-level commas (respecting quotes, parens, and brackets). */
function splitTopLevel(argText) {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < argText.length; i++) {
        const ch = argText[i];
        if (ch === "(" || ch === "[" || ch === "{")
            depth++;
        else if (ch === ")" || ch === "]" || ch === "}")
            depth--;
        else if (ch === '"' || ch === "'") {
            const quote = ch;
            i++;
            while (i < argText.length && argText[i] !== quote) {
                if (argText[i] === "\\")
                    i++;
                i++;
            }
        }
        else if (ch === "," && depth === 0) {
            parts.push(argText.slice(start, i));
            start = i + 1;
        }
    }
    parts.push(argText.slice(start));
    return parts;
}
/** Parse an argument list to string literals/numbers, or `null` if any arg is non-literal. */
function parseLiteralArgs(argText) {
    const trimmed = argText.trim();
    if (trimmed === "")
        return [];
    const out = [];
    for (const raw of splitTopLevel(trimmed)) {
        const t = raw.trim();
        const dq = /^"([^"]*)"$/.exec(t);
        const sq = dq ? null : /^'([^']*)'$/.exec(t);
        if (dq)
            out.push(dq[1]);
        else if (sq)
            out.push(sq[1]);
        else if (/^-?\d+(?:\.\d+)?$/.test(t))
            out.push(t);
        else
            return null; // variable / expression / call — not statically resolvable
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
function arityOk(kind, n) {
    switch (kind) {
        // Fixed-arity shapes — a mismatch is definitely a name collision.
        case "static": return n === 0; // `.hidden()`  (not form-binding `f.hidden(a,b)`)
        case "prefix": // `.select("none")`  (not form-binding `f.select(name, opts)`)
        case "value": return n === 1;
        // Variable-arity shapes (`.rounded("t","lg")`, `.padding("x","4")`, `.w("px",180)`)
        // and `custom` — opaque arity, leave unguarded to never drop a legit class.
        default: return true;
    }
}
/** Scan every `.method(` call for one vocab method; classify each site as resolved or unresolved. */
function scanMethod(content, method) {
    const def = VOCAB_BY_METHOD.get(method);
    const classes = [];
    const unresolved = [];
    const callRe = new RegExp(`\\.${method}\\s*\\(`, "g");
    let m;
    while ((m = callRe.exec(content)) !== null) {
        // Receiver guard: a fluent method is never called on a Capitalized
        // namespace/class, so skip static-method collisions like `Buffer.from(…)`,
        // `Readable.from(…)`, `Array.from(…)` that share a vocab method name.
        let r = m.index - 1;
        while (r >= 0 && /[\w$]/.test(content[r]))
            r--;
        if (/^[A-Z]/.test(content.slice(r + 1, m.index)))
            continue;
        const parenStart = content.indexOf("(", m.index);
        const parenEnd = findMatchingParen(content, parenStart);
        if (parenEnd === -1)
            continue;
        const argText = content.slice(parenStart + 1, parenEnd);
        // Arity guard: a wrong arg count means the name collided with a non-utility
        // call (see {@link arityOk}) — skip rather than mis-flag it as unresolved.
        const argCount = argText.trim() === "" ? 0 : splitTopLevel(argText).length;
        if (!arityOk(def.emit.kind, argCount))
            continue;
        const args = parseLiteralArgs(argText);
        if (args === null)
            unresolved.push(argText.trim());
        else
            classes.push(...emitClasses(def.emit, args));
    }
    return { classes, unresolved };
}
/** Extract classes from `.setClass("…")` / `.addClass("…")` literal calls. */
function extractDirectClasses(content) {
    const classes = [];
    const regex = /\.(?:setClass|addClass)\s*\(\s*["']([^"']+)["']\s*\)/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
        classes.push(...match[1].split(/\s+/).filter(Boolean));
    }
    return classes;
}
/**
 * Replace each top-level `.on(...)/.at(...)` body with whitespace (equal length,
 * newlines kept) so a *flat* scan never sees a class that lives inside a variant
 * callback — those are emitted, with their full prefix, by `extractVariantClasses`.
 */
function blankVariantBodies(content) {
    const re = /\.(?:on|at)\s*\(/g;
    let out = content;
    let search = 0;
    for (;;) {
        re.lastIndex = search;
        const m = re.exec(out);
        if (!m)
            break;
        const parenStart = out.indexOf("(", m.index);
        const parenEnd = findMatchingParen(out, parenStart);
        if (parenEnd === -1) {
            search = m.index + m[0].length;
            continue;
        }
        const blanked = out.slice(parenStart + 1, parenEnd).replace(/[^\n]/g, " ");
        out = out.slice(0, parenStart + 1) + blanked + out.slice(parenEnd);
        search = parenEnd + 1; // skip the now-blanked nested variants inside
    }
    return out;
}
/**
 * Extract variant-prefixed classes from `.on()` / `.at()` callbacks, including
 * nesting: `.on("dark", t => t.on("hover", …))` → `dark:hover:…`. Resolved
 * literals only (matches the historical behavior; dynamic args inside a variant
 * are covered by `staticManifest`).
 */
function extractVariantClasses(content, outerPrefix = "") {
    const classes = [];
    const regex = /\.(?:on|at)\s*\(\s*["']([^"']+)["']\s*,/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
        const variant = match[1];
        const prefix = outerPrefix ? `${outerPrefix}:${variant}` : variant;
        const parenStart = content.indexOf("(", match.index);
        if (parenStart === -1)
            continue;
        const parenEnd = findMatchingParen(content, parenStart);
        if (parenEnd === -1)
            continue;
        const body = content.slice(parenStart + 1, parenEnd);
        // Scan THIS level only: nested `.on/.at` bodies are blanked so their classes
        // aren't emitted here with the wrong (outer) prefix — the recursion below picks
        // them up with the full nested prefix.
        const flatBody = blankVariantBodies(body);
        for (const def of classVocab) {
            for (const cls of scanMethod(flatBody, def.method).classes)
                classes.push(`${prefix}:${cls}`);
        }
        for (const cls of extractDirectClasses(flatBody))
            classes.push(`${prefix}:${cls}`);
        classes.push(...extractVariantClasses(body, prefix));
        // Skip past this call's body so the loop doesn't re-process its nested variants.
        regex.lastIndex = parenEnd + 1;
    }
    return classes;
}
/**
 * The default Tailwind class-candidate regex — exported so apps stop
 * cargo-culting a subtly-divergent copy (F-C-054). Mirrors Tailwind's built-in
 * scan so this extractor can fully replace it (HTML `class="…"`, template
 * literals, etc.).
 */
export function extractDefaultClasses(content) {
    // A class-shaped token; a `(...)` group is matched ONLY inside an arbitrary `[...]`
    // value (`bg-[url(/x.png)]`). Never consume a bare `(`, so a fluent call expression
    // like `setHtmx(routes.list)` is not swallowed whole as a class token.
    return content.match(/[:\w\-/.@#]*\[[^\]]*\][:\w\-/.@#[\]]*|[:\w\-/.@#]+/g) ?? [];
}
function scanInternal(content, file, includeDefaults) {
    const classes = new Set();
    const unresolved = [];
    const stripped = stripTypeCasts(stripComments(content));
    // Default + top-level direct classes are LITERAL in source, so Tailwind v4's
    // own scanner already sees them — they belong in the full scan but NOT in a
    // safelist (only the invisible, method-generated classes need force-listing).
    if (includeDefaults) {
        for (const cls of extractDefaultClasses(stripped))
            classes.add(cls);
        for (const cls of extractDirectClasses(stripped))
            classes.add(cls);
    }
    // Vocab calls inside a `.on/.at` callback are emitted (with the right prefix) by
    // extractVariantClasses below — blank the variant bodies so this flat scan doesn't
    // also emit them bare / with the wrong prefix.
    const flat = blankVariantBodies(stripped);
    for (const def of classVocab) {
        const r = scanMethod(flat, def.method);
        for (const c of r.classes)
            classes.add(c);
        for (const argText of r.unresolved)
            unresolved.push({ ...(file !== undefined ? { file } : {}), method: def.method, argText });
    }
    // Variant-prefixed classes (incl. direct classes inside .on/.at bodies) are
    // NOT literal in source — always included.
    for (const cls of extractVariantClasses(stripped))
        classes.add(cls);
    return { classes, unresolved };
}
/** Scan one source string → every class candidate it emits + the unresolved call-sites. */
export function scan(content, file) {
    return scanInternal(content, file, true);
}
/**
 * Scan one source string → only the classes invisible to Tailwind v4's auto
 * scanner (method-generated + variant-prefixed), for safelisting. Excludes
 * literal default/direct tokens that v4 already detects.
 */
export function scanFluent(content, file) {
    return scanInternal(content, file, false);
}
/**
 * Extract the Tailwind classes a fluent-html source string emits — the
 * per-content building block. v4 + vocab-driven. Returns resolved classes only;
 * use {@link scan} (or `generateFluentSafelist`) when you need the unresolved
 * call-sites too.
 */
export function extractClasses(content) {
    return Array.from(scan(content).classes);
}
