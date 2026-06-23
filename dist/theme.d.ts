/**
 * `defineTheme()` tokens → Tailwind v4 `@theme` CSS + a safelist manifest.
 *
 * `@theme` registration tells Tailwind the custom tokens exist (so `bg-brand`
 * etc. become real utilities). But those utilities are still render-time-only
 * (invisible to Oxide), so the manifest force-lists the token utilities as a
 * safety net — covering tokens used **behind variables** (`.background(c)`),
 * where the source scan can't see the literal. Literal `.background("brand")`
 * usage is already captured precisely by the file scan.
 *
 * @module
 */
import type { ThemeSpec } from "fluent-html";
/** Emit the `@theme { … }` block registering every token as a Tailwind v4 CSS variable. */
export declare function themeToCss(theme: ThemeSpec): string;
/** Derive the token-utility classes to safelist (variable-usage safety net). */
export declare function themeToManifest(theme: ThemeSpec): string[];
