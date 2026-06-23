import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fluentHtmlPlugin, globFiles } from "./plugin.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fluent-plugin-"));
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
});

describe("fluentHtmlPlugin", () => {
  const setup = (source: string) => {
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "src", "view.ts"), source);
    return fluentHtmlPlugin({ content: [join(dir, "src") + "/**/*.ts"] });
  };

  it("resolves + loads the virtual module to the @source inline block", () => {
    const plugin = setup('.background("red-500").rounded("lg")');
    const resolved = plugin.resolveId("virtual:fluent-html-safelist.css");
    expect(resolved).toBe("\0virtual:fluent-html-safelist.css");
    const css = plugin.load(resolved!);
    expect(css).toContain("@source inline(");
    expect(css).toContain("bg-red-500");
    expect(css).toContain("rounded-lg");
  });

  it("ignores unrelated ids", () => {
    const plugin = setup('.background("red-500")');
    expect(plugin.resolveId("some/other.css")).toBeUndefined();
    expect(plugin.load("some/other.css")).toBeUndefined();
  });

  it("generate() returns the same block (inspection hook)", () => {
    const plugin = setup('.padding("4")');
    expect(plugin.generate()).toContain("p-4");
  });

  it("works as a PostCSS plugin (Once appends the block to the root)", () => {
    const plugin = setup('.textColor("white")');
    let appended = "";
    plugin.Once({ append: (css: string) => { appended += css; } });
    expect(plugin.postcssPlugin).toBe("fluent-html-safelist");
    expect(appended).toContain("text-white");
  });

  it("propagates onUnresolved:'error' through the plugin", () => {
    const plugin = setup(".background(dynamicVar)");
    expect(() => plugin.generate()).toThrow(/unresolved \.background/);
  });
});
