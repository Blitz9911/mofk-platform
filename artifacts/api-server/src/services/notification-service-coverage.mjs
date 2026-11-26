import {
  MAINTENANCE_LABELS,
  MAINTENANCE_RULES,
  addDaysIso,
  computeNextDue,
  computeScheduleStatus,
  serviceLabelAr,
} from "./maintenance-recommendations.mjs";

export const CATALOG_NOTIFICATION_SERVICES = Object.keys(MAINTENANCE_RULES);

export function allNotificationCategoryPatch() {
  return {
    pushEnabled: true,
    maintenanceEnabled: true,
    recommendationsEnabled: true,
    diagnosticsEnabled: true,
    documentsEnabled: true,
    deviceEnabled: true,
    subscriptionsEnabled: true,
  };
}

export function defaultEnabledServices(overrides = {}) {
  const next = {};
  for (const serviceType of CATALOG_NOTIFICATION_SERVICES) {
    next[serviceType] = overrides[serviceType] !== false;
  }
  return next;
}

export function latestLogByService(logs = []) {
  const byType = new Map();
  for (const log of logs) {
    const serviceType = log?.serviceType;
    if (!serviceType || !MAINTENANCE_RULES[serviceType]) continue;
    const current = byType.get(serviceType);
    const stamp = new Date(log.doneAt || log.createdAt || 0).getTime();
    const currentStamp = current ? new Date(current.doneAt || current.createdAt || 0).getTime() : -1;
    if (!current || stamp >= currentStamp) byType.set(serviceType, log);
  }
  return byType;
}

function dueForService({ rule, log, row, odometerKm, now }) {
  const lastDoneKm = log?.doneAtKm ?? log?.lastDoneKm ?? row?.lastDoneKm ?? null;
  const lastDoneAt = log?.doneAt ?? row?.lastDoneAt ?? null;
  if (lastDoneKm != null || lastDoneAt) {
    return computeNextDue({
      lastDoneKm,
      lastDoneAt,
      intervalKm: rule.intervalKm,
      intervalDays: rule.intervalDays,
    });
  }
  const odometer = Number(odometerKm);
  return {
    nextDueKm: Number.isFinite(odometer) ? odometer + rule.intervalKm : rule.intervalKm,
    nextDueAt: addDaysIso(now, rule.intervalDays),
  };
}

export function planCatalogServiceSchedules({
  existing = [],
  logs = [],
  odometerKm = 0,
  now = new Date(),
} = {}) {
  const rows = new Map(existing.map((row) => [row.serviceType, row]));
  const latestLogs = latestLogByService(logs);
  return CATALOG_NOTIFICATION_SERVICES.map((serviceType) => {
    const rule = MAINTENANCE_RULES[serviceType];
    const row = rows.get(serviceType);
    const log = latestLogs.get(serviceType);
    const due = dueForService({ rule, log, row, odometerKm, now });
    const statusInfo = computeScheduleStatus({
      nextDueKm: due.nextDueKm,
      nextDueAt: due.nextDueAt,
      odometerKm,
      soonKm: rule.soonKm,
      soonDays: rule.soonDays,
      now,
    });
    const base = {
      serviceType,
      serviceTypeAr: serviceLabelAr(serviceType) || MAINTENANCE_LABELS[serviceType],
      intervalKm: rule.intervalKm,
      intervalDays: rule.intervalDays,
      estimatedCost: rule.estimatedCost,
      lastDoneKm: log?.doneAtKm ?? row?.lastDoneKm ?? null,
      lastDoneAt: log?.doneAt ?? row?.lastDoneAt ?? null,
      nextDueKm: due.nextDueKm,
      nextDueAt: due.nextDueAt,
      status: statusInfo.status,
    };
    if (!row) return { action: "insert", ...base };
    if (row.nextDueKm == null && row.nextDueAt == null) {
      return { action: "fill", id: row.id, ...base };
    }
    return {
      action: "keep",
      id: row.id,
      ...base,
      nextDueKm: row.nextDueKm,
      nextDueAt: row.nextDueAt,
      status: row.status || statusInfo.status,
    };
  });
}
