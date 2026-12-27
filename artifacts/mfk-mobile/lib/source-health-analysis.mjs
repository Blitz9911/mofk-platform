/** Combine last invoice/log, last odometer, and live OBD. Never invent missing sources. */

import { liveAlertTypesFromTelemetry } from "./obd-insight-alerts.mjs";
import {
  MAINTENANCE_RULES,
  computeNextDue,
  computeScheduleStatus,
  nextDueSummaryAfterLogs,
  serviceLabelAr,
} from "./maintenance-engine.mjs";
import { evaluateVehicleHealth } from "./vehicle-health-engine.mjs";

function finiteKm(value) {
  const km = Number(value);
  return Number.isFinite(km) && km > 0 && km <= 2_000_000 ? Math.round(km) : null;
}

export function pickBestOdometerKm({ liveKm, lastReadingKm, invoiceKm, vehicleKm } = {}) {
  const live = finiteKm(liveKm);
  if (live != null) return live;
  const rest = [lastReadingKm, invoiceKm, vehicleKm].map(finiteKm).filter((km) => km != null);
  return rest.length ? Math.max(...rest) : null;
}

export function normalizeMaintenanceLog(log) {
  if (!log || typeof log !== "object") return null;
  const serviceType = log.serviceType || log.service_type;
  if (!serviceType) return null;
  return {
    serviceType: String(serviceType),
    doneAtKm: finiteKm(log.doneAtKm ?? log.done_at_km ?? log.lastDoneKm),
    doneAt: log.doneAt || log.done_at || log.lastDoneAt || null,
  };
}

export function latestMaintenanceSnapshot(logs) {
  const rows = (logs || []).map(normalizeMaintenanceLog).filter(Boolean);
  rows.sort((a, b) => String(b.doneAt || "").localeCompare(String(a.doneAt || "")));
  return rows[0] || null;
}

function liveLine(live) {
  if (!live) return "لايف القطعة: غير متصل الحين";
  const bits = [];
  if (finiteKm(live.odometerKm) != null) bits.push(`عداد ${finiteKm(live.odometerKm).toLocaleString("ar-SA")} كم`);
  if (live.fuelLevelPct != null && Number.isFinite(Number(live.fuelLevelPct))) {
    bits.push(`بنزين ${Math.round(Number(live.fuelLevelPct))}%`);
  }
  if (live.coolantTemp != null && Number.isFinite(Number(live.coolantTemp))) {
    bits.push(`حرارة ${Math.round(Number(live.coolantTemp))}°م`);
  }
  if (live.batteryV != null && Number.isFinite(Number(live.batteryV))) {
    bits.push(`بطارية ${Number(live.batteryV).toFixed(1)}V`);
  }
  return bits.length ? `لايف القطعة: ${bits.join("، ")}` : "لايف القطعة: متصل بدون قراءات كافية";
}

export function analyzeFromLatestSources({
  logs = [],
  live = null,
  lastReadingKm = null,
  vehicleKm = null,
  dtcs = [],
  vehicleId = "vehicle",
  now = new Date(),
} = {}) {
  const normalizedLogs = (logs || []).map(normalizeMaintenanceLog).filter(Boolean);
  const lastInvoice = latestMaintenanceSnapshot(normalizedLogs);
  const odometerKm = pickBestOdometerKm({
    liveKm: live?.odometerKm,
    lastReadingKm,
    invoiceKm: lastInvoice?.doneAtKm,
    vehicleKm,
  });
  const evaluation = evaluateVehicleHealth({
    vehicleId,
    odometerKm,
    logs: normalizedLogs,
    dtcs,
    telemetrySamples: live
      ? [{ ...live, time: live.time || now.toISOString(), synthetic: false, odometerKm: finiteKm(live.odometerKm) }]
      : [],
    now,
  });
  const liveTypes = live ? liveAlertTypesFromTelemetry(live) : [];
  const upcoming = evaluation.candidates.filter(
    (row) => row.kind === "maintenance_due" && row.scheduleStatus === "upcoming",
  );
  const overdue = evaluation.candidates.filter(
    (row) => row.kind === "maintenance_due" && row.scheduleStatus === "overdue",
  );

  const lines = ["حللنا الحين من آخر فاتورة وآخر قراءة ولايف القطعة."];
  if (lastInvoice) {
    lines.push(
      `آخر فاتورة/صيانة: ${serviceLabelAr(lastInvoice.serviceType)}${
        lastInvoice.doneAt ? ` بتاريخ ${String(lastInvoice.doneAt).slice(0, 10)}` : ""
      }${lastInvoice.doneAtKm != null ? ` عند ${lastInvoice.doneAtKm.toLocaleString("ar-SA")} كم` : ""}`,
    );
  } else {
    lines.push("آخر فاتورة: ما في سجل محفوظ بعد.");
  }
  if (odometerKm != null) {
    lines.push(
      `آخر قراءة عداد: ${odometerKm.toLocaleString("ar-SA")} كم${finiteKm(live?.odometerKm) != null ? " (لايف)" : ""}`,
    );
  } else {
    lines.push("آخر قراءة عداد: غير متوفرة.");
  }
  lines.push(liveLine(live));
  if (overdue.length) {
    lines.push(`متأخرة: ${overdue.map((row) => row.serviceTypeAr || serviceLabelAr(row.serviceType)).join("، ")}`);
  }
  if (upcoming.length) {
    lines.push(`قريبة: ${upcoming.map((row) => row.serviceTypeAr || serviceLabelAr(row.serviceType)).join("، ")}`);
  }
  if (liveTypes.includes("fuel_low")) lines.push("تنبيه لايف: البنزين منخفض.");
  if (liveTypes.includes("coolant_high")) lines.push("تنبيه لايف: حرارة المحرك مرتفعة.");
  if (liveTypes.includes("battery_low")) lines.push("تنبيه لايف: جهد البطارية منخفض.");
  if (!overdue.length && !upcoming.length && !liveTypes.length) {
    lines.push("ما في بند قريب أو متأخر من هالمصادر الحين.");
  }

  return {
    odometerKm,
    lastInvoice,
    liveTypes,
    upcoming,
    overdue,
    evaluation,
    briefAr: lines.join("\n"),
    sources: {
      lastInvoice: Boolean(lastInvoice),
      lastReading: odometerKm != null,
      live: Boolean(live),
    },
  };
}

export function invoiceLiveAnalysisMessage({
  services = [],
  fields = {},
  live = null,
  lastReadingKm = null,
  vehicleKm = null,
  labels = {},
} = {}) {
  const logs = (services || []).map((serviceType) => ({
    serviceType,
    doneAtKm: fields?.odometerKm ?? lastReadingKm ?? vehicleKm,
    doneAt: fields?.date || new Date().toISOString(),
  }));
  const odometerKm = pickBestOdometerKm({
    liveKm: live?.odometerKm,
    lastReadingKm,
    invoiceKm: fields?.odometerKm,
    vehicleKm,
  });
  const nextDue = nextDueSummaryAfterLogs({
    serviceTypes: services,
    lastDoneKm: fields?.odometerKm ?? odometerKm,
    lastDoneAt: fields?.date || new Date().toISOString(),
    labels,
  });
  const statusLines = (services || [])
    .filter((type) => MAINTENANCE_RULES[type])
    .map((type) => {
      const rule = MAINTENANCE_RULES[type];
      const due = computeNextDue({
        lastDoneKm: fields?.odometerKm ?? odometerKm,
        lastDoneAt: fields?.date,
        intervalKm: rule.intervalKm,
        intervalDays: rule.intervalDays,
      });
      const status = computeScheduleStatus({
        ...due,
        odometerKm,
        soonKm: rule.soonKm,
        soonDays: rule.soonDays,
      });
      const label = labels[type] || serviceLabelAr(type);
      if (status.status === "overdue") return `${label}: متأخرة حسب العداد الحالي`;
      if (status.status === "upcoming") return `${label}: قريبة حسب العداد الحالي`;
      return null;
    })
    .filter(Boolean);

  return [nextDue, liveLine(live), ...statusLines].filter(Boolean).join("\n");
}
