// Cortado Dark and Cortado Light are built from cortado.css, and every theme in
// package.json has its stylesheet and valid code theme JSON that matches it.
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { variant } from "../scripts/build-variants.mjs";
import {
  blocks,
  DARK,
  DARK_CODE,
  FIXED_CODE,
  HEX,
  LIGHT,
  LIGHT_CODE,
  manifest,
  read,
  root,
  SHARED,
} from "./helpers.mjs";

// What bb's theming reference says a theme sets itself because bb does not
// derive it: the anchors, the accent, the text tiers and the semantic colors.
const REQUIRED = [
  "--canvas",
  "--ink",
  "--primary",
  "--primary-foreground",
  "--muted-foreground",
  "--readback-foreground",
  "--subtle-foreground",
  "--destructive",
  "--destructive-text",
  "--warning",
  "--warning-text",
  "--attention",
  "--success",
  "--diff-added",
  "--diff-removed",
  "--pr-merged",
  "--file-accent",
];

const ANSI_NAMES = [
  "Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White",
  "BrightBlack", "BrightRed", "BrightGreen", "BrightYellow", "BrightBlue",
  "BrightMagenta", "BrightCyan", "BrightWhite",
];

const source = blocks(read("themes/cortado.css"));
const fixedFile = (mode) => `themes/cortado-${mode}.css`;

/** The variables a stylesheet resolves to in one of bb's modes. */
function modeVars(cssPath, mode) {
  const parsed = blocks(read(cssPath));
  if (parsed.has(DARK)) {
    // A stylesheet that follows the mode: `:root` matches in dark mode too.
    return { ...parsed.get(SHARED), ...parsed.get(LIGHT), ...(mode === "dark" ? parsed.get(DARK) : {}) };
  }
  return parsed.get(SHARED);
}

describe("themes/cortado.css", () => {
  test("has the shared, light, dark and both code blocks", () => {
    assert.deepEqual([...source.keys()].sort(), [SHARED, LIGHT, DARK, LIGHT_CODE, DARK_CODE].sort());
  });

  test("light and dark set the same variables, so neither mode inherits the other's colors", () => {
    assert.deepEqual(Object.keys(source.get(DARK)).sort(), Object.keys(source.get(LIGHT)).sort());
    assert.deepEqual(Object.keys(source.get(DARK_CODE)).sort(), Object.keys(source.get(LIGHT_CODE)).sort());
  });

  for (const [mode, selector, code] of [["light", LIGHT, LIGHT_CODE], ["dark", DARK, DARK_CODE]]) {
    test(`${mode}: sets every variable bb does not derive, the ANSI palette and valid hex colors`, () => {
      const vars = source.get(selector);
      assert.equal(vars["color-scheme"], mode);
      for (const name of REQUIRED) assert.ok(vars[name], `${name} is set`);
      for (let index = 0; index < 16; index++) {
        assert.match(vars[`--ansi-${index}`] ?? "", HEX, `--ansi-${index}`);
        assert.match(vars[`--ansi-bg-fg-${index}`] ?? "", HEX, `--ansi-bg-fg-${index}`);
      }
      for (const [name, value] of Object.entries({ ...vars, ...source.get(code) })) {
        if (value.startsWith("#")) assert.match(value, HEX, name);
      }
    });
  }
});

describe("Cortado Dark and Cortado Light (scripts/build-variants.mjs)", () => {
  for (const mode of ["dark", "light"]) {
    test(`${fixedFile(mode)} is exactly what the script builds`, () => {
      assert.equal(read(fixedFile(mode)), variant(mode), `${fixedFile(mode)} is stale: run npm run build`);
    });

    test(`${fixedFile(mode)} paints cortado.css's ${mode} palette in both modes`, () => {
      const fixed = blocks(read(fixedFile(mode)));
      assert.deepEqual([...fixed.keys()], [SHARED, FIXED_CODE]);
      assert.deepEqual(fixed.get(SHARED), {
        ...source.get(SHARED),
        ...source.get(mode === "dark" ? DARK : LIGHT),
      });
      assert.deepEqual(fixed.get(FIXED_CODE), source.get(mode === "dark" ? DARK_CODE : LIGHT_CODE));
    });
  }
});

describe("manifest themes", () => {
  const themes = manifest.bb.themes;

  test("declares Cortado, Cortado Dark and Cortado Light with unique ids", () => {
    assert.deepEqual(
      themes.map((theme) => theme.id),
      ["cortado", "cortado-dark", "cortado-light"],
    );
  });

  for (const theme of themes) {
    describe(theme.name, () => {
      test("its stylesheet exists and fits bb's size cap", () => {
        assert.match(theme.css, /^\.\/themes\/[\w-]+\.css$/);
        const path = join(root, theme.css);
        assert.ok(existsSync(path), `${theme.css} is missing`);
        assert.ok(statSync(path).size < 256 * 1024);
      });

      for (const mode of ["dark", "light"]) {
        test(`its ${mode} code theme is valid VS Code theme JSON that matches the stylesheet`, () => {
          const file = theme.codeTheme?.[mode];
          assert.match(file ?? "", /^\.\/themes\/[\w-]+\.json$/, "a plugin-relative .json file");
          assert.ok(existsSync(join(root, file)), `${file} is missing`);
          const json = JSON.parse(read(file.replace(/^\.\//, "")));

          assert.equal(typeof json.name, "string");
          assert.ok(json.colors && typeof json.colors === "object", "colors is an object");
          for (const [key, value] of Object.entries(json.colors)) assert.match(value, HEX, `colors.${key}`);
          assert.ok(Array.isArray(json.tokenColors) && json.tokenColors.length > 0, "tokenColors is a list");
          for (const rule of json.tokenColors) {
            assert.ok(rule.scope, "each rule has a scope");
            assert.ok(rule.settings && typeof rule.settings === "object", "each rule has settings");
            if (rule.settings.foreground) assert.match(rule.settings.foreground, HEX);
          }

          const vars = modeVars(theme.css.replace(/^\.\//, ""), mode);
          assert.equal(json.type, vars["color-scheme"], "code theme type matches the palette");
          assert.equal(json.colors["terminal.background"], vars["--canvas"]);
          assert.equal(json.colors["terminal.foreground"], vars["--ink"]);
          ANSI_NAMES.forEach((name, index) => {
            assert.equal(json.colors[`terminal.ansi${name}`], vars[`--ansi-${index}`], `terminal.ansi${name}`);
          });
        });
      }
    });
  }
});
