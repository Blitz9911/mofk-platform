const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

async function main() {
  const mod = await import(pathToFileURL(path.join(__dirname, "../lib/fuel-fill-detect.mjs")).href);

  assert.equal(mod.detectFuelFillFromLive({ previousPct: 20, currentPct: 22 }), null);
  assert.equal(mod.detectFuelFillFromLive({ previousPct: 18, currentPct: 90, speedKmh: 40 }), null);

  const fill = mod.detectFuelFillFromLive({ previousPct: 12, currentPct: 98, speedKmh: 0, tankLiters: 50 });
  assert.equal(fill.deltaPct, 86);
  assert.equal(fill.liters, 43);
  assert.equal(fill.isFull, true);
  assert.equal(fill.usedDefaultTank, false);

  const fallback = mod.detectFuelFillFromLive({ previousPct: 30, currentPct: 70 });
  assert.equal(fallback.tankLiters, 55);
  assert.equal(fallback.usedDefaultTank, true);

  assert.equal(mod.tankLitersFromLastFullFill({ liters: 42, isFull: true }), 42);
  assert.equal(mod.tankLitersFromLastFullFill({ liters: 8, isFull: true }), null);

  const body = mod.buildAutoFuelLogBody({
    vehicleId: "v1",
    odometerKm: 50120,
    fill,
    lastLog: { pricePerLiterSar: 9.99, fuelGrade: "91" },
  });
  assert.equal(body.source, "obd_live");
  assert.equal(body.liters, 43);
  assert.equal(body.pricePerLiterSar, 2.18);
  assert.match(body.notes, /تلقائية/);
  assert.equal(mod.officialPricePerLiter("95"), 2.33);
  assert.equal(mod.buildAutoFuelLogBody({ vehicleId: "v1", odometerKm: 1000, fill, fuelType: "diesel" }), null);
  assert.equal(mod.buildAutoFuelLogBody({ vehicleId: "v1", odometerKm: 1000, fill, lastLog: { fuelGrade: "95" } }).fuelGrade, "95");

  assert.equal(mod.buildAutoFuelLogBody({ vehicleId: "v1", odometerKm: 0, fill }), null);
  assert.equal(
    mod.recentlyAutoLogged({ notes: "تعبئة تلقائية من قراءة القطعة", filledAt: new Date().toISOString() }),
    true,
  );

  console.log("test-fuel-fill-detect ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
