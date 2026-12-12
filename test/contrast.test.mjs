// scripts/check-contrast.mjs only runs top-level code and exits, so these run
// it as a process: on the tracked themes, and on a scratch copy with a color
// broken on purpose to show the gate fails when it should.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { root } from "./helpers.mjs";

function check(dir, ...args) {
  const run = spawnSync(process.execPath, [join(dir, "scripts", "check-contrast.mjs"), ...args], {
    encoding: "utf8",
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

/** The rows of `--json`; a stale fixed palette adds a line after them. */
const rows = (stdout) => JSON.parse(stdout.slice(0, stdout.lastIndexOf("]") + 1));

/** A scratch copy of scripts/ and themes/, with its fixed palettes rebuilt. */
function scratchCopy(edit) {
  const dir = mkdtempSync(join(tmpdir(), "cortado-contrast-"));
  cpSync(join(root, "scripts"), join(dir, "scripts"), { recursive: true });
  cpSync(join(root, "themes"), join(dir, "themes"), { recursive: true });
  const cortado = join(dir, "themes", "cortado.css");
  writeFileSync(cortado, edit(readFileSync(cortado, "utf8")));
  const build = spawnSync(process.execPath, [join(dir, "scripts", "build-variants.mjs")], { encoding: "utf8" });
  assert.equal(build.status, 0, build.stderr);
  return dir;
}

/** Replace one declaration inside one block of cortado.css. */
function setIn(css, blockStart, name, value) {
  const start = css.indexOf(`\n${blockStart} {`);
  assert.ok(start >= 0, `block ${blockStart}`);
  const at = css.indexOf(`  ${name}:`, start);
  const end = css.indexOf(";", at);
  return `${css.slice(0, at)}  ${name}: ${value}${css.slice(end)}`;
}

describe("contrast floors (scripts/check-contrast.mjs)", () => {
  const scratch = [];
  after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  test("every pair clears its floor in light and dark, and the gate exits 0", () => {
    const run = check(root, "--json");
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const all = rows(run.stdout);
    const names = (mode) => all.filter((row) => row.mode === mode).map((row) => row.name);
    assert.ok(names("light").length >= 20, "light has its checks");
    assert.deepEqual(names("dark"), names("light"), "both modes run the same checks");
    for (const row of all) {
      assert.ok(row.pass && row.ratio >= row.floor, `${row.mode} ${row.name}: ${row.ratio}:1 < ${row.floor}:1`);
    }
  });

  test("body text and the accent are held to WCAG AA (4.5:1)", () => {
    const all = rows(check(root, "--json").stdout);
    for (const name of ["ink on canvas", "muted text on canvas", "accent on canvas", "text on accent"]) {
      for (const mode of ["light", "dark"]) {
        const row = all.find((entry) => entry.mode === mode && entry.name === name);
        assert.ok(row, `${mode} ${name} is checked`);
        assert.ok(row.floor >= 4.5, `${mode} ${name} floor is ${row.floor}`);
      }
    }
  });

  test("fails when a color drops below its floor", () => {
    const dir = scratchCopy((css) => setIn(css, ".dark", "--primary", "#3a3a3a"));
    scratch.push(dir);
    const run = check(dir, "--json");
    assert.equal(run.status, 1);
    const failed = rows(run.stdout).filter((row) => !row.pass);
    assert.ok(failed.some((row) => row.mode === "dark" && row.name === "accent on canvas"));
    assert.ok(failed.every((row) => row.mode === "dark"), "the light palette is untouched");
  });

  test("fails when a fixed palette is stale", () => {
    const dir = scratchCopy((css) => css);
    scratch.push(dir);
    assert.equal(check(dir).status, 0, "a fresh copy passes");
    const dark = join(dir, "themes", "cortado-dark.css");
    writeFileSync(dark, readFileSync(dark, "utf8").replace("--canvas: #", "--canvas: #0"));
    const run = check(dir);
    assert.equal(run.status, 1);
    assert.match(run.stdout, /themes\/cortado-dark\.css is stale/);
  });
});
