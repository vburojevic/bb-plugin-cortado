// Small helpers shared by the tests: read the plugin's files and split a theme
// stylesheet into its blocks.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
export const manifest = JSON.parse(read("package.json"));

/** Every top-level `selector { ... }` block, keyed by its selector on one line. */
export function blocks(css) {
  const out = new Map();
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector, body] of bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    out.set(selector.replace(/\s+/g, " ").trim(), declarations(body));
  }
  return out;
}

/** The declarations of one block as name -> value. */
export function declarations(body) {
  return Object.fromEntries(
    [...body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
  );
}

/** A CSS hex color: #rgb, #rgba, #rrggbb or #rrggbbaa. */
export const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

// The selectors themes/cortado.css uses for each mode.
export const SHARED = ":root, .light, .dark";
export const LIGHT = ":root, .light";
export const DARK = ".dark";
export const LIGHT_CODE = ".bb-code-highlight.bb-code-highlight, .light .bb-code-highlight.bb-code-highlight";
export const DARK_CODE = ".dark .bb-code-highlight.bb-code-highlight";
// The selectors of the fixed palettes, which paint one mode in both.
export const FIXED_CODE =
  ".bb-code-highlight.bb-code-highlight, .light .bb-code-highlight.bb-code-highlight, .dark .bb-code-highlight.bb-code-highlight";
