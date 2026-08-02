# Changelog

All notable changes to `fluent-html-tailwind-extractor` are documented here. This package
is versioned **independently** of `fluent-html` (the lib's CHANGELOG covers the lib only).

## [Unreleased — 3.0.0]

### 💥 Breaking — object-variant scanning replaces `.on()`/`.at()` lambda scanning

Pairs with fluent-html 7.0.0's object variants: the scanner now extracts tier-1 variant calls (`.hover({ bg: "blue-600" })` → `hover:bg-blue-600`, `.xl2({…})` → `2xl:…`) and the generic `.variant("data-[state=open]", {…})`, with nested tier-1 keys stacking prefixes (`.md({ hover: { shadow: "lg" } })` → `md:hover:shadow-lg`). Key→emit mapping derives from `fluent-html/class-vocab`'s `variantKeySpecs` (the same derivation the lib and generated `StyleProps` use — no local table). Object value forms: string/number literals, `true` flags (`truncate: true`), readonly tuples (`border: ["top", "red-500"]`), skipped `false`/`undefined`. Non-literal values on real style keys, object spreads, and non-literal `.variant()` names are reported **unresolved** (cover them with `staticManifest`). Same-named non-fluent calls are ignored via the receiver guard plus a single-object-argument shape guard (`el.focus()`, `stream.first(cb)`); unrecognized object keys are skipped silently — TypeScript already rejects them in real fluent code. `.on()`/`.at()` lambda sources are no longer scanned; requires fluent-html ≥7.0.0.

### 📝 Docs & tests

- Test fixtures, README, and example updated to fluent-html 7.0.0's canonical method names (`.bg()`, `.p()`, `.text()`, …). No extraction-logic changes — the scanner derives from `fluent-html/class-vocab` at run time, so the rename was picked up automatically; only fixtures and prose named the old methods. `UnresolvedArg.method` naturally reports the canonical name now (e.g. `bg`, not `background`).

## [2.1.0] - Font-family theme tokens

### ✨ Added

- **`fonts` theme family** (fluent-html ≥6.8.0 `defineTheme({ fonts })`): tokens emit
  `--font-<name>` variables in the `@theme` block and `font-<name>` manifest entries
  (the variable-usage safety net), so `.fontFamily("display")` survives production builds.

## [2.0.1] - Extraction correctness

### 🐛 Fixed

- **Nested `.on()`/`.at()` variants no longer over-emit.** A class written only as
  `hover:focus:bg-red-500` no longer also safelists the spurious partial-prefix
  `hover:bg-red-500` or the unprefixed `bg-red-500` — a top-level/outer-body flat scan was
  reaching into nested variant callbacks. `blankVariantBodies` now blanks each variant
  callback before the flat scan, so the nested class is emitted once, with its full prefix.
- **`extractDefaultClasses` no longer swallows a fluent call expression as a class token.**
  `setHtmx(routes.list)` is no longer captured whole — a `(...)` group is matched only inside
  an arbitrary `[...]` value, so `bg-[url(/x.png)]` is kept intact while paren-bearing call
  tokens are dropped (harmless dotted residue like `routes.list` remains and is ignored by Tailwind).

### Note on output churn

Both changes make the emitted safelist a **strict-or-smaller, CSS-safe** set (fewer — never
more — force-listed classes, plus intact arbitrary `[...]` tokens). **Downstream snapshot tests
that asserted the old spurious output (`bg-blue-600`, partial-prefix `hover:bg-red-500`, a split
`bg-[url(/x.png)`) will see expected churn as the safelist shrinks** — a smaller safelist is
always safe (an over-broad one only bloats the generated CSS).
