import { and, desc, eq, inArray } from "drizzle-orm";
import {
  db,
  dtcCodesTable,
  fuelLogsTable,
  maintenanceLogsTable,
  vehiclesTable,
} from "@workspace/db";
import {
  formatAssistantVehicleContext,
  predictAssistantMaintenance,
} from "./assistant-vehicle-context.mjs";

const ACTIVE_FAULT_STATUSES = new Set(["active", "open", "pending"]);

export async function loadAssistantVehicleSnapshot(userId: string) {
  const vehicles = await db
    .select({
      id: vehiclesTable.id,
      make: vehiclesTable.make,
      model: vehiclesTable.model,
      year: vehiclesTable.year,
      nickname: vehiclesTable.nickname,
      odometerKm: vehiclesTable.odometerKm,
    })
    .from(vehiclesTable)
    .where(eq(vehiclesTable.userId, userId));

  if (!vehicles.length) {
    return { vehicles: [] };
  }

  const vehicleIds = vehicles.map((vehicle) => vehicle.id);
  const [faultRows, logRows, fuelRows] = await Promise.all([
    db
      .select({
        vehicleId: dtcCodesTable.vehicleId,
        code: dtcCodesTable.code,
        status: dtcCodesTable.status,
        severity: dtcCodesTable.severity,
        descriptionAr: dtcCodesTable.descriptionAr,
        descriptionEn: dtcCodesTable.descriptionEn,
        possibleCauses: dtcCodesTable.possibleCauses,
        actionReasonAr: dtcCodesTable.actionReasonAr,
      })
      .from(dtcCodesTable)
      .where(inArray(dtcCodesTable.vehicleId, vehicleIds))
      .orderBy(desc(dtcCodesTable.detectedAt)),
    db
      .select({
        vehicleId: maintenanceLogsTable.vehicleId,
        serviceType: maintenanceLogsTable.serviceType,
        doneAt: maintenanceLogsTable.doneAt,
        doneAtKm: maintenanceLogsTable.doneAtKm,
      })
      .from(maintenanceLogsTable)
      .where(
        and(
          inArray(maintenanceLogsTable.vehicleId, vehicleIds),
          eq(maintenanceLogsTable.userId, userId),
        ),
      )
      .orderBy(desc(maintenanceLogsTable.doneAt)),
    db
      .select({
        vehicleId: fuelLogsTable.vehicleId,
        odometerKm: fuelLogsTable.odometerKm,
        filledAt: fuelLogsTable.filledAt,
      })
      .from(fuelLogsTable)
      .where(
        and(
          inArray(fuelLogsTable.vehicleId, vehicleIds),
          eq(fuelLogsTable.userId, userId),
        ),
      )
      .orderBy(desc(fuelLogsTable.filledAt)),
  ]);

  return {
    vehicles: vehicles.map((vehicle) => {
      const faults = faultRows
        .filter((fault) => fault.vehicleId === vehicle.id && ACTIVE_FAULT_STATUSES.has(String(fault.status || "").toLowerCase()))
        .slice(0, 12)
        .map((fault) => ({
          code: fault.code,
          severity: fault.severity,
          descriptionAr: fault.descriptionAr,
          descriptionEn: fault.descriptionEn,
          possibleCauses: fault.possibleCauses,
          actionReasonAr: fault.actionReasonAr,
        }));
      const logs = logRows.filter((log) => log.vehicleId === vehicle.id);
      const fuel = fuelRows
        .filter((row) => row.vehicleId === vehicle.id)
        .slice(0, 8)
        .map((row) => ({
          odometerKm: row.odometerKm,
          filledAt: row.filledAt,
        }));
      return {
        ...vehicle,
        faults,
        fuel,
        maintenanceLogs: logs.map((log) => ({
          serviceType: log.serviceType,
          doneAtKm: log.doneAtKm,
          doneAt: log.doneAt,
        })),
        maintenance: predictAssistantMaintenance(vehicle, logs),
      };
    }),
  };
}

export async function loadAssistantVehicleContext(userId: string): Promise<string> {
  return formatAssistantVehicleContext(await loadAssistantVehicleSnapshot(userId));
}
