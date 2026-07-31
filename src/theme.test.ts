import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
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
  fonts: { display: "Inter, sans-serif" },
} as const;

describe("themeToCss", () => {
  it("emits an @theme block with the v4 namespace prefixes", () => {
    const css = themeToCss(theme);
    for (const line of [
      "@theme {",
      "--color-brand: #ff5500;",
      "--color-forest: #2d5016;",
      "--spacing-gutter: 1.5rem;",
      "--text-hero: 4.5rem;",
      "--radius-card: 0.75rem;",
      "--shadow-card: 0 2px 8px rgba(0,0,0,0.1);",
      "--font-display: Inter, sans-serif;",
    ]) {
      assert.ok(css.includes(line), `expected @theme to include "${line}"`);
    }
  });

  it("returns empty string for an empty theme", () => {
    assert.equal(themeToCss({}), "");
  });
});

describe("themeToManifest", () => {
  it("force-lists token utilities (variable-usage safety net)", () => {
    const m = themeToManifest(theme);
    for (const cls of ["bg-brand", "text-brand", "border-brand", "ring-brand", "p-gutter", "gap-gutter", "text-hero", "rounded-card", "shadow-card", "font-display"]) {
      assert.ok(m.includes(cls), `expected manifest to include "${cls}"`);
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
    assert.match(css, /^@theme \{/);
    assert.ok(css.includes("--color-brand: #ff5500;"));
    assert.ok(css.includes("@source inline("));
    assert.ok(css.includes("bg-brand")); // from source scan AND manifest
    assert.ok(css.includes("p-gutter")); // from manifest only (never used literally)
  });
});
