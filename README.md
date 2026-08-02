# fluent-html-tailwind-extractor

Tailwind **v4** safelist emitter for [fluent-html](https://www.npmjs.com/package/fluent-html)'s fluent-styling methods.

## The problem (and why v4 needs this)

fluent methods append their class string **at render time** — `.bg("red-500")` produces `bg-red-500` only when the view renders, never as literal text in your source:

```typescript
Div().bg("red-500").p("4")   // source has "red-500" and "4"; never "bg-red-500" or "p-4"
```

Tailwind v4's Oxide engine auto-detects classes by scanning source files for class-like tokens — so it **cannot see a single fluent-generated class**, and (unlike v3) it removed the `content.extract` hook this package used to plug into. The result is silent: every fluent-styled element renders unstyled, with no build error.

This package emits the v4 replacement — a [`@source inline("…")`](https://tailwindcss.com/docs/detecting-classes-in-source-files#safelisting-specific-utilities) block listing exactly the render-time classes — which you write to a real `.css` file in a prebuild step and `@import` next to `@import "tailwindcss"`.

> **v4-native.** The method↔class vocabulary is imported from `fluent-html/class-vocab` (the library's single source of truth), so the extractor can never drift from the library. There is no v3 `target` switch and no `content.extract` callback — for Tailwind v3, pin `fluent-html-tailwind-extractor@^1`.

## Installation

```bash
npm install --save-dev fluent-html-tailwind-extractor
```

Requires `fluent-html` (v6+) and Tailwind CSS v4.

## Usage

> **One idea, one mechanism:** generate the safelist into a **real `.css` file** in a prebuild step, and `@import` it. No bundler plugin, no virtual module, no magic — works with PostCSS, the Tailwind CLI, esbuild, anything. (Verified end-to-end against Tailwind v4 + `@tailwindcss/postcss`.)

```typescript
// scripts/build-safelist.ts  (run before your CSS build — e.g. a "prebuild" npm script)
import { writeFileSync } from "node:fs";
import { generateFluentSafelist, globFiles } from "fluent-html-tailwind-extractor";
import { theme } from "../src/theme";   // from defineTheme(), optional

const files = globFiles(["./src/**/*.ts", "./public/**/*.html"]);
writeFileSync("./src/fluent-safelist.css", generateFluentSafelist(files, {
  theme,                  // emits the @theme block + token safelist
  onUnresolved: "error",  // a dropped class = unstyled element = build failure (default)
}));
// → @theme { … }  @source inline("bg-red-500 hover:bg-blue-600 md:px-8 p-4 …");
```

```css
/* app.css */
@import "tailwindcss";
@import "./fluent-safelist.css";   /* the generated file — add it to .gitignore */
```

```jsonc
// package.json — regenerate before each build
"scripts": { "prebuild": "tsx scripts/build-safelist.ts", "build": "postcss src/app.css -o dist/app.css" }
```

## The dynamic-arg miss is caught, not silent

In v3 a non-literal argument was a quiet nuisance; under v4's inline model a missed class is 100% absent from the stylesheet. The default `onUnresolved: "error"` fails the build and points at the call-site:

```typescript
const color = hovered ? "leaf" : "moss";
Button("Go").bg(color)
//  ✗ fluent-safelist: unresolved .bg(color) in landing.components.ts
```

Fixes: inline the literal, or list the tokens in `staticManifest` (e.g. `defineTheme()`'s manifest covers all theme tokens by construction).

## API

| Export | Purpose |
|---|---|
| `generateFluentSafelist(files, options?)` | Read files → the `@theme` + `@source inline("…")` CSS string |
| `globFiles(patterns)` | Tiny zero-dep glob to build the file list for a prebuild script |
| `extractClasses(content)` | Per-string extraction (all candidates) |
| `extractDefaultClasses(content)` | The default Tailwind candidate regex (was cargo-culted per app) |
| `scan(content, file?)` / `scanFluent(content, file?)` | Low-level: classes + unresolved call-sites |
| `themeToCss(theme)` / `themeToManifest(theme)` | `defineTheme()` tokens → `@theme` CSS / safelist manifest |

```typescript
type ExtractorOptions = {
  onUnresolved?: "warn" | "error" | "silent";   // default "error"
  staticManifest?: readonly string[];           // always-emitted classes (defineTheme tokens)
  theme?: ThemeSpec;                             // defineTheme() spec → @theme block + token manifest
};
```

### What's safelisted

Only the classes Oxide **can't** see: fluent method calls (`.bg(...)` → `bg-...`), unit overloads (`.w("px", 180)` → `w-[180px]`), and variant objects (`.hover({ bg: "blue-600" })` → `hover:bg-blue-600`, `.md({…})` → `md:…`, `.variant("data-[state=open]", {…})`, nested tier-1 keys too). Literal `class="…"`, `.setClass("…")`, and template-literal tokens are left out — v4 already detects those.

The output is **sanitized**: tokens containing characters that could break out of the `@source inline("…")` string (quotes, `;`, `\`, braces, …) are skipped with a warning, never emitted.

## License

ISC
