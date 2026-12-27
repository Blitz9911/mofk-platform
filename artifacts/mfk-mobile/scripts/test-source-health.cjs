const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

async function main() {
  const mod = await import(pathToFileURL(path.join(__dirname, "../lib/source-health-analysis.mjs")).href);

  assert.equal(mod.pickBestOdometerKm({ liveKm: 50100, lastReadingKm: 49000, invoiceKm: 45200, vehicleKm: 48000 }), 50100);
  assert.equal(mod.pickBestOdometerKm({ lastReadingKm: 49000, invoiceKm: 45200 }), 49000);
  assert.equal(mod.pickBestOdometerKm({}), null);

  const analysis = mod.analyzeFromLatestSources({
    logs: [{ serviceType: "oil_change", doneAtKm: 40000, doneAt: "2026-01-01" }],
    live: { odometerKm: 49200, fuelLevelPct: 10, coolantTemp: 90, batteryV: 12.6 },
    lastReadingKm: 48000,
    vehicleKm: 48000,
  });
  assert.equal(analysis.odometerKm, 49200);
  assert.equal(analysis.lastInvoice.serviceType, "oil_change");
  assert.ok(analysis.liveTypes.includes("fuel_low"));
  assert.match(analysis.briefAr, /آخر فاتورة/);
  assert.match(analysis.briefAr, /لايف/);
  assert.equal(analysis.upcoming.length + analysis.overdue.length > 0, true);

  console.log("test-source-health ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
