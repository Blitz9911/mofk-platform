import assert from "node:assert/strict";
import test from "node:test";
import {
  oilNotificationFromSchedule,
  oilScheduleFromOdometer,
  pickBestConfirmedOdometerKm,
} from "../src/services/oil-schedule.mjs";

test("prefers the adapter odometer over fuel and maintenance readings", () => {
  const picked = pickBestConfirmedOdometerKm({
    adapterKm: 45120,
    fuelKm: 45010,
    maintenanceKm: 44989,
    vehicleKm: 44989,
  });
  assert.equal(picked.km, 45120);
  assert.equal(picked.source, "obd");
});

test("falls back to the latest manual reading when the adapter has no odometer", () => {
  const picked = pickBestConfirmedOdometerKm({
    adapterKm: null,
    fuelKm: 45010,
    maintenanceKm: 44989,
    vehicleKm: 44989,
  });
  assert.equal(picked.km, 45010);
  assert.equal(picked.source, "fuel");
});

test("schedules oil from the logged change and current odometer", () => {
  const schedule = oilScheduleFromOdometer({
    lastDoneKm: 44989,
    lastDoneAt: "2026-12-29T00:00:00.000Z",
    odometerKm: 44989,
    now: new Date("2027-01-01T00:00:00.000Z"),
  });
  assert.equal(schedule.nextDueKm, 54989);
  assert.equal(schedule.remainingKm, 10000);
  assert.equal(schedule.status, "scheduled");
});

test("does not alert while 10000 km remain on the Civic oil change", () => {
  const schedule = oilScheduleFromOdometer({
    lastDoneKm: 44989,
    lastDoneAt: "2026-12-29T00:00:00.000Z",
    odometerKm: 44989,
    now: new Date("2027-01-01T00:00:00.000Z"),
  });
  assert.equal(oilNotificationFromSchedule(schedule), null);
});

test("builds an oil reminder when 500 km remain", () => {
  const schedule = oilScheduleFromOdometer({
    lastDoneKm: 44989,
    lastDoneAt: "2026-12-29T00:00:00.000Z",
    odometerKm: 54489,
    now: new Date("2027-01-01T00:00:00.000Z"),
  });
  const alert = oilNotificationFromSchedule(schedule);
  assert.ok(alert);
  assert.equal(alert.type, "maintenance_upcoming");
  assert.match(alert.titleAr, /تغيير الزيت/);
  assert.match(alert.bodyAr, /54489|54,489/);
  assert.match(alert.bodyAr, /54989|54,989/);
});

test("builds an overdue oil alert after the due kilometer", () => {
  const schedule = oilScheduleFromOdometer({
    lastDoneKm: 44989,
    lastDoneAt: "2026-12-29T00:00:00.000Z",
    odometerKm: 55010,
    now: new Date("2027-01-01T00:00:00.000Z"),
  });
  const alert = oilNotificationFromSchedule(schedule);
  assert.ok(alert);
  assert.equal(alert.type, "maintenance_overdue");
  assert.match(alert.titleAr, /تأخر تغيير زيت/);
});
