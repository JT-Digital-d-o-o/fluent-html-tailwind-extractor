import type { ExtractorOptions } from "./safelist.js";
export type PluginOptions = ExtractorOptions & {
    /** Globs to scan. Default `["./src/**\/*.{ts,tsx}", "./public/**\/*.html"]`. */
    readonly content?: readonly string[];
};
/** Resolve content globs to a deduped file list. Exported for the plugin + tests. */
export declare function globFiles(patterns: readonly string[]): string[];
type ViteServerLike = {
    watcher: {
        add(path: string | readonly string[]): void;
        on(event: "change" | "add" | "unlink", cb: (file: string) => void): void;
    };
    moduleGraph: {
        getModuleById(id: string): unknown;
        invalidateModule(mod: unknown): void;
    };
};
type PostcssRootLike = {
    append(css: string): void;
};
export type FluentHtmlPlugin = {
    name: string;
    resolveId(id: string): string | undefined;
    load(id: string): string | undefined;
    configureServer(server: ViteServerLike): void;
    postcssPlugin: string;
    Once(root: PostcssRootLike): void;
    /** Test/inspection hook: the generated `@source inline(...)` block for the configured content. */
    generate(): string;
};
/**
 * Build the Vite/PostCSS plugin. The same object satisfies both host contracts;
 * `generate()` is exposed for inspection/tests.
 */
export declare function fluentHtmlPlugin(options?: PluginOptions): FluentHtmlPlugin;
export {};
