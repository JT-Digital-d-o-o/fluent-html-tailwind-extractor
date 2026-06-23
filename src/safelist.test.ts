import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { generateFluentSafelist } from "./safelist.js";

let dir: string;
const file = (name: string, content: string): string => {
  const p = join(dir, name);
  writeFileSync(p, content);
  return p;
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fluent-safelist-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("generateFluentSafelist — emission", () => {
  it("emits a single @source inline(...) block of the render-time classes", () => {
    const f = file("a.ts", 'Button("Go").background("red-500").padding("4").rounded("lg")');
    const css = generateFluentSafelist([f]);
    expect(css).toMatch(/^@source inline\("/);
    expect(css.trimEnd()).toMatch(/\);$/);
    for (const cls of ["bg-red-500", "p-4", "rounded-lg"]) expect(css).toContain(cls);
  });

  it("is sorted + deduped across files", () => {
    const a = file("a.ts", '.background("red-500").padding("4")');
    const b = file("b.ts", '.padding("4").textColor("white")'); // p-4 duplicated
    const css = generateFluentSafelist([a, b]);
    const inline = /@source inline\("([^"]*)"\)/.exec(css)![1]!;
    const classes = inline.split(" ");
    expect(classes).toEqual([...classes].sort());
    expect(classes.filter((c) => c === "p-4")).toHaveLength(1);
  });

  it("excludes literal default tokens (Oxide auto-detects them)", () => {
    const f = file("a.ts", 'const cls = "text-red-500"; Div().setClass("flex gap-2")');
    const css = generateFluentSafelist([f]);
    expect(css).not.toContain("text-red-500");
    expect(css).not.toContain("flex");
  });

  it("merges staticManifest", () => {
    const f = file("a.ts", '.background("red-500")');
    const css = generateFluentSafelist([f], { staticManifest: ["bg-forest", "text-moss"], onUnresolved: "silent" });
    for (const cls of ["bg-red-500", "bg-forest", "text-moss"]) expect(css).toContain(cls);
  });

  it("returns a comment (valid CSS) when nothing is found", () => {
    const f = file("a.ts", "const x = 1;");
    expect(generateFluentSafelist([f])).toMatch(/no render-time classes/);
  });
});

describe("generateFluentSafelist — onUnresolved policy", () => {
  it('default "error": throws on a non-literal arg, naming method + file', () => {
    const f = file("a.ts", "const c = pick(); Button().background(c)");
    expect(() => generateFluentSafelist([f])).toThrow(/unresolved \.background\(c\)/);
    expect(() => generateFluentSafelist([f])).toThrow(/a\.ts/);
  });

  it('"warn": logs but does not throw', () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const f = file("a.ts", ".background(c)");
    expect(() => generateFluentSafelist([f], { onUnresolved: "warn" })).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('"silent": neither throws nor logs', () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const f = file("a.ts", ".background(c)");
    expect(() => generateFluentSafelist([f], { onUnresolved: "silent" })).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("generateFluentSafelist — sanitizer (hostile fixtures)", () => {
  it("rejects tokens with breakout chars, keeps safe ones, warns about the skip", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const css = generateFluentSafelist([], {
      staticManifest: ['bg-red"); content:"evil', "p-4", "after:content-[';']"],
      onUnresolved: "silent",
    });
    expect(css).toContain("p-4");
    expect(css).not.toContain("evil"); // quote/`;` breakout rejected
    expect(css).not.toContain("after:content"); // contains a quote → rejected
    expect(warn).toHaveBeenCalled(); // skip surfaced, never silent
    warn.mockRestore();
  });

  it("keeps legitimate arbitrary values (brackets/#/underscore)", () => {
    const css = generateFluentSafelist([], {
      staticManifest: ["w-[180px]", "bg-[#0d1f0f]", "grid-cols-[1fr_2fr]", "[&>*]:p-4"],
      onUnresolved: "silent",
    });
    for (const cls of ["w-[180px]", "bg-[#0d1f0f]", "grid-cols-[1fr_2fr]", "[&>*]:p-4"]) expect(css).toContain(cls);
  });
});
