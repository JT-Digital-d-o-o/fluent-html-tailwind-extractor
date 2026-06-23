/** A fluent styling call whose argument(s) the static scanner couldn't resolve to a literal. */
export type UnresolvedCall = {
    readonly file?: string;
    readonly method: string;
    readonly argText: string;
};
/**
 * Strip TypeScript `as` cast expressions so they don't break literal-arg parsing.
 * Handles: `as const`, `as SomeType`, `as Type<Generic>`, `as "literal"`.
 */
export declare function stripTypeCasts(content: string): string;
/**
 * The default Tailwind class-candidate regex — exported so apps stop
 * cargo-culting a subtly-divergent copy (F-C-054). Mirrors Tailwind's built-in
 * scan so this extractor can fully replace it (HTML `class="…"`, template
 * literals, etc.).
 */
export declare function extractDefaultClasses(content: string): string[];
/** Scan one source string → every class candidate it emits + the unresolved call-sites. */
export declare function scan(content: string, file?: string): {
    classes: Set<string>;
    unresolved: UnresolvedCall[];
};
/**
 * Scan one source string → only the classes invisible to Tailwind v4's auto
 * scanner (method-generated + variant-prefixed), for safelisting. Excludes
 * literal default/direct tokens that v4 already detects.
 */
export declare function scanFluent(content: string, file?: string): {
    classes: Set<string>;
    unresolved: UnresolvedCall[];
};
/**
 * Extract the Tailwind classes a fluent-html source string emits — the
 * per-content building block. v4 + vocab-driven. Returns resolved classes only;
 * use {@link scan} (or `generateFluentSafelist`) when you need the unresolved
 * call-sites too.
 */
export declare function extractClasses(content: string): string[];
