import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync, existsSync } from "node:fs";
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

describe("fluentHtmlPlugin — writes the safelist file (no bundler-internal coupling)", () => {
  const setup = (source: string) => {
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "src", "view.ts"), source);
    const outFile = join(dir, "src", "fluent-safelist.css");
    const plugin = fluentHtmlPlugin({
      content: [join(dir, "src") + "/**/*.ts"],
      outFile,
      theme: { colors: { brand: "#ff5500" } },
      onUnresolved: "silent",
    });
    return { plugin, outFile };
  };

  it("buildStart writes the @theme + @source inline block", () => {
    const { plugin, outFile } = setup('.background("brand").rounded("lg")');
    expect(existsSync(outFile)).toBe(false);
    plugin.buildStart();
    expect(existsSync(outFile)).toBe(true);
    const css = readFileSync(outFile, "utf8");
    expect(css).toContain("@theme {");
    expect(css).toContain("--color-brand: #ff5500;");
    expect(css).toContain("@source inline(");
    expect(css).toContain("bg-brand"); // theme manifest (render-time only)
    expect(css).toContain("rounded-lg"); // scanned
  });

  it("write() regenerates on demand (used by the dev watcher)", () => {
    const { plugin, outFile } = setup('.padding("4")');
    plugin.write();
    expect(readFileSync(outFile, "utf8")).toContain("p-4");
  });

  it("configureServer wires the watcher to regenerate on change", () => {
    const { plugin, outFile } = setup('.textColor("white")');
    const handlers: Record<string, () => void> = {};
    plugin.configureServer({ watcher: { on: (ev, cb) => { handlers[ev] = cb; } } });
    expect(existsSync(outFile)).toBe(false);
    handlers["change"]!(); // simulate a file change
    expect(readFileSync(outFile, "utf8")).toContain("text-white");
  });

  it("propagates onUnresolved:'error' on a non-literal arg", () => {
    const { plugin } = setup(".background(dynamicVar)");
    // override silent for this case
    const p2 = fluentHtmlPlugin({ content: [join(dir, "src") + "/**/*.ts"], outFile: join(dir, "x.css") });
    expect(() => p2.buildStart()).toThrow(/unresolved \.background/);
    void plugin;
  });
});
