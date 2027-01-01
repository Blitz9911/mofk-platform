import { computeNextDue, computeScheduleStatus, MAINTENANCE_RULES } from "./maintenance-recommendations.mjs";
import { maintenanceThresholdAlert } from "./notification-rules.mjs";

function finiteKm(value) {
  const km = Number(value);
  return Number.isFinite(km) && km > 0 && km <= 2_000_000 ? Math.round(km) : null;
}

export function pickBestConfirmedOdometerKm({ adapterKm, fuelKm, maintenanceKm, vehicleKm } = {}) {
  const adapter = finiteKm(adapterKm);
  if (adapter != null) return { km: adapter, source: "obd" };
  const manuals = [
    { km: finiteKm(fuelKm), source: "fuel" },
    { km: finiteKm(maintenanceKm), source: "maintenance" },
    { km: finiteKm(vehicleKm), source: "vehicle" },
  ].filter((item) => item.km != null);
  if (!manuals.length) return { km: null, source: null };
  manuals.sort((a, b) => b.km - a.km);
  return manuals[0];
}

export function oilScheduleFromOdometer({ lastDoneKm, lastDoneAt, odometerKm, now = new Date() } = {}) {
  const rule = MAINTENANCE_RULES.oil_change;
  const due = computeNextDue({
    lastDoneKm,
    lastDoneAt,
    intervalKm: rule.intervalKm,
    intervalDays: rule.intervalDays,
  });
  const status = computeScheduleStatus({
    ...due,
    odometerKm,
    soonKm: rule.soonKm,
    soonDays: rule.soonDays,
    now,
  });
  return {
    serviceType: "oil_change",
    nextDueKm: due.nextDueKm,
    nextDueAt: due.nextDueAt,
    remainingKm: status.remainingKm,
    remainingDays: status.remainingDays,
    status: status.status,
    odometerKm: finiteKm(odometerKm),
  };
}

export function oilNotificationFromSchedule(schedule) {
  if (!schedule || schedule.nextDueKm == null || schedule.odometerKm == null) return null;
  const alert = maintenanceThresholdAlert({
    remainingKm: schedule.remainingKm,
    remainingDays: schedule.remainingDays,
    serviceType: "oil_change",
    nextDueKm: schedule.nextDueKm,
    nextDueAt: schedule.nextDueAt,
    status: "active",
  });
  if (!alert) return null;
  const remaining = Number(schedule.remainingKm);
  const dueText = Number(schedule.nextDueKm).toLocaleString("en-US");
  const nowText = Number(schedule.odometerKm).toLocaleString("en-US");
  const overdue = alert.type === "maintenance_overdue" || remaining < 0;
  return {
    ...alert,
    titleAr: overdue ? "تأخر تغيير زيت المحرك" : "قرب موعد تغيير الزيت",
    bodyAr: overdue
      ? `عداد السيارة ${nowText} كم، وموعد الزيت كان عند ${dueText} كم. سجّل التغيير بعد التنفيذ.`
      : `باقي ${Math.max(0, Math.round(remaining)).toLocaleString("en-US")} كم على تغيير الزيت. العداد الآن ${nowText} كم، والموعد عند ${dueText} كم.`,
  };
}
