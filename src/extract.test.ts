import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractClasses, scan, scanFluent, extractDefaultClasses } from "./extract.js";

const has = (arr: readonly string[], x: string): void => assert.ok(arr.includes(x), `expected to include "${x}"`);
const hasAll = (arr: readonly string[], xs: readonly string[]): void => xs.forEach((x) => has(arr, x));
const lacks = (arr: readonly string[], x: string): void => assert.ok(!arr.includes(x), `expected NOT to include "${x}"`);

describe("extractClasses — vocab-driven method extraction", () => {
  it("single-arg, two-arg, zero-arg methods", () => {
    has(extractClasses('.bg("red-500")'), "bg-red-500");
    has(extractClasses('.p("x", "4")'), "px-4");
    has(extractClasses(".flex()"), "flex");
  });

  it("chained calls", () => {
    hasAll(extractClasses('.p("4").bg("blue-500").text("white").rounded()'), ["p-4", "bg-blue-500", "text-white", "rounded"]);
  });

  it("strips `as` casts (const, type, generic, string-literal; on either arg)", () => {
    has(extractClasses('.animate("float" as const)'), "animate-float");
    has(extractClasses('.animate("float" as TailwindAnimate)'), "animate-float");
    has(extractClasses('.animate("float" as Custom<Animate>)'), "animate-float");
    has(extractClasses('.p("x" as const, "4")'), "px-4");
    has(extractClasses('.p("x", "4" as const)'), "px-4");
    has(extractClasses('.bg("red-500" as "red-500")'), "bg-red-500");
  });

  it("direct setClass/addClass literals", () => {
    hasAll(extractClasses('.setClass("flex items-center gap-2")'), ["flex", "items-center", "gap-2"]);
    hasAll(extractClasses('.addClass("mt-4 text-sm")'), ["mt-4", "text-sm"]);
  });

  it("variant + breakpoint + nested (object form)", () => {
    has(extractClasses('.hover({ bg: "blue-600" })'), "hover:bg-blue-600");
    has(extractClasses('.md({ px: "8" })'), "md:px-8");
    has(extractClasses('.dark({ hover: { bg: "red-500" } })'), "dark:hover:bg-red-500");
    has(extractClasses('.xl2({ px: "16" })'), "2xl:px-16");
    has(extractClasses('.variant("data-[state=open]", { rounded: "lg" })'), "data-[state=open]:rounded-lg");
    has(extractClasses('.variant("@sm", { flex: "row" })'), "@sm:flex-row");
  });

  it("object value forms: flags, tuples, numbers, skipped false/undefined", () => {
    has(extractClasses('.hover({ truncate: true })'), "hover:truncate");
    has(extractClasses('.focus({ ring: true })'), "focus:ring");
    has(extractClasses('.hover({ opacity: 50 })'), "hover:opacity-50");
    has(extractClasses('.hover({ translateY: "-0.5" })'), "hover:-translate-y-0.5");
    has(extractClasses('.hover({ border: ["top", "red-500"] })'), "hover:border-t-red-500");
    hasAll(extractClasses('.hover({ gradient: ["red-500", "blue-500", "to-br"] })'),
      ["hover:bg-linear-to-br", "hover:from-red-500", "hover:to-blue-500"]);
    lacks(extractClasses('.hover({ truncate: false, bg: undefined })'), "hover:truncate");
    lacks(extractClasses('.hover({ bg: undefined })'), "hover:bg-undefined");
  });

  it("nested variant does NOT over-emit partial-prefix / unprefixed classes (F-A-160)", () => {
    const out = extractClasses('.dark({ hover: { bg: "red-500" } })');
    has(out, "dark:hover:bg-red-500");
    lacks(out, "hover:bg-red-500"); // wrong prefix (outer-body re-scan)
    lacks(out, "dark:bg-red-500");  // wrong prefix
    lacks(out, "bg-red-500");       // unprefixed (flat scan reaching into the object)
  });

  it("same-named non-fluent calls are ignored (receiver/shape guards)", () => {
    const out = extractClasses('el.focus(); stream.first(cb); queue.last({ priority: 1 })');
    assert.equal(out.filter((c) => c.startsWith("focus:") || c.startsWith("first:") || c.startsWith("last:")).length, 0);
  });

  it("semantic direction mapping (padding/margin/border)", () => {
    for (const [input, expected] of [
      ['.p("top", "2")', "pt-2"],
      ['.p("bottom", "2")', "pb-2"],
      ['.p("left", "2")', "pl-2"],
      ['.p("right", "2")', "pr-2"],
      ['.m("top", "4")', "mt-4"],
      ['.border("top", "2")', "border-t-2"],
      ['.border("left", "blue-300")', "border-l-blue-300"],
    ] as const) {
      has(extractClasses(input), expected);
    }
  });

  it("unit-overload arbitrary values (px/rem/vh/%/negatives)", () => {
    for (const [input, expected] of [
      ['.w("px", 180)', "w-[180px]"],
      ['.w("rem", 12)', "w-[12rem]"],
      ['.p("px", 16)', "p-[16px]"],
      ['.gap("px", 8)', "gap-[8px]"],
      ['.minH("vh", 50)', "min-h-[50vh]"],
      ['.top("px", -100)', "top-[-100px]"],
      ['.left("%", -50)', "left-[-50%]"],
    ] as const) {
      has(extractClasses(input), expected);
    }
  });

  it("non-unit directional methods do NOT get an arbitrary value (overflow/overscroll)", () => {
    has(extractClasses('.overflow("x", "auto")'), "overflow-x-auto");
    has(extractClasses('.overscroll("y", "none")'), "overscroll-y-none");
  });

  it("custom/straggler rows (border bare, rounded corner, translate 2-arg, group slash)", () => {
    has(extractClasses(".border()"), "border");
    has(extractClasses('.rounded("tl", "lg")'), "rounded-tl-lg");
    has(extractClasses('.translate("x", "2")'), "translate-x-2");
    has(extractClasses('.group("sidebar")'), "group/sidebar");
    has(extractClasses(".group()"), "group");
  });

  it("filters, transforms, list-style, will-change, v4 gradients", () => {
    has(extractClasses('.brightness("75")'), "brightness-75");
    has(extractClasses(".grayscale()"), "grayscale");
    has(extractClasses('.backdropBlur("sm")'), "backdrop-blur-sm");
    has(extractClasses('.skewX("6")'), "skew-x-6");
    has(extractClasses('.list("disc")'), "list-disc");
    has(extractClasses('.willChange("transform")'), "will-change-transform");
    has(extractClasses('.bgLinear("to-br")'), "bg-linear-to-br");
  });
});

describe("scan — unresolved (non-literal) argument detection", () => {
  it("flags a variable arg as unresolved", () => {
    const { unresolved } = scan(".bg(myVar)");
    assert.equal(unresolved.length, 1);
    assert.equal(unresolved[0]!.method, "bg");
    assert.equal(unresolved[0]!.argText, "myVar");
  });

  it("flags a ternary/expression arg, captures the raw text", () => {
    const { unresolved } = scan('.bg(hovered ? "leaf" : "moss")');
    assert.equal(unresolved.length, 1);
    assert.equal(unresolved[0]!.argText, 'hovered ? "leaf" : "moss"');
  });

  it("does not flag fully-literal calls", () => {
    assert.equal(scan('.bg("red-500").p("4")').unresolved.length, 0);
  });

  it("threads the file name when given", () => {
    const u = scan(".bg(c)", "a/b.ts").unresolved[0]!;
    assert.equal(u.file, "a/b.ts");
    assert.equal(u.method, "bg");
  });

  // .cssProp (fluent-html ≥6.8.0 typed escape) — a vocab custom row, so it
  // inherits literal extraction + unresolved tracking like any utility.
  it("extracts literal .cssProp() calls (spaces → underscores)", () => {
    const { classes, unresolved } = scan('.cssProp("mask-repeat", "no-repeat").cssProp("border", "1px solid red")');
    assert.ok(classes.has("[mask-repeat:no-repeat]"), "arbitrary-property class extracted");
    assert.ok(classes.has("[border:1px_solid_red]"), "spaces folded to underscores");
    assert.equal(unresolved.length, 0);
  });

  it("flags a non-literal .cssProp() value as unresolved", () => {
    const { unresolved } = scan('.cssProp("--glow", glowValue)', "views/card.ts");
    assert.equal(unresolved.length, 1);
    assert.equal(unresolved[0]!.method, "cssProp");
    assert.equal(unresolved[0]!.file, "views/card.ts");
  });

  it(".cssProp inside a variant object gets the variant prefix", () => {
    const { classes } = scan('.hover({ cssProp: ["scale", "1.02"] })');
    assert.ok(classes.has("hover:[scale:1.02]"), `got: ${[...classes].join(" ")}`);
  });

  it("non-literal variant-object values and spreads are unresolved (→ staticManifest)", () => {
    const { classes, unresolved } = scan('.hover({ bg: active ? "blue-600" : undefined })', "views/card.ts");
    assert.equal(unresolved.length, 1);
    assert.equal(unresolved[0]!.method, "bg");
    assert.equal(unresolved[0]!.file, "views/card.ts");
    assert.equal([...classes].filter((c) => c.startsWith("hover:")).length, 0);

    const spread = scan('.hover({ ...glowPreset, bg: "blue-600" })');
    assert.equal(spread.unresolved.length, 1);
    assert.ok(spread.classes.has("hover:bg-blue-600"), "literal keys around a spread still extract");
  });

  it("a non-literal .variant() name is unresolved", () => {
    const { unresolved } = scan(".variant(stateName, { bg: 'blue-50' })");
    assert.equal(unresolved.length, 1);
    assert.equal(unresolved[0]!.method, "variant");
  });
});

describe("scan — name-collision guards (receiver + arity)", () => {
  it("does not flag static built-in `.from()` (Buffer/Readable/Array) as the gradient", () => {
    const src = "Buffer.from(buf); Readable.from(stream); Array.from(map.values());";
    assert.equal(scan(src).unresolved.length, 0);
  });

  it("still resolves a real chained gradient `.from(\"…\")`", () => {
    has([...scanFluent('Div().from("blue-500")').classes], "from-blue-500");
  });

  it("does not flag the form-binding `f.hidden(name, value)` (display `.hidden()` is 0-arg)", () => {
    assert.equal(scan('f.hidden("email", user.email)').unresolved.length, 0);
  });

  it("still emits the 0-arg display `.hidden()`", () => {
    has([...scanFluent("Div().hidden()").classes], "hidden");
  });

  it("does not flag the form-binding `f.select(name, options)` (user-select `.select` is 1-arg)", () => {
    assert.equal(scan('f.select("reason", [{ value: "a", label: "A" }])').unresolved.length, 0);
  });

  it("still emits the 1-arg user-select `.select(\"none\")`", () => {
    has([...scanFluent('Div().select("none")').classes], "select-none");
  });
});

describe("scan — comments are not scanned", () => {
  it("ignores a fluent call mentioned in a line comment", () => {
    assert.equal(scan("// note: .maxW(width) is invisible to Oxide\nDiv()").unresolved.length, 0);
  });

  it("ignores a fluent call in a block comment", () => {
    assert.equal(scan("/* each .w(...) is a literal */").unresolved.length, 0);
  });

  it("does not safelist a class only named in a comment", () => {
    lacks([...scanFluent('// example: .bg("primarry")').classes], "bg-primarry");
  });

  it("preserves `//` inside string literals (URLs) so following code still scans", () => {
    has([...scanFluent('Img().setSrc("https://x"); Div().block()').classes], "block");
  });
});

describe("scanFluent — safelist scope (excludes literal/default tokens)", () => {
  it("includes method-generated classes (invisible to Oxide)", () => {
    has([...scanFluent('.bg("red-500")').classes], "bg-red-500");
  });

  it("excludes top-level literal default + direct tokens (Oxide already sees them)", () => {
    const classes = [...scanFluent('.setClass("flex items-center") const x = "p-4"').classes];
    lacks(classes, "flex");
    lacks(classes, "p-4");
  });

  it("includes variant-object classes (NOT literal — prefix is synthesized)", () => {
    has([...scanFluent('.hover({ bg: "blue-600" })').classes], "hover:bg-blue-600");
    has([...scanFluent('.variant("aria-[busy]", { opacity: "50" })').classes], "aria-[busy]:opacity-50");
  });
});

describe("extractDefaultClasses", () => {
  it("returns class-like candidates from arbitrary content", () => {
    hasAll(extractDefaultClasses('class="flex p-4"'), ["flex", "p-4"]);
  });

  it("does not swallow a fluent call expression as a class token (F-A-161)", () => {
    const out = extractDefaultClasses('A("Home").setHtmx(routes.list).p("x", "4")');
    lacks(out, "setHtmx(routes.list)");
    assert.ok(out.every((t) => !t.includes("(") && !t.includes(")")), "no token contains a paren");
  });

  it("keeps an arbitrary `[...]` value that contains parens (F-A-161)", () => {
    has(extractDefaultClasses('<div class="flex bg-[url(/x.png)]">'), "bg-[url(/x.png)]");
  });
});
