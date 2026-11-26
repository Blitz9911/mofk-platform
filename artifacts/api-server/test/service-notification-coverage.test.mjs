import assert from "node:assert/strict";
import test from "node:test";

import { MAINTENANCE_RULES } from "../src/services/maintenance-recommendations.mjs";
import {
  CATALOG_NOTIFICATION_SERVICES,
  allNotificationCategoryPatch,
  defaultEnabledServices,
  planCatalogServiceSchedules,
} from "../src/services/notification-service-coverage.mjs";

test("catalog coverage includes every maintenance rule except ad-hoc other", () => {
  assert.deepEqual(CATALOG_NOTIFICATION_SERVICES, Object.keys(MAINTENANCE_RULES));
  assert.equal(CATALOG_NOTIFICATION_SERVICES.includes("other"), false);
  assert.equal(CATALOG_NOTIFICATION_SERVICES.length, 11);
  const flags = defaultEnabledServices();
  for (const serviceType of CATALOG_NOTIFICATION_SERVICES) {
    assert.equal(flags[serviceType], true);
  }
});

test("empty vehicle gets a next-due row for every catalog service", () => {
  const now = new Date("2026-11-26T00:00:00.000Z");
  const plans = planCatalogServiceSchedules({ existing: [], logs: [], odometerKm: 20000, now });
  assert.equal(plans.length, 11);
  assert.equal(plans.every((plan) => plan.action === "insert"), true);
  const oil = plans.find((plan) => plan.serviceType === "oil_change");
  assert.equal(oil.nextDueKm, 30000);
  assert.equal(oil.nextDueAt.startsWith("2027-05-25"), true);
});

test("existing next-due is kept and missing services are inserted", () => {
  const plans = planCatalogServiceSchedules({
    existing: [
      {
        id: "sched-oil",
        serviceType: "oil_change",
        nextDueKm: 45000,
        nextDueAt: "2027-01-01T00:00:00.000Z",
        status: "scheduled",
      },
    ],
    logs: [],
    odometerKm: 40000,
  });
  const oil = plans.find((plan) => plan.serviceType === "oil_change");
  const tires = plans.find((plan) => plan.serviceType === "tire_rotation");
  assert.equal(oil.action, "keep");
  assert.equal(oil.nextDueKm, 45000);
  assert.equal(tires.action, "insert");
});

test("last maintenance log fills a schedule that has no next due", () => {
  const plans = planCatalogServiceSchedules({
    existing: [{ id: "sched-oil", serviceType: "oil_change", nextDueKm: null, nextDueAt: null }],
    logs: [{ serviceType: "oil_change", doneAtKm: 10000, doneAt: "2026-01-01T00:00:00.000Z" }],
    odometerKm: 12000,
    now: new Date("2026-11-26T00:00:00.000Z"),
  });
  const oil = plans.find((plan) => plan.serviceType === "oil_change");
  assert.equal(oil.action, "fill");
  assert.equal(oil.nextDueKm, 20000);
});

test("planning against a full catalog keeps every next-due and does not insert duplicates", () => {
  const now = new Date("2026-11-26T00:00:00.000Z");
  const created = planCatalogServiceSchedules({ existing: [], logs: [], odometerKm: 20000, now });
  const existing = created.map((plan, index) => ({
    id: `row-${index}`,
    serviceType: plan.serviceType,
    nextDueKm: plan.nextDueKm,
    nextDueAt: plan.nextDueAt,
    status: plan.status,
  }));
  const again = planCatalogServiceSchedules({ existing, logs: [], odometerKm: 20000, now });
  assert.equal(again.length, 11);
  assert.equal(again.every((plan) => plan.action === "keep"), true);
  assert.equal(new Set(again.map((plan) => plan.serviceType)).size, 11);
  assert.equal(again[0].nextDueKm, existing[0].nextDueKm);
});

test("category helper still lists every inbox category without being used on enable", () => {
  const patch = allNotificationCategoryPatch();
  assert.equal(Object.values(patch).every(Boolean), true);
});
