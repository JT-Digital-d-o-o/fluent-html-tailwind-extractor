import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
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

/** Capture console.warn without printing; restore() puts it back. */
function spyConsoleWarn(): { calls: unknown[][]; restore: () => void } {
  const calls: unknown[][] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => { calls.push(args); };
  return { calls, restore: () => { console.warn = original; } };
}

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
    assert.match(css, /^@source inline\("/);
    assert.match(css.trimEnd(), /\);$/);
    for (const cls of ["bg-red-500", "p-4", "rounded-lg"]) assert.ok(css.includes(cls));
  });

  it("is sorted + deduped across files", () => {
    const a = file("a.ts", '.background("red-500").padding("4")');
    const b = file("b.ts", '.padding("4").textColor("white")'); // p-4 duplicated
    const css = generateFluentSafelist([a, b]);
    const inline = /@source inline\("([^"]*)"\)/.exec(css)![1]!;
    const classes = inline.split(" ");
    assert.deepEqual(classes, [...classes].sort());
    assert.equal(classes.filter((c) => c === "p-4").length, 1);
  });

  it("excludes literal default tokens (Oxide auto-detects them)", () => {
    const f = file("a.ts", 'const cls = "text-red-500"; Div().setClass("flex gap-2")');
    const css = generateFluentSafelist([f]);
    assert.ok(!css.includes("text-red-500"));
    assert.ok(!css.includes("flex"));
  });

  it("merges staticManifest", () => {
    const f = file("a.ts", '.background("red-500")');
    const css = generateFluentSafelist([f], { staticManifest: ["bg-forest", "text-moss"], onUnresolved: "silent" });
    for (const cls of ["bg-red-500", "bg-forest", "text-moss"]) assert.ok(css.includes(cls));
  });

  it("returns a comment (valid CSS) when nothing is found", () => {
    const f = file("a.ts", "const x = 1;");
    assert.match(generateFluentSafelist([f]), /no render-time classes/);
  });
});

describe("generateFluentSafelist — onUnresolved policy", () => {
  it('default "error": throws on a non-literal arg, naming method + file', () => {
    const f = file("a.ts", "const c = pick(); Button().background(c)");
    assert.throws(() => generateFluentSafelist([f]), /unresolved \.background\(c\)/);
    assert.throws(() => generateFluentSafelist([f]), /a\.ts/);
  });

  it('default "error": a non-literal .cssProp() value is a build error (silent style loss guard)', () => {
    const f = file("card.ts", 'Div().cssProp("--glow", glowValue)');
    assert.throws(() => generateFluentSafelist([f]), /unresolved \.cssProp\(/);
    assert.throws(() => generateFluentSafelist([f]), /card\.ts/);
  });

  it('"warn": logs but does not throw', () => {
    const spy = spyConsoleWarn();
    try {
      const f = file("a.ts", ".background(c)");
      assert.doesNotThrow(() => generateFluentSafelist([f], { onUnresolved: "warn" }));
      assert.equal(spy.calls.length, 1);
    } finally {
      spy.restore();
    }
  });

  it('"silent": neither throws nor logs', () => {
    const spy = spyConsoleWarn();
    try {
      const f = file("a.ts", ".background(c)");
      assert.doesNotThrow(() => generateFluentSafelist([f], { onUnresolved: "silent" }));
      assert.equal(spy.calls.length, 0);
    } finally {
      spy.restore();
    }
  });
});

describe("generateFluentSafelist — sanitizer (hostile fixtures)", () => {
  it("rejects tokens with breakout chars, keeps safe ones, warns about the skip", () => {
    const spy = spyConsoleWarn();
    try {
      const css = generateFluentSafelist([], {
        staticManifest: ['bg-red"); content:"evil', "p-4", "after:content-[';']"],
        onUnresolved: "silent",
      });
      assert.ok(css.includes("p-4"));
      assert.ok(!css.includes("evil")); // quote/`;` breakout rejected
      assert.ok(!css.includes("after:content")); // contains a quote → rejected
      assert.ok(spy.calls.length > 0); // skip surfaced, never silent
    } finally {
      spy.restore();
    }
  });

  it("keeps legitimate arbitrary values (brackets/#/underscore)", () => {
    const css = generateFluentSafelist([], {
      staticManifest: ["w-[180px]", "bg-[#0d1f0f]", "grid-cols-[1fr_2fr]", "[&>*]:p-4"],
      onUnresolved: "silent",
    });
    for (const cls of ["w-[180px]", "bg-[#0d1f0f]", "grid-cols-[1fr_2fr]", "[&>*]:p-4"]) assert.ok(css.includes(cls));
  });
});
