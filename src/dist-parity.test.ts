/**
 * Dist-parity guard: consumers install the COMMITTED dist (no prepare script),
 * while the rest of this suite runs from src via tsx — a stale dist ships
 * silently. This test drives the built entry itself, so forgetting `npm run
 * build` before committing fails here. (Found the hard way: 3.0.0's
 * variant-object scanning sat in src while dist still shipped 2.1.0 behavior,
 * silently dropping every `md:`/`hover:` class from consumer safelists.)
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — built output; absent until the first `npm run build`.
import { generateFluentSafelist } from "../dist/index.js";

describe("dist parity (built output, not src)", () => {
  it("built extractor scans variant objects", () => {
    const dir = mkdtempSync(join(tmpdir(), "extractor-dist-"));
    const file = join(dir, "probe.ts");
    writeFileSync(
      file,
      'import { Div } from "fluent-html";\n' +
        'Div().p("4").md({ px: "8" }).hover({ bg: "blue-600" }).sm({ tableCell: true });\n',
    );
    const css = generateFluentSafelist([file], { onUnresolved: "error" });
    for (const cls of ["p-4", "md:px-8", "hover:bg-blue-600", "sm:table-cell"]) {
      assert.ok(css.includes(cls), `built dist must emit ${cls} — stale dist? run \`npm run build\` and commit it`);
    }
  });
});
