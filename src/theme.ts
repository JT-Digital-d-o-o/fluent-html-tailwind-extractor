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

/** Themeable family → its Tailwind v4 `@theme` CSS-variable namespace. */
const CSS_NAMESPACE = {
  colors: "color",
  spacing: "spacing",
  fontSize: "text",
  radius: "radius",
  shadow: "shadow",
  fonts: "font",
} as const;

/**
 * Per-family utility prefixes a token can appear in — the manifest cross-product.
 * Literal usage is scanned precisely; this only needs to cover plausible
 * variable-driven usage, so it stays to the utilities the fluent methods expose.
 */
const MANIFEST_PREFIXES: Record<keyof ThemeSpec, readonly string[]> = {
  colors: ["bg", "text", "border", "ring", "ring-offset", "from", "via", "to", "fill", "stroke", "decoration", "outline", "accent", "caret", "divide", "shadow", "placeholder"],
  spacing: ["p", "px", "py", "pt", "pr", "pb", "pl", "m", "mx", "my", "mt", "mr", "mb", "ml", "gap", "gap-x", "gap-y", "w", "h", "min-w", "max-w", "min-h", "max-h", "size", "inset", "top", "right", "bottom", "left", "space-x", "space-y"],
  fontSize: ["text"],
  radius: ["rounded", "rounded-t", "rounded-r", "rounded-b", "rounded-l", "rounded-tl", "rounded-tr", "rounded-br", "rounded-bl"],
  shadow: ["shadow"],
  fonts: ["font"],
};

const FAMILIES = Object.keys(CSS_NAMESPACE) as (keyof ThemeSpec)[];

/** Emit the `@theme { … }` block registering every token as a Tailwind v4 CSS variable. */
export function themeToCss(theme: ThemeSpec): string {
  const lines: string[] = [];
  for (const family of FAMILIES) {
    const tokens = theme[family];
    if (!tokens) continue;
    const ns = CSS_NAMESPACE[family];
    for (const [name, value] of Object.entries(tokens)) lines.push(`  --${ns}-${name}: ${value};`);
  }
  if (lines.length === 0) return "";
  return `@theme {\n${lines.join("\n")}\n}\n`;
}

/** Derive the token-utility classes to safelist (variable-usage safety net). */
export function themeToManifest(theme: ThemeSpec): string[] {
  const out: string[] = [];
  for (const family of FAMILIES) {
    const tokens = theme[family];
    if (!tokens) continue;
    for (const name of Object.keys(tokens)) {
      for (const prefix of MANIFEST_PREFIXES[family]) out.push(`${prefix}-${name}`);
    }
  }
  return out;
}
