# fluent-html-tailwind-extractor

Tailwind **v4** safelist emitter (+ a tiny Vite plugin) for [fluent-html](https://www.npmjs.com/package/fluent-html)'s fluent-styling methods.

## The problem (and why v4 needs this)

fluent methods append their class string **at render time** — `.background("red-500")` produces `bg-red-500` only when the view renders, never as literal text in your source:

```typescript
Div().background("red-500").padding("4")   // source has "red-500" and "4"; never "bg-red-500" or "p-4"
```

Tailwind v4's Oxide engine auto-detects classes by scanning source files for class-like tokens — so it **cannot see a single fluent-generated class**, and (unlike v3) it removed the `content.extract` hook this package used to plug into. The result is silent: every fluent-styled element renders unstyled, with no build error.

This package emits the v4 replacement — a [`@source inline("…")`](https://tailwindcss.com/docs/detecting-classes-in-source-files#safelisting-specific-utilities) block listing exactly the render-time classes — written to a real `.css` file your CSS `@import`s (via the function, or a one-job Vite plugin).

> **v4-native.** The method↔class vocabulary is imported from `fluent-html/class-vocab` (the library's single source of truth), so the extractor can never drift from the library. There is no v3 `target` switch and no `content.extract` callback — for Tailwind v3, pin `fluent-html-tailwind-extractor@^1`.

## Installation

```bash
npm install --save-dev fluent-html-tailwind-extractor
```

Requires `fluent-html` (v6+) and Tailwind CSS v4.

## Usage

> **How it works (one idea):** the safelist is written to a **real `.css` file**; your CSS `@import`s it. That's it — there's no virtual module, no bundler magic. (`@tailwindcss/vite` resolves CSS `@import`s from disk, so a real file is the only thing it reliably sees — verified against Tailwind v4 + Vite.)

### Vite plugin

The plugin writes the safelist file before each build and regenerates it on every source change in dev.

```typescript
// vite.config.ts
import tailwindcss from "@tailwindcss/vite";
import { fluentHtmlPlugin } from "fluent-html-tailwind-extractor";
import { theme } from "./src/theme";   // from defineTheme(), optional

export default {
  plugins: [
    tailwindcss(),
    fluentHtmlPlugin({
      content: ["./src/**/*.ts", "./public/**/*.html"],
      outFile: "./src/fluent-safelist.css",   // default; add it to .gitignore
      theme,                                   // emits the @theme block + token safelist
      onUnresolved: "error",                   // a dropped class = unstyled element = build failure (default)
    }),
  ],
};
```

```css
/* app.css */
@import "tailwindcss";
@import "./fluent-safelist.css";   /* the generated file */
```

### No Vite? Generate the file in a prebuild script

Same mechanism, no plugin — call the function and write the file yourself (works with PostCSS, esbuild, plain Tailwind CLI, anything):

```typescript
// scripts/build-safelist.ts  (run before your build)
import { writeFileSync } from "node:fs";
import { generateFluentSafelist } from "fluent-html-tailwind-extractor";
import { theme } from "../src/theme";

writeFileSync("./src/fluent-safelist.css", generateFluentSafelist(files, { theme }));
// → @theme { … }  @source inline("bg-red-500 hover:bg-blue-600 md:px-8 p-4 …");
```

```css
@import "tailwindcss";
@import "./fluent-safelist.css";
```

## The dynamic-arg miss is caught, not silent

In v3 a non-literal argument was a quiet nuisance; under v4's inline model a missed class is 100% absent from the stylesheet. The default `onUnresolved: "error"` fails the build and points at the call-site:

```typescript
const color = hovered ? "leaf" : "moss";
Button("Go").background(color)
//  ✗ fluent-safelist: unresolved .background(color) in landing.components.ts
```

Fixes: inline the literal, or list the tokens in `staticManifest` (e.g. `defineTheme()`'s manifest covers all theme tokens by construction).

## API

| Export | Purpose |
|---|---|
| `fluentHtmlPlugin(options?)` | Vite plugin — writes the safelist `.css` file on build + dev change |
| `generateFluentSafelist(files, options?)` | Read files → `@source inline("…")` string |
| `extractClasses(content)` | Per-string extraction (all candidates) |
| `extractDefaultClasses(content)` | The default Tailwind candidate regex (was cargo-culted per app) |
| `scan(content, file?)` / `scanFluent(content, file?)` | Low-level: classes + unresolved call-sites |

```typescript
type ExtractorOptions = {
  onUnresolved?: "warn" | "error" | "silent";   // default "error"
  staticManifest?: readonly string[];           // always-emitted classes (defineTheme tokens)
};
type PluginOptions = ExtractorOptions & {
  content?: readonly string[];   // globs, default ["./src/**/*.{ts,tsx}", "./public/**/*.html"]
};
```

### What's safelisted

Only the classes Oxide **can't** see: fluent method calls (`.background(...)` → `bg-...`), unit overloads (`.w("px", 180)` → `w-[180px]`), and variant/breakpoint wrappers (`.on("hover", …)` → `hover:…`, `.at("md", …)` → `md:…`, nested too). Literal `class="…"`, `.setClass("…")`, and template-literal tokens are left out — v4 already detects those.

The output is **sanitized**: tokens containing characters that could break out of the `@source inline("…")` string (quotes, `;`, `\`, braces, …) are skipped with a warning, never emitted.

## License

ISC
