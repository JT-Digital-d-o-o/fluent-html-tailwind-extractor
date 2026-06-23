import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { globFiles } from "./glob.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fluent-glob-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("globFiles", () => {
  it("matches **/*.{ts,tsx} recursively, skips node_modules + dotdirs", () => {
    mkdirSync(join(dir, "src", "sub"), { recursive: true });
    mkdirSync(join(dir, "src", "node_modules"), { recursive: true });
    writeFileSync(join(dir, "src", "a.ts"), "");
    writeFileSync(join(dir, "src", "sub", "b.tsx"), "");
    writeFileSync(join(dir, "src", "c.css"), ""); // wrong ext
    writeFileSync(join(dir, "src", "node_modules", "d.ts"), ""); // skipped
    const files = globFiles([join(dir, "src") + "/**/*.{ts,tsx}"]);
    expect(files.map((f) => f.replace(dir, "").replace(/\\/g, "/")).sort()).toEqual([
      "/src/a.ts",
      "/src/sub/b.tsx",
    ]);
  });

  it("matches a single extension and a non-recursive dir", () => {
    mkdirSync(join(dir, "public"), { recursive: true });
    writeFileSync(join(dir, "public", "index.html"), "");
    writeFileSync(join(dir, "public", "x.ts"), "");
    expect(globFiles([join(dir, "public") + "/**/*.html"]).map((f) => f.replace(dir, ""))).toEqual([
      "/public/index.html",
    ]);
  });
});
