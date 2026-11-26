import { and, desc, eq } from "drizzle-orm";
import {
  db,
  maintenanceLogsTable,
  maintenanceTable,
  notificationRulesTable,
  vehiclesTable,
} from "@workspace/db";
import {
  defaultEnabledServices,
  planCatalogServiceSchedules,
} from "./notification-service-coverage.mjs";
import { mergeNotificationRules } from "./notification-rules.mjs";

function asDate(value: unknown) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const next = new Date(String(value));
  return Number.isNaN(next.getTime()) ? null : next;
}

export async function enableAllServiceNotificationRules(userId: string) {
  const enabledServices = defaultEnabledServices();
  const current = await db
    .select()
    .from(notificationRulesTable)
    .where(eq(notificationRulesTable.userId, userId))
    .limit(1);
  const merged = mergeNotificationRules({
    ...(current[0]?.config ?? {}),
    enabledServices,
  });
  if (current[0]) {
    await db
      .update(notificationRulesTable)
      .set({ config: merged, updatedAt: new Date() })
      .where(eq(notificationRulesTable.userId, userId));
  } else {
    try {
      await db.insert(notificationRulesTable).values({
        userId,
        config: merged,
        updatedAt: new Date(),
      });
    } catch {
      /* rules table is additive; schedule coverage still applies */
    }
  }
  return merged;
}

export async function ensureCatalogServiceSchedulesForVehicle(input: {
  vehicleId: string;
  odometerKm: number | null | undefined;
}) {
  const [schedule, logs] = await Promise.all([
    db.select().from(maintenanceTable).where(eq(maintenanceTable.vehicleId, input.vehicleId)),
    db
      .select({
        serviceType: maintenanceLogsTable.serviceType,
        doneAt: maintenanceLogsTable.doneAt,
        doneAtKm: maintenanceLogsTable.doneAtKm,
        createdAt: maintenanceLogsTable.createdAt,
      })
      .from(maintenanceLogsTable)
      .where(eq(maintenanceLogsTable.vehicleId, input.vehicleId))
      .orderBy(desc(maintenanceLogsTable.doneAt)),
  ]);

  const plans = planCatalogServiceSchedules({
    existing: schedule,
    logs,
    odometerKm: input.odometerKm ?? 0,
  });

  let inserted = 0;
  let filled = 0;
  for (const plan of plans) {
    if (plan.action === "insert") {
      await db.insert(maintenanceTable).values({
        vehicleId: input.vehicleId,
        serviceType: plan.serviceType,
        serviceTypeAr: plan.serviceTypeAr,
        intervalKm: plan.intervalKm,
        intervalDays: plan.intervalDays,
        lastDoneKm: plan.lastDoneKm,
        lastDoneAt: asDate(plan.lastDoneAt),
        nextDueKm: plan.nextDueKm,
        nextDueAt: asDate(plan.nextDueAt),
        status: plan.status,
        estimatedCost: plan.estimatedCost,
      });
      inserted += 1;
      continue;
    }
    if (plan.action === "fill" && plan.id) {
      await db
        .update(maintenanceTable)
        .set({
          intervalKm: plan.intervalKm,
          intervalDays: plan.intervalDays,
          lastDoneKm: plan.lastDoneKm,
          lastDoneAt: asDate(plan.lastDoneAt),
          nextDueKm: plan.nextDueKm,
          nextDueAt: asDate(plan.nextDueAt),
          status: plan.status,
          estimatedCost: plan.estimatedCost,
        })
        .where(and(eq(maintenanceTable.id, plan.id), eq(maintenanceTable.vehicleId, input.vehicleId)));
      filled += 1;
    }
  }

  return { vehicleId: input.vehicleId, inserted, filled, services: plans.length };
}

export async function ensureCatalogServiceSchedulesForUser(userId: string) {
  const vehicles = await db
    .select({
      id: vehiclesTable.id,
      odometerKm: vehiclesTable.odometerKm,
      nickname: vehiclesTable.nickname,
      make: vehiclesTable.make,
      model: vehiclesTable.model,
    })
    .from(vehiclesTable)
    .where(eq(vehiclesTable.userId, userId));

  const results = [];
  for (const vehicle of vehicles) {
    results.push(
      await ensureCatalogServiceSchedulesForVehicle({
        vehicleId: vehicle.id,
        odometerKm: vehicle.odometerKm,
      }),
    );
  }
  return { vehicleCount: vehicles.length, results };
}

export async function getServiceNotificationCoverage(userId: string) {
  const vehicles = await db
    .select({
      id: vehiclesTable.id,
      odometerKm: vehiclesTable.odometerKm,
      nickname: vehiclesTable.nickname,
      make: vehiclesTable.make,
      model: vehiclesTable.model,
    })
    .from(vehiclesTable)
    .where(eq(vehiclesTable.userId, userId));

  const coverage = [];
  for (const vehicle of vehicles) {
    const schedule = await db
      .select()
      .from(maintenanceTable)
      .where(eq(maintenanceTable.vehicleId, vehicle.id));
    const plans = planCatalogServiceSchedules({
      existing: schedule,
      odometerKm: vehicle.odometerKm ?? 0,
    });
    coverage.push({
      vehicleId: vehicle.id,
      vehicleName: vehicle.nickname || [vehicle.make, vehicle.model].filter(Boolean).join(" ") || "مركبة",
      services: plans.map((plan) => ({
        serviceType: plan.serviceType,
        serviceTypeAr: plan.serviceTypeAr,
        scheduled: plan.action === "keep" || plan.action === "fill" ? Boolean(plan.nextDueKm || plan.nextDueAt) : false,
        nextDueKm: plan.nextDueKm,
        nextDueAt: plan.nextDueAt,
        status: plan.status,
      })),
    });
  }

  return {
    catalog: plansWithoutVehicle(),
    vehicles: coverage,
  };
}

function plansWithoutVehicle() {
  return planCatalogServiceSchedules({ existing: [], odometerKm: 0 }).map((plan) => ({
    serviceType: plan.serviceType,
    serviceTypeAr: plan.serviceTypeAr,
    intervalKm: plan.intervalKm,
    intervalDays: plan.intervalDays,
  }));
}
