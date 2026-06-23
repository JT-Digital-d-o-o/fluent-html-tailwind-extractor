/**
 * `fluentHtmlPlugin` — a tiny Vite plugin with exactly one job: **write the
 * safelist to a real `.css` file** (at build start, and again whenever a source
 * file changes in dev). Your CSS `@import`s that file.
 *
 *   // vite.config.ts
 *   plugins: [tailwindcss(), fluentHtmlPlugin({ content: ["./src/** /*.ts"], theme })]
 *   // app.css
 *   @import "tailwindcss";
 *   @import "./fluent-safelist.css";   // generated; add it to .gitignore
 *
 * Why a real file and not a virtual module? `@tailwindcss/vite` resolves CSS
 * `@import`s from disk (its own resolver), so a Vite virtual module is never
 * seen. A real file is what works — verified against Tailwind v4 + Vite. There
 * is deliberately no bundler-internal coupling here (no resolveId/transform).
 *
 * For non-Vite setups, call {@link generateFluentSafelist} in a prebuild script
 * and write the file yourself — same result.
 *
 * @module
 */
import { writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { generateFluentSafelist } from "./safelist.js";
import type { ExtractorOptions } from "./safelist.js";

export type PluginOptions = ExtractorOptions & {
  /** Globs to scan. Default `["./src/**\/*.{ts,tsx}", "./public/**\/*.html"]`. */
  readonly content?: readonly string[];
  /** File to write the safelist to (your CSS `@import`s it). Default `./src/fluent-safelist.css`. */
  readonly outFile?: string;
};

const DEFAULT_CONTENT = ["./src/**/*.{ts,tsx}", "./public/**/*.html"] as const;
const DEFAULT_OUTFILE = "./src/fluent-safelist.css";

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

/** Minimal structural slice of Vite's dev server (avoids a hard vite dependency). */
type ViteDevServer = { watcher: { on(event: "add" | "change" | "unlink", cb: (file: string) => void): void } };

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
export function fluentHtmlPlugin(options: PluginOptions = {}): FluentHtmlPlugin {
  const { content = DEFAULT_CONTENT, outFile = DEFAULT_OUTFILE, ...extractorOptions } = options;
  const write = (): void => {
    writeFileSync(outFile, generateFluentSafelist(globFiles(content), extractorOptions));
  };
  return {
    name: "fluent-html-safelist",
    buildStart() {
      write();
    },
    configureServer(server: ViteDevServer) {
      for (const event of ["add", "change", "unlink"] as const) server.watcher.on(event, write);
    },
    write,
  };
}
