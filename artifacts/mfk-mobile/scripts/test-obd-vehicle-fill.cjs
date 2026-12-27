const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

async function main() {
  const mod = await import(pathToFileURL(path.join(__dirname, "../lib/obd-vehicle-fill.mjs")).href);
  const empty = { id: "v1", make: "", model: "", year: 0, vin: null, odometerKm: 0 };
  const filled = { id: "v1", make: "تويوتا", model: "كامري", year: 2020, vin: "JTDBR32E400123456", odometerKm: 40000 };
  const reading = { vin: "1HGBH41JXMN109186", make: "Honda", model: "Civic", year: 2021, odometerKm: 44989 };

  const createPatch = mod.buildObdVehicleFillPatch(empty, reading);
  assert.equal(createPatch.make, "هوندا");
  assert.equal(createPatch.model, "سيفيك");
  assert.equal(createPatch.year, 2021);
  assert.equal(createPatch.vin, "1HGBH41JXMN109186");
  assert.equal(createPatch.odometerKm, 44989);

  const keepPatch = mod.buildObdVehicleFillPatch(filled, reading);
  assert.equal(keepPatch.make, undefined);
  assert.equal(keepPatch.model, undefined);
  assert.equal(keepPatch.year, undefined);
  assert.equal(keepPatch.vin, undefined);
  assert.equal(keepPatch.odometerKm, 44989);

  const lowerOdo = mod.buildObdVehicleFillPatch(filled, { ...reading, odometerKm: 100 });
  assert.equal(lowerOdo, null);

  const brands = {
    honda: { label: "هوندا", models: ["أكورد", "سيفيك"] },
    lexus: { label: "لكزس", models: ["ES 350", "RX 350"] },
  };
  const hondaDraft = mod.buildAddVehicleDraft(reading, brands);
  assert.equal(hondaDraft.makeKey, "honda");
  assert.equal(hondaDraft.model, "سيفيك");
  assert.equal(hondaDraft.year, 2021);
  assert.equal(hondaDraft.odometerKm, "44989");

  const lexusDraft = mod.buildAddVehicleDraft(
    { vin: "JTHBZ1B26P0123456", make: "Lexus", model: "ES", year: 2023, odometerKm: 12000 },
    brands,
  );
  assert.equal(lexusDraft.makeKey, "lexus");
  assert.equal(lexusDraft.model, "ES 350");
  assert.equal(lexusDraft.year, 2023);
  assert.equal(lexusDraft.odometerKm, "12000");

  const fromInfo = mod.readingFromVehicleInfo({
    vin: "JTHBZ1B26P0123456",
    fields: [
      { key: "make", value: "Lexus" },
      { key: "model", value: "ES" },
      { key: "modelYear", value: "2023" },
      { key: "odometerKm", value: "12000" },
    ],
  });
  assert.equal(fromInfo.make, "Lexus");
  assert.equal(fromInfo.year, 2023);
  assert.equal(fromInfo.odometerKm, 12000);

  const created = mod.buildObdVehicleCreateBody({
    vin: "JTHBZ1B26P0123456",
    make: "Lexus",
    model: "ES",
    year: 2023,
    odometerKm: 12000,
  });
  assert.equal(created.make, "لكزس");
  assert.equal(created.model, "ES 350");
  assert.equal(created.year, 2023);
  assert.equal(created.odometerKm, 12000);
  assert.equal(created.vin, "JTHBZ1B26P0123456");
  assert.equal(mod.buildObdVehicleCreateBody({}), null);

  console.log("obd-vehicle-fill ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
