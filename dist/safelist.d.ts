import type { ThemeSpec } from "fluent-html";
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
/**
 * Read each file, collect the render-time-only fluent classes, dedupe with
 * `staticManifest`, and return a `@source inline("…")` CSS block.
 *
 * @throws if `onUnresolved` is `"error"` (default) and any unresolved call exists.
 */
export declare function generateFluentSafelist(files: readonly string[], options?: ExtractorOptions): string;
