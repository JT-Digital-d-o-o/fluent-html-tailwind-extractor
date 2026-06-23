/**
 * `generateFluentSafelist` — read source files, collect the fluent-generated
 * (render-time-only) classes that Tailwind v4's Oxide scanner can't see, and
 * emit a `@source inline("…")` block to `@import` next to `@import "tailwindcss"`.
 *
 * This is the **existential** v4 piece: without it, every fluent-styled element
 * renders unstyled with no build error. `onUnresolved` (default `"error"`) turns
 * the v5 silent dynamic-arg miss into a build failure; `staticManifest` (from
 * `defineTheme()`) covers tokens used behind variables.
 *
 * @module
 */
import { readFileSync } from "node:fs";
import type { ThemeSpec } from "fluent-html";
import { scanFluent } from "./extract.js";
import type { UnresolvedCall } from "./extract.js";
import { themeToCss, themeToManifest } from "./theme.js";

/** Policy for a fluent call whose argument the static scanner can't resolve to a literal. */
export type UnresolvedPolicy = "warn" | "error" | "silent";

export type ExtractorOptions = {
  /**
   * What to do when a fluent call uses a non-literal argument (`.background(color)`).
   * Default `"error"` — under v4 a dropped class is invisible to Oxide, so the
   * safest default is to fail the build and point at the call-site.
   */
  readonly onUnresolved?: UnresolvedPolicy;
  /**
   * Classes known statically from the theme — always emitted, so tokens used
   * behind variables are still covered.
   */
  readonly staticManifest?: readonly string[];
  /**
   * A `defineTheme()` spec. Emits the v4 `@theme { … }` block (registering the
   * tokens) and force-lists the token utilities (variable-usage safety net).
   */
  readonly theme?: ThemeSpec;
};

// A Tailwind utility token is safe to place inside `@source inline("…")` only if
// it can't break out of the quoted string or the CSS directive. Allow-list the
// characters real utilities use (incl. arbitrary values `[1fr_2fr]`, `[#fff]`,
// arbitrary variants `[&>*]`); reject quotes, `;`, `\`, backtick, braces,
// whitespace, `$`, and control chars.
const SAFE_TOKEN = /^[A-Za-z0-9_\-:/[\].#%(),!*<>=+@&~?]+$/;

function sanitize(tokens: Iterable<string>): { safe: string[]; rejected: string[] } {
  const safe: string[] = [];
  const rejected: string[] = [];
  for (const t of tokens) (SAFE_TOKEN.test(t) ? safe : rejected).push(t);
  return { safe, rejected };
}

function formatUnresolved(unresolved: readonly UnresolvedCall[]): string {
  const lines = unresolved.map((u) => `  ✗ unresolved .${u.method}(${u.argText})${u.file ? ` in ${u.file}` : ""}`);
  return [
    `fluent-safelist: ${unresolved.length} fluent call(s) use a non-literal argument the scanner can't resolve.`,
    `A dropped class is invisible to Tailwind v4 (renders unstyled). Inline the literal, or add the token to staticManifest (defineTheme()).`,
    ...lines,
  ].join("\n");
}

/**
 * Read each file, collect the render-time-only fluent classes, dedupe with
 * `staticManifest`, and return a `@source inline("…")` CSS block.
 *
 * @throws if `onUnresolved` is `"error"` (default) and any unresolved call exists.
 */
export function generateFluentSafelist(files: readonly string[], options: ExtractorOptions = {}): string {
  const { onUnresolved = "error", staticManifest = [], theme } = options;
  const classes = new Set<string>();
  const unresolved: UnresolvedCall[] = [];

  for (const file of files) {
    const content = readFileSync(file, "utf8");
    const r = scanFluent(content, file);
    for (const c of r.classes) classes.add(c);
    unresolved.push(...r.unresolved);
  }
  for (const c of staticManifest) classes.add(c);
  if (theme) for (const c of themeToManifest(theme)) classes.add(c);

  if (unresolved.length > 0 && onUnresolved !== "silent") {
    const message = formatUnresolved(unresolved);
    if (onUnresolved === "error") throw new Error(message);
    // eslint-disable-next-line no-console -- build-time diagnostic
    console.warn(message);
  }

  const { safe, rejected } = sanitize(classes);
  if (rejected.length > 0) {
    // eslint-disable-next-line no-console -- surface skipped tokens, never drop silently
    console.warn(
      `fluent-safelist: skipped ${rejected.length} unsafe token(s) (would break out of @source inline): ` +
        rejected.slice(0, 10).map((t) => JSON.stringify(t)).join(", ") + (rejected.length > 10 ? " …" : ""),
    );
  }

  const themeCss = theme ? themeToCss(theme) : "";
  const inline = safe.length === 0
    ? "/* fluent-html: no render-time classes found */\n"
    : `@source inline("${safe.sort().join(" ")}");\n`;
  return themeCss + inline;
}
