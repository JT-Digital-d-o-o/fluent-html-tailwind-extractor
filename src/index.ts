/**
 * Tailwind **v4** safelist emitter for fluent-html.
 *
 * fluent methods append class strings at render time (`.background("red-500")`
 * → `bg-red-500`), never as literal source text — so Tailwind v4's Oxide
 * scanner can't see them. This package emits a `@source inline("…")` block of
 * those classes (the v4 replacement for the removed `content.extract` hook),
 * written to a real `.css` file your CSS `@import`s.
 *
 * Usage: run {@link generateFluentSafelist} over your source files in a prebuild
 * step, write the result to a `.css` file, and `@import` it next to
 * `@import "tailwindcss"`. Works with PostCSS / the Tailwind CLI / any bundler.
 *
 * v4-native: the method↔class vocabulary is `fluent-html/class-vocab` (one
 * source of truth, no local table). No v3 `target` switch, no `fluentHtmlExtractor`
 * callback (removed — `content.extract` doesn't exist in v4).
 *
 * @module
 */
export { extractClasses, extractDefaultClasses, scan, scanFluent } from "./extract.js";
export type { UnresolvedCall } from "./extract.js";
export { generateFluentSafelist } from "./safelist.js";
export type { ExtractorOptions, UnresolvedPolicy } from "./safelist.js";
export { themeToCss, themeToManifest } from "./theme.js";
export { globFiles } from "./glob.js";
