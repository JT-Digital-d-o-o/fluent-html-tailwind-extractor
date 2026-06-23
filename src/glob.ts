/**
 * A minimal zero-dependency glob for content discovery in prebuild scripts —
 * handles the patterns the safelist needs (`**\/*.{a,b}` and `**\/*.ext`). Pass
 * the result to {@link generateFluentSafelist}.
 *
 * @module
 */
import { readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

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

/** Resolve content globs to a deduped file list (skips `node_modules` + dotdirs). */
export function globFiles(patterns: readonly string[]): string[] {
  const out: string[] = [];
  for (const pattern of patterns) {
    const { baseDir, exts, recursive } = patternToMatcher(pattern);
    walk(baseDir, recursive, exts, out);
  }
  return [...new Set(out)];
}
