import assert from "node:assert/strict";
import test from "node:test";
import {
  formatAssistantVehicleContext,
  localMaintenanceAnswer,
  localOdometerAnswer,
  predictAssistantMaintenance,
} from "../src/services/assistant-vehicle-context.mjs";

const civic = {
  make: "هوندا",
  model: "سيفيك",
  year: 2021,
  odometerKm: 44989,
};

const logs = [
  { serviceType: "oil_change", doneAtKm: 44989, doneAt: "2026-12-01T00:00:00.000Z" },
  { serviceType: "tire_rotation", doneAtKm: 44900, doneAt: "2026-11-01T00:00:00.000Z" },
];

test("predicts overdue catalog maintenance from the vehicle odometer and logs", () => {
  const items = predictAssistantMaintenance(civic, logs, new Date("2026-12-31T00:00:00.000Z"));
  const brakes = items.find((item) => item.serviceType === "brake_inspection");
  const oil = items.find((item) => item.serviceType === "oil_change");

  assert.equal(brakes?.scheduleStatus, "overdue");
  assert.equal(brakes?.nextDueKm, 40000);
  assert.equal(brakes?.assumedBaseline, true);
  assert.equal(oil?.scheduleStatus, "scheduled");
  assert.equal(oil?.nextDueKm, 54989);
  assert.equal(oil?.assumedBaseline, false);
});

test("formats recorded faults and upcoming maintenance for the assistant", () => {
  const maintenance = predictAssistantMaintenance(civic, logs, new Date("2026-12-31T00:00:00.000Z"));
  const text = formatAssistantVehicleContext({
    vehicles: [{
      ...civic,
      faults: [],
      maintenance,
    }],
  });

  assert.match(text, /هوندا سيفيك 2021/);
  assert.match(text, /44989/);
  assert.match(text, /لا توجد أكواد أعطال نشطة مسجلة/);
  assert.match(text, /لا توجد قراءة محفوظة من القطعة/);
  assert.match(text, /فحص الفرامل: متأخرة/);
  assert.match(text, /تغيير الزيت: مجدولة/);
  assert.match(text, /بنود مجدولة بعيدة/);
});

test("answers the oil due date from the logged service", () => {
  const maintenance = predictAssistantMaintenance(civic, logs, new Date("2026-12-31T00:00:00.000Z"));
  const reply = localMaintenanceAnswer("متى أغيّر الزيت؟", {
    vehicles: [{ ...civic, faults: [], maintenance }],
  });
  assert.ok(reply);
  assert.match(reply.answer, /54989/);
  assert.match(reply.answer, /44989/);
});

test("calls a jump from 10000 to 50000 a wrong odometer reading", () => {
  const reply = localOdometerAnswer(
    "ممشى السيارة بالبداية 10000 وبعدين الصيانة أو البنزين 50000",
    { vehicles: [{ ...civic, faults: [], maintenance: [], fuel: [], maintenanceLogs: [] }] },
  );
  assert.ok(reply);
  assert.match(reply.answer, /غلط/);
  assert.match(reply.answer, /10,000/);
  assert.match(reply.answer, /50,000/);
});

test("includes the latest adapter reading in the assistant context", () => {
  const text = formatAssistantVehicleContext({
    vehicles: [{
      ...civic,
      faults: [],
      maintenance: [],
      telemetry: { rpm: 780, coolantTemp: 91, batteryV: 14.1, engineLoad: 22 },
    }],
  });
  assert.match(text, /الجهد 14.1 فولت/);
  assert.match(text, /حرارة التبريد 91/);
});

test("says when the account has no vehicles", () => {
  assert.equal(
    formatAssistantVehicleContext({ vehicles: [] }),
    "لا توجد مركبات مسجلة في حساب هذا المستخدم.",
  );
});
