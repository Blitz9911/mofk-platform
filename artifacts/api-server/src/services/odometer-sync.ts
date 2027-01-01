import { and, desc, eq } from "drizzle-orm";
import {
  db,
  fuelLogsTable,
  maintenanceLogsTable,
  maintenanceTable,
  odometerReadingsTable,
  vehiclesTable,
} from "@workspace/db";
import { computeScheduleStatus, MAINTENANCE_RULES } from "./maintenance-recommendations.mjs";
import { checkOdometerConsistency } from "./odometer-consistency.mjs";
import { enqueueNotification } from "./notification-orchestrator";
import { actionUrlForType } from "./notification-policy.mjs";
import { oilNotificationFromSchedule, oilScheduleFromOdometer } from "./oil-schedule.mjs";
import { persistEvaluation } from "./recommendation-store";
import { logger } from "../lib/logger";

async function latestReadingAt(vehicleId: string, userId: string) {
  const [maintenance] = await db
    .select({ at: maintenanceLogsTable.doneAt })
    .from(maintenanceLogsTable)
    .where(and(eq(maintenanceLogsTable.vehicleId, vehicleId), eq(maintenanceLogsTable.userId, userId)))
    .orderBy(desc(maintenanceLogsTable.doneAt))
    .limit(1);
  const [fuel] = await db
    .select({ at: fuelLogsTable.filledAt })
    .from(fuelLogsTable)
    .where(and(eq(fuelLogsTable.vehicleId, vehicleId), eq(fuelLogsTable.userId, userId)))
    .orderBy(desc(fuelLogsTable.filledAt))
    .limit(1);
  const times = [maintenance?.at, fuel?.at]
    .map((value) => (value ? new Date(value).getTime() : Number.NaN))
    .filter((value) => Number.isFinite(value));
  return times.length ? new Date(Math.max(...times)) : null;
}

export async function refreshMaintenanceScheduleStatuses(vehicleId: string, odometerKm: number) {
  const rows = await db.select().from(maintenanceTable).where(eq(maintenanceTable.vehicleId, vehicleId));
  for (const item of rows) {
    const rule = MAINTENANCE_RULES[item.serviceType as keyof typeof MAINTENANCE_RULES];
    const status = computeScheduleStatus({
      nextDueAt: item.nextDueAt,
      nextDueKm: item.nextDueKm,
      odometerKm,
      soonKm: rule?.soonKm,
      soonDays: rule?.soonDays,
    });
    if (item.status === "done" || item.status === "completed") continue;
    if (status.status !== item.status) {
      await db.update(maintenanceTable).set({ status: status.status }).where(eq(maintenanceTable.id, item.id));
    }
  }
  return rows;
}

export async function notifyOilSchedule(input: {
  userId: string;
  vehicleId: string;
  odometerKm: number;
}) {
  const [oilLog] = await db
    .select({ doneAtKm: maintenanceLogsTable.doneAtKm, doneAt: maintenanceLogsTable.doneAt })
    .from(maintenanceLogsTable)
    .where(
      and(
        eq(maintenanceLogsTable.vehicleId, input.vehicleId),
        eq(maintenanceLogsTable.userId, input.userId),
        eq(maintenanceLogsTable.serviceType, "oil_change"),
      ),
    )
    .orderBy(desc(maintenanceLogsTable.doneAt))
    .limit(1);
  const [oilItem] = await db
    .select()
    .from(maintenanceTable)
    .where(and(eq(maintenanceTable.vehicleId, input.vehicleId), eq(maintenanceTable.serviceType, "oil_change")))
    .limit(1);

  const schedule = oilScheduleFromOdometer({
    lastDoneKm: oilLog?.doneAtKm ?? oilItem?.lastDoneKm,
    lastDoneAt: oilLog?.doneAt ?? oilItem?.lastDoneAt,
    odometerKm: input.odometerKm,
  });
  const alert = oilNotificationFromSchedule({
    ...schedule,
    nextDueKm: oilItem?.nextDueKm ?? schedule.nextDueKm,
    remainingKm:
      (oilItem?.nextDueKm ?? schedule.nextDueKm) != null
        ? Number(oilItem?.nextDueKm ?? schedule.nextDueKm) - Number(input.odometerKm)
        : schedule.remainingKm,
  });
  if (!alert) return { created: false };
  return enqueueNotification({
    userId: input.userId,
    vehicleId: input.vehicleId,
    type: alert.type,
    severity: alert.severity,
    titleAr: alert.titleAr,
    bodyAr: alert.bodyAr,
    actionUrl: actionUrlForType(alert.type),
    sourceKey: alert.sourceKey,
  });
}

export async function applyVehicleOdometerReading(input: {
  vehicleId: string;
  userId: string;
  km: unknown;
  source: "obd" | "fuel" | "maintenance" | "manual" | "vehicle";
  recordedAt?: Date | string | null;
  alwaysRefresh?: boolean;
  recordHistory?: boolean;
}) {
  const [vehicle] = await db
    .select()
    .from(vehiclesTable)
    .where(and(eq(vehiclesTable.id, input.vehicleId), eq(vehiclesTable.userId, input.userId)));
  if (!vehicle) return { ok: false as const, status: 404 as const, error: "Vehicle not found" };

  const previousAt = await latestReadingAt(input.vehicleId, input.userId);
  const checked = checkOdometerConsistency({
    previousKm: vehicle.odometerKm,
    nextKm: input.km,
    previousAt,
    nextAt: input.recordedAt ?? new Date(),
  });
  if (!checked.ok) {
    return { ok: false as const, status: 400 as const, error: checked.error };
  }

  const nextKm = checked.km;
  const currentKm = Number(vehicle.odometerKm ?? 0);
  if (!input.alwaysRefresh && nextKm <= currentKm) {
    return { ok: true as const, km: currentKm, source: input.source };
  }

  if (nextKm > currentKm) {
    await db.update(vehiclesTable).set({ odometerKm: nextKm }).where(eq(vehiclesTable.id, vehicle.id));
  }

  if (input.recordHistory !== false) {
    try {
      await db.insert(odometerReadingsTable).values({
        vehicleId: vehicle.id,
        userId: input.userId,
        km: nextKm,
        source: input.source,
        estimated: false,
        recordedAt: input.recordedAt ? new Date(input.recordedAt) : new Date(),
      });
    } catch (error) {
      logger.warn({ err: error, vehicleId: vehicle.id }, "odometer reading history skipped");
    }
  }

  const confirmedKm = Math.max(Number(vehicle.odometerKm ?? 0), nextKm);
  await refreshMaintenanceScheduleStatuses(vehicle.id, confirmedKm);
  await persistEvaluation(vehicle.id, input.userId).catch(() => null);
  await notifyOilSchedule({
    userId: input.userId,
    vehicleId: vehicle.id,
    odometerKm: confirmedKm,
  }).catch(() => null);

  return { ok: true as const, km: confirmedKm, source: input.source };
}
