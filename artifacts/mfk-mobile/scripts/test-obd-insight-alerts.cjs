const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

async function main() {
  const mod = await import(pathToFileURL(path.join(__dirname, "../lib/obd-insight-alerts.mjs")).href);
  const fuel = mod.insightAlertsFromTelemetry("u1", "v1", { fuelLevelPct: 10, coolantTemp: 90, batteryV: 13 });
  assert.equal(fuel.length, 1);
  assert.equal(fuel[0].type, "fuel_low");
  assert.match(fuel[0].title_ar, /البنزين|الخزان/);

  const hot = mod.insightAlertsFromTelemetry("u1", "v1", { fuelLevelPct: 40, coolantTemp: 110, batteryV: 11.8 });
  assert.deepEqual(hot.map((row) => row.type).sort(), ["battery_low", "coolant_high"]);

  const dtcs = mod.insightAlertsFromDtcs("u1", "v1", [{ code: "P0300" }, { code: "bad" }]);
  assert.equal(dtcs.length, 1);
  assert.equal(dtcs[0].type, "dtc_new");
  assert.doesNotMatch(`${dtcs[0].title_ar} ${dtcs[0].body_ar}`, /P0300|لوحة/);

  console.log("obd-insight-alerts ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
