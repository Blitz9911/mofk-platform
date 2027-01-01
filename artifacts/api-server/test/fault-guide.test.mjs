import assert from "node:assert/strict";
import test from "node:test";
import {
  explainFaultCode,
  extractDtcCodes,
  localFaultAnswer,
} from "../src/services/fault-guide.mjs";

test("extracts adapter codes from a user question", () => {
  assert.deepEqual(extractDtcCodes("وش معنى P0420 و p0300؟"), ["P0420", "P0300"]);
});

test("explains a catalyst code with a practical next step", () => {
  const guide = explainFaultCode("P0420");
  assert.match(guide.title, /المحول الحفاز/);
  assert.match(guide.actions.join(" "), /حساسات الأكسجين/);
  assert.equal(guide.official, "Catalyst System Efficiency Below Threshold (Bank 1)");
});

test("answers a stored fault without asking to scan again", () => {
  const reply = localFaultAnswer("وش الأعطال في سيارتي؟", {
    vehicles: [{
      make: "هوندا",
      model: "سيفيك",
      year: 2021,
      faults: [{ code: "P0300", descriptionAr: "احتراق غير منتظم" }],
    }],
  });

  assert.ok(reply);
  assert.match(reply.answer, /P0300/);
  assert.match(reply.answer, /الحل:/);
  assert.doesNotMatch(reply.answer, /سأفحص|رح أفحص|خلني أشوف/);
});

test("answers a heat symptom with the mechanical cause and the stop rule", () => {
  const reply = localFaultAnswer("ليش حرارة سيارتي عالية؟", {
    vehicles: [{ make: "هوندا", model: "سيفيك", year: 2021, faults: [] }],
  });

  assert.ok(reply);
  assert.match(reply.answer, /ماء الرديتر/);
  assert.equal(reply.canContinueDriving, false);
});

test("leaves oil-change questions to the model", () => {
  assert.equal(
    localFaultAnswer("متى أغيّر الزيت؟", { vehicles: [{ make: "هوندا", model: "سيفيك", faults: [] }] }),
    null,
  );
});

test("includes the official meaning of a catalog code", () => {
  const guide = explainFaultCode("P0133");
  assert.equal(guide.official, "Oxygen Sensor Circuit Slow Response (Bank1, Sensor1)");
  assert.match(guide.summary, /Oxygen Sensor Circuit Slow Response/);
});

test("answers a misfire phrased as تقطع", () => {
  const reply = localFaultAnswer("السيارة تقطع وش الحل؟", {
    vehicles: [{ make: "هوندا", model: "سيفيك", year: 2021, faults: [] }],
  });
  assert.ok(reply);
  assert.match(reply.answer, /بواجي/);
});
