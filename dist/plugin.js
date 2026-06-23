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
const DEFAULT_CONTENT = ["./src/**/*.{ts,tsx}", "./public/**/*.html"];
const DEFAULT_OUTFILE = "./src/fluent-safelist.css";
// ── Minimal zero-dep glob (handles `**/*.{a,b}` and `**/*.ext`) ──────
function patternToMatcher(pattern) {
    const p = pattern.replace(/^\.\//, "");
    const recursive = p.includes("**");
    const firstGlob = p.search(/[*?]/);
    const baseDir = (firstGlob === -1 ? p : p.slice(0, firstGlob)).replace(/\/+$/, "") || ".";
    const brace = /\.\{([^}]+)\}$/.exec(p);
    const ext = /\.([A-Za-z0-9]+)$/.exec(p);
    const exts = brace ? brace[1].split(",").map((e) => "." + e.trim()) : ext ? ["." + ext[1]] : [];
    return { baseDir, exts, recursive };
}
function walk(dir, recursive, exts, out) {
    if (!existsSync(dir))
        return;
    for (const entry of readdirSync(dir)) {
        if (entry === "node_modules" || entry.startsWith("."))
            continue;
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
            if (recursive)
                walk(full, recursive, exts, out);
        }
        else if (exts.length === 0 || exts.some((e) => full.endsWith(e))) {
            out.push(full);
        }
    }
}
/** Resolve content globs to a deduped file list. Exported for the plugin + tests. */
export function globFiles(patterns) {
    const out = [];
    for (const pattern of patterns) {
        const { baseDir, exts, recursive } = patternToMatcher(pattern);
        walk(baseDir, recursive, exts, out);
    }
    return [...new Set(out)];
}
/**
 * Vite plugin that writes the fluent-class safelist to {@link PluginOptions.outFile}
 * before each build and on every source change in dev. Add the plugin, and
 * `@import` the generated file from your CSS.
 */
export function fluentHtmlPlugin(options = {}) {
    const { content = DEFAULT_CONTENT, outFile = DEFAULT_OUTFILE, ...extractorOptions } = options;
    const write = () => {
        writeFileSync(outFile, generateFluentSafelist(globFiles(content), extractorOptions));
    };
    return {
        name: "fluent-html-safelist",
        buildStart() {
            write();
        },
        configureServer(server) {
            for (const event of ["add", "change", "unlink"])
                server.watcher.on(event, write);
        },
        write,
    };
}
