import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { themeToCss, themeToManifest } from "./theme.js";
import { generateFluentSafelist } from "./safelist.js";

const theme = {
  colors: { brand: "#ff5500", forest: "#2d5016" },
  spacing: { gutter: "1.5rem" },
  fontSize: { hero: "4.5rem" },
  radius: { card: "0.75rem" },
  shadow: { card: "0 2px 8px rgba(0,0,0,0.1)" },
} as const;

describe("themeToCss", () => {
  it("emits an @theme block with the v4 namespace prefixes", () => {
    const css = themeToCss(theme);
    expect(css).toContain("@theme {");
    expect(css).toContain("--color-brand: #ff5500;");
    expect(css).toContain("--color-forest: #2d5016;");
    expect(css).toContain("--spacing-gutter: 1.5rem;");
    expect(css).toContain("--text-hero: 4.5rem;");
    expect(css).toContain("--radius-card: 0.75rem;");
    expect(css).toContain("--shadow-card: 0 2px 8px rgba(0,0,0,0.1);");
  });

  it("returns empty string for an empty theme", () => {
    expect(themeToCss({})).toBe("");
  });
});

describe("themeToManifest", () => {
  it("force-lists token utilities (variable-usage safety net)", () => {
    const m = themeToManifest(theme);
    for (const cls of ["bg-brand", "text-brand", "border-brand", "ring-brand", "p-gutter", "gap-gutter", "text-hero", "rounded-card", "shadow-card"]) {
      expect(m).toContain(cls);
    }
  });
});

describe("generateFluentSafelist with { theme }", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "fluent-theme-")); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it("prepends the @theme block and merges the manifest into @source inline", () => {
    const f = join(dir, "v.ts");
    writeFileSync(f, '.background("brand").padding("4")');
    const css = generateFluentSafelist([f], { theme, onUnresolved: "silent" });
    expect(css).toMatch(/^@theme \{/);
    expect(css).toContain("--color-brand: #ff5500;");
    expect(css).toContain("@source inline(");
    expect(css).toContain("bg-brand"); // from source scan AND manifest
    expect(css).toContain("p-gutter"); // from manifest only (never used literally)
  });
});
