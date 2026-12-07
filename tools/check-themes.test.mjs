// check-themes must score contrast only on opaque colours, and fail a theme
// whose contrast-bearing roles cannot be scored, instead of skipping them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "tools", "check-themes.mjs");
const BASE = JSON.parse(readFileSync(join(ROOT, "themes", "warm-scrapbook.theme.json"), "utf8"));

function run(mutate) {
  const theme = structuredClone(BASE);
  mutate(theme.semantic.color);
  const dir = mkdtempSync(join(tmpdir(), "check-themes-"));
  try {
    writeFileSync(join(dir, "probe.theme.json"), JSON.stringify(theme, null, 2));
    try {
      return { code: 0, out: execFileSync("node", [CLI, "--themes", dir], { encoding: "utf8", stdio: "pipe" }) };
    } catch (e) {
      return { code: e.status, out: `${e.stdout}${e.stderr}` };
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("--themes without a directory exits with an error instead of checking the default", () => {
  let code = 0, out = "";
  try { execFileSync("node", [CLI, "--themes"], { encoding: "utf8", stdio: "pipe" }); }
  catch (e) { code = e.status; out = `${e.stdout}${e.stderr}`; }
  assert.notEqual(code, 0);
  assert.match(out, /--themes requires a directory/);
});

test("a shipped theme passes unchanged", () => {
  const r = run(() => {});
  assert.equal(r.code, 0, r.out);
});

test("fg-dim below 4.5:1 on surface fails", () => {
  const r = run((c) => { c.surface.$value = "#C9BBA9"; });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /fg-dim\/surface contrast/);
});

test("an accent equal to bg in a different letter case fails", () => {
  const r = run((c) => { c.accent.$value = c.bg.$value.toLowerCase(); });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /accent equals bg/);
});

for (const [label, mutate, role] of [
  ["an 8-digit hex with alpha in fg-dim", (c) => { c["fg-dim"].$value = "#776C6100"; }, "fg-dim"],
  ["a 4-digit short hex with alpha in fg-dim", (c) => { c["fg-dim"].$value = "#7760"; }, "fg-dim"],
  ["fg-dim aliased to a non-colour token", (c) => { c["fg-dim"].$value = "{semantic.font.body}"; }, "fg-dim"],
  ["a transparent surface", (c) => { c.surface.$value = "transparent"; }, "surface"],
  ["an 8-digit hex with alpha in bg", (c) => { c.bg.$value = "#F5F0E880"; }, "bg"],
  ["a value padded with a non-breaking space", (c) => { c["fg-dim"].$value = "\u00A0#776C61"; }, "fg-dim"],
  ["an accent equal to bg written with an opaque alpha byte", (c) => { c.accent.$value = c.bg.$value + "FF"; }, "accent"],
]) {
  test(`${label} fails instead of being scored as opaque or skipped`, () => {
    const r = run(mutate);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, new RegExp(`${role} must resolve to an opaque #RGB or #RRGGBB colour`));
  });
}
