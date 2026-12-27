const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

async function main() {
  const mod = await import(pathToFileURL(path.join(__dirname, "../lib/invoice-ocr.mjs")).href);

  const empty = mod.parseInvoiceText("");
  assert.equal(empty.available, false);
  assert.deepEqual(empty.services, []);

  const unmatched = mod.parseInvoiceText("فاتورة رقم 9912 شكراً لزيارتكم");
  assert.equal(unmatched.available, false);
  assert.deepEqual(unmatched.services, []);

  const sample = mod.parseInvoiceText(`
    ورشة النخبة
    تاريخ: 2026-03-12
    تغيير زيت المحرك + فلتر هواء
    فحص فرامل
    العداد 45200 كم
    الإجمالي 480 ر.س
  `);
  assert.equal(sample.available, true);
  assert.deepEqual(sample.services, ["oil_change", "air_filter", "brake_inspection"]);
  assert.equal(sample.fields.date, "2026-03-12");
  assert.equal(sample.fields.totalSar, 480);
  assert.equal(sample.fields.odometerKm, 45200);

  const english = mod.parseInvoiceText("Engine oil + air filter\nTotal 190 SAR\n12/04/2026");
  assert.ok(english.services.includes("oil_change"));
  assert.ok(english.services.includes("air_filter"));
  assert.equal(english.fields.totalSar, 190);
  assert.equal(english.fields.date, "2026-04-12");

  const notes = mod.invoiceNotesFromParse(sample, { oil_change: "تغيير الزيت", air_filter: "تغيير فلتر الهواء", brake_inspection: "فحص الفرامل" });
  assert.match(notes, /تغيير الزيت/);
  assert.match(notes, /فلتر الهواء/);

  const immediate = mod.invoiceImmediateReadMessage(sample, {
    oil_change: "تغيير الزيت",
    air_filter: "تغيير فلتر الهواء",
    brake_inspection: "فحص الفرامل",
  });
  assert.match(immediate, /قريناه الحين/);
  assert.match(immediate, /تغيير الزيت/);
  assert.match(immediate, /ر\.س/);

  const engine = await import(pathToFileURL(path.join(__dirname, "../lib/maintenance-engine.mjs")).href);
  const next = engine.computeNextDue({
    lastDoneKm: 45200,
    lastDoneAt: "2026-03-12",
    intervalKm: 10000,
    intervalDays: 180,
  });
  assert.equal(next.nextDueKm, 55200);
  const due = engine.describeNextDueAfterService({
    serviceType: "oil_change",
    lastDoneKm: 45200,
    lastDoneAt: "2026-03-12",
  });
  assert.match(due, /كم/);
  const summary = engine.nextDueSummaryAfterLogs({
    serviceTypes: ["oil_change", "air_filter"],
    lastDoneKm: 45200,
    lastDoneAt: "2026-03-12",
    labels: { oil_change: "تغيير الزيت", air_filter: "تغيير فلتر الهواء" },
  });
  assert.match(summary, /سجّلنا الصيانة الحين/);
  assert.match(summary, /تغيير الزيت/);

  console.log("test-invoice-ocr ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
