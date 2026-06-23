/**
 * `fluentHtmlPlugin` — one polymorphic factory usable as a **Vite** plugin or a
 * **PostCSS** plugin. It exposes a virtual CSS module the app `@import`s; the
 * module's content is the `@source inline("…")` block from
 * {@link generateFluentSafelist}, regenerated on file change in dev.
 *
 *   // vite.config.ts
 *   plugins: [tailwindcss(), fluentHtmlPlugin({ content: ["./src/** /*.ts"], staticManifest })]
 *   // app.css
 *   @import "tailwindcss";
 *   @import "virtual:fluent-html-safelist.css";
 *
 * Zero runtime deps (vite/postcss are the host's; their types are referenced
 * structurally so this package needs neither installed).
 *
 * @module
 */
import { readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { generateFluentSafelist } from "./safelist.js";
import type { ExtractorOptions } from "./safelist.js";

export type PluginOptions = ExtractorOptions & {
  /** Globs to scan. Default `["./src/**\/*.{ts,tsx}", "./public/**\/*.html"]`. */
  readonly content?: readonly string[];
};

const DEFAULT_CONTENT = ["./src/**/*.{ts,tsx}", "./public/**/*.html"] as const;
const VIRTUAL_ID = "virtual:fluent-html-safelist.css";
const RESOLVED_ID = "\0" + VIRTUAL_ID;

// ── Minimal zero-dep glob (handles `**/*.{a,b}` and `**/*.ext`) ──────

function patternToMatcher(pattern: string): { baseDir: string; exts: readonly string[]; recursive: boolean } {
  const p = pattern.replace(/^\.\//, "");
  const recursive = p.includes("**");
  const firstGlob = p.search(/[*?]/);
  const baseDir = (firstGlob === -1 ? p : p.slice(0, firstGlob)).replace(/\/+$/, "") || ".";
  const brace = /\.\{([^}]+)\}$/.exec(p);
  const ext = /\.([A-Za-z0-9]+)$/.exec(p);
  const exts = brace ? brace[1]!.split(",").map((e) => "." + e.trim()) : ext ? ["." + ext[1]!] : [];
  return { baseDir, exts, recursive };
}

function walk(dir: string, recursive: boolean, exts: readonly string[], out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (recursive) walk(full, recursive, exts, out);
    } else if (exts.length === 0 || exts.some((e) => full.endsWith(e))) {
      out.push(full);
    }
  }
}

/** Resolve content globs to a deduped file list. Exported for the plugin + tests. */
export function globFiles(patterns: readonly string[]): string[] {
  const out: string[] = [];
  for (const pattern of patterns) {
    const { baseDir, exts, recursive } = patternToMatcher(pattern);
    walk(baseDir, recursive, exts, out);
  }
  return [...new Set(out)];
}

// Structural host-plugin types (avoid depending on vite/postcss).
type ViteServerLike = {
  watcher: { add(path: string | readonly string[]): void; on(event: "change" | "add" | "unlink", cb: (file: string) => void): void };
  moduleGraph: { getModuleById(id: string): unknown; invalidateModule(mod: unknown): void };
};
type PostcssRootLike = { append(css: string): void };

export type FluentHtmlPlugin = {
  name: string;
  resolveId(id: string): string | undefined;
  load(id: string): string | undefined;
  configureServer(server: ViteServerLike): void;
  // PostCSS form:
  postcssPlugin: string;
  Once(root: PostcssRootLike): void;
  /** Test/inspection hook: the generated `@source inline(...)` block for the configured content. */
  generate(): string;
};

/**
 * Build the Vite/PostCSS plugin. The same object satisfies both host contracts;
 * `generate()` is exposed for inspection/tests.
 */
export function fluentHtmlPlugin(options: PluginOptions = {}): FluentHtmlPlugin {
  const { content = DEFAULT_CONTENT, ...extractorOptions } = options;
  const generate = (): string => generateFluentSafelist(globFiles(content), extractorOptions);

  return {
    name: "fluent-html-safelist",

    resolveId(id: string): string | undefined {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },
    load(id: string): string | undefined {
      return id === RESOLVED_ID ? generate() : undefined;
    },
    configureServer(server: ViteServerLike): void {
      // Re-glob + invalidate the virtual module whenever a content file changes.
      server.watcher.on("change", () => {
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
      });
    },

    postcssPlugin: "fluent-html-safelist",
    Once(root: PostcssRootLike): void {
      root.append(generate());
    },

    generate,
  };
}
