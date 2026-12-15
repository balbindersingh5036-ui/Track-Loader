import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const fareManagementPath = path.resolve("src/pages/fares/FareManagement.jsx");

test("FareManagement makes Base Fare optional without required attribute or asterisk", () => {
  const source = fs.readFileSync(fareManagementPath, "utf8");
  assert.match(source, /1\. Base Fare \(₹\)\s*<\/label>/);
  assert.doesNotMatch(source, /1\. Base Fare \(₹\) \*/);
  assert.match(source, /Optional — leave blank if no base fare applies\./);
  assert.match(source, /const rawBaseFare = String\(editForm\.baseFare \?\? ''\)\.trim\(\);\s*const baseFare = rawBaseFare === '' \? 0 : Number\(rawBaseFare\);/);
});
