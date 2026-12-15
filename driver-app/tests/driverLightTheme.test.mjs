import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const appPath = path.resolve("App.jsx");

test("Driver App uses light theme palette, Today's Earnings card, New Requests View All, and 4 bottom tabs", () => {
  const source = fs.readFileSync(appPath, "utf8");
  assert.match(source, /bg:\s*'#F8FAFC'/);
  assert.match(source, /surface:\s*'#FFFFFF'/);
  assert.match(source, /primary:\s*'#0D47A1'/);
  assert.match(source, /ink:\s*'#0F172A'/);
  assert.match(source, /Driver Partner/);
  assert.match(source, /Today&apos;s Earnings/);
  assert.match(source, /New Requests/);
  assert.match(source, /View All/);
  assert.match(source, /id:\s*'Home'[\s\S]*id:\s*'Trips'[\s\S]*id:\s*'Earnings'[\s\S]*id:\s*'Profile'/);
});
