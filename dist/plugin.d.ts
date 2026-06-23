import type { ExtractorOptions } from "./safelist.js";
export type PluginOptions = ExtractorOptions & {
    /** Globs to scan. Default `["./src/**\/*.{ts,tsx}", "./public/**\/*.html"]`. */
    readonly content?: readonly string[];
    /** File to write the safelist to (your CSS `@import`s it). Default `./src/fluent-safelist.css`. */
    readonly outFile?: string;
};
/** Resolve content globs to a deduped file list. Exported for the plugin + tests. */
export declare function globFiles(patterns: readonly string[]): string[];
/** Minimal structural slice of Vite's dev server (avoids a hard vite dependency). */
type ViteDevServer = {
    watcher: {
        on(event: "add" | "change" | "unlink", cb: (file: string) => void): void;
    };
};
export type FluentHtmlPlugin = {
    name: string;
    buildStart(): void;
    configureServer(server: ViteDevServer): void;
    /** Regenerate the safelist file now (exposed for prebuild scripts/tests). */
    write(): void;
};
/**
 * Vite plugin that writes the fluent-class safelist to {@link PluginOptions.outFile}
 * before each build and on every source change in dev. Add the plugin, and
 * `@import` the generated file from your CSS.
 */
export declare function fluentHtmlPlugin(options?: PluginOptions): FluentHtmlPlugin;
export {};
