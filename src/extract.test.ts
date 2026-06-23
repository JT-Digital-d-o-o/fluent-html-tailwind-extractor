import { describe, it, expect } from "vitest";
import { extractClasses, scan, scanFluent, extractDefaultClasses } from "./extract.js";

describe("extractClasses — vocab-driven method extraction", () => {
  it("single-arg, two-arg, zero-arg methods", () => {
    expect(extractClasses('.background("red-500")')).toContain("bg-red-500");
    expect(extractClasses('.padding("x", "4")')).toContain("px-4");
    expect(extractClasses(".flex()")).toContain("flex");
  });

  it("chained calls", () => {
    const c = extractClasses('.padding("4").background("blue-500").textColor("white").rounded()');
    expect(c).toEqual(expect.arrayContaining(["p-4", "bg-blue-500", "text-white", "rounded"]));
  });

  it("strips `as` casts (const, type, generic, string-literal; on either arg)", () => {
    expect(extractClasses('.animate("float" as const)')).toContain("animate-float");
    expect(extractClasses('.animate("float" as TailwindAnimate)')).toContain("animate-float");
    expect(extractClasses('.animate("float" as Custom<Animate>)')).toContain("animate-float");
    expect(extractClasses('.padding("x" as const, "4")')).toContain("px-4");
    expect(extractClasses('.padding("x", "4" as const)')).toContain("px-4");
    expect(extractClasses('.background("red-500" as "red-500")')).toContain("bg-red-500");
  });

  it("direct setClass/addClass literals", () => {
    expect(extractClasses('.setClass("flex items-center gap-2")')).toEqual(
      expect.arrayContaining(["flex", "items-center", "gap-2"]),
    );
    expect(extractClasses('.addClass("mt-4 text-sm")')).toEqual(expect.arrayContaining(["mt-4", "text-sm"]));
  });

  it("variant + breakpoint + nested", () => {
    expect(extractClasses('.on("hover", t => t.background("blue-600"))')).toContain("hover:bg-blue-600");
    expect(extractClasses('.at("md", t => t.padding("x", "8"))')).toContain("md:px-8");
    expect(extractClasses('.on("dark", t => t.on("hover", t => t.background("red-500")))')).toContain(
      "dark:hover:bg-red-500",
    );
  });

  it("semantic direction mapping (padding/margin/border)", () => {
    for (const [input, expected] of [
      ['.padding("top", "2")', "pt-2"],
      ['.padding("bottom", "2")', "pb-2"],
      ['.padding("left", "2")', "pl-2"],
      ['.padding("right", "2")', "pr-2"],
      ['.margin("top", "4")', "mt-4"],
      ['.border("top", "2")', "border-t-2"],
      ['.borderColor("left", "blue-300")', "border-l-blue-300"],
    ] as const) {
      expect(extractClasses(input)).toContain(expected);
    }
  });

  it("unit-overload arbitrary values (px/rem/vh/%/negatives)", () => {
    for (const [input, expected] of [
      ['.w("px", 180)', "w-[180px]"],
      ['.w("rem", 12)', "w-[12rem]"],
      ['.padding("px", 16)', "p-[16px]"],
      ['.gap("px", 8)', "gap-[8px]"],
      ['.minH("vh", 50)', "min-h-[50vh]"],
      ['.top("px", -100)', "top-[-100px]"],
      ['.left("%", -50)', "left-[-50%]"],
    ] as const) {
      expect(extractClasses(input)).toContain(expected);
    }
  });

  it("non-unit directional methods do NOT get an arbitrary value (overflow/overscroll)", () => {
    // regression guard: overflow/overscroll have no unit overload (caught by the lib-parity test)
    expect(extractClasses('.overflow("x", "auto")')).toContain("overflow-x-auto");
    expect(extractClasses('.overscroll("y", "none")')).toContain("overscroll-y-none");
  });

  it("custom/straggler rows (border bare, rounded corner, translate 2-arg, group slash)", () => {
    expect(extractClasses(".border()")).toContain("border");
    expect(extractClasses('.rounded("tl", "lg")')).toContain("rounded-tl-lg");
    expect(extractClasses('.translate("x", "2")')).toContain("translate-x-2");
    expect(extractClasses('.group("sidebar")')).toContain("group/sidebar");
    expect(extractClasses(".group()")).toContain("group");
  });

  it("filters, transforms, list-style, will-change", () => {
    expect(extractClasses('.brightness("75")')).toContain("brightness-75");
    expect(extractClasses(".grayscale()")).toContain("grayscale");
    expect(extractClasses('.backdropBlur("sm")')).toContain("backdrop-blur-sm");
    expect(extractClasses('.skewX("6")')).toContain("skew-x-6");
    expect(extractClasses('.listStyleType("disc")')).toContain("list-disc");
    expect(extractClasses('.willChange("transform")')).toContain("will-change-transform");
  });
});

describe("scan — unresolved (non-literal) argument detection", () => {
  it("flags a variable arg as unresolved", () => {
    const { unresolved } = scan(".background(myVar)");
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0]).toMatchObject({ method: "background", argText: "myVar" });
  });

  it("flags a ternary/expression arg, captures the raw text", () => {
    const { unresolved } = scan('.background(hovered ? "leaf" : "moss")');
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0]!.argText).toBe('hovered ? "leaf" : "moss"');
  });

  it("does not flag fully-literal calls", () => {
    expect(scan('.background("red-500").padding("4")').unresolved).toHaveLength(0);
  });

  it("threads the file name when given", () => {
    expect(scan(".background(c)", "a/b.ts").unresolved[0]).toMatchObject({ file: "a/b.ts", method: "background" });
  });
});

describe("scanFluent — safelist scope (excludes literal/default tokens)", () => {
  it("includes method-generated classes (invisible to Oxide)", () => {
    expect([...scanFluent('.background("red-500")').classes]).toContain("bg-red-500");
  });

  it("excludes top-level literal default + direct tokens (Oxide already sees them)", () => {
    const classes = [...scanFluent('.setClass("flex items-center") const x = "p-4"').classes];
    expect(classes).not.toContain("flex"); // literal in setClass → auto-detected
    expect(classes).not.toContain("p-4"); // literal token → auto-detected
  });

  it("includes variant-prefixed direct classes (NOT literal — prefix is synthesized)", () => {
    expect([...scanFluent('.on("hover", t => t.addClass("foo"))').classes]).toContain("hover:foo");
  });
});

describe("extractDefaultClasses", () => {
  it("returns class-like candidates from arbitrary content", () => {
    expect(extractDefaultClasses('class="flex p-4"')).toEqual(expect.arrayContaining(["flex", "p-4"]));
  });
});
