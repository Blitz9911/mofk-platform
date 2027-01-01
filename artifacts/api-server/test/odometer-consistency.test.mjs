import assert from "node:assert/strict";
import test from "node:test";
import {
  checkOdometerConsistency,
  findOdometerConflicts,
} from "../src/services/odometer-consistency.mjs";

test("flags a jump from 10000 to 50000 as a wrong reading", () => {
  const result = checkOdometerConsistency({ previousKm: 10000, nextKm: 50000 });
  assert.equal(result.ok, false);
  assert.match(result.error, /غلط/);
  assert.match(result.error, /10,000/);
  assert.match(result.error, /50,000/);
});

test("accepts a normal increase from the current Civic reading", () => {
  const result = checkOdometerConsistency({
    previousKm: 44989,
    nextKm: 45200,
    previousAt: "2026-12-29",
    nextAt: "2027-01-01",
  });
  assert.equal(result.ok, true);
});

test("flags a later fuel reading that conflicts with the first odometer", () => {
  const conflicts = findOdometerConflicts([
    { km: 10000, at: "2026-01-01", source: "vehicle" },
    { km: 50000, at: "2026-01-02", source: "fuel" },
  ]);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].nextKm, 50000);
});
