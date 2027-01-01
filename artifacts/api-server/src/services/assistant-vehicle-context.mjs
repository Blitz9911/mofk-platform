import {
  MAINTENANCE_RULES,
  computeNextDue,
  computeScheduleStatus,
  serviceLabelAr,
} from "./maintenance-recommendations.mjs";
import { formatFaultGuideLine } from "./fault-guide.mjs";
import { checkOdometerConsistency, findOdometerConflicts } from "./odometer-consistency.mjs";

const STATUS_AR = {
  overdue: "متأخرة",
  upcoming: "قريبة",
  scheduled: "مجدولة",
};

function unknownHistoryBaseline(odometerKm, intervalKm) {
  const km = Number(odometerKm);
  if (!intervalKm || !Number.isFinite(km) || km < 0) return null;
  const interval = Number(intervalKm);
  return km < interval ? 0 : Math.floor(km / interval) * interval - interval;
}

function latestLogsByService(logs) {
  const latest = new Map();
  const ordered = [...logs].sort((a, b) => {
    const aTime = new Date(a.doneAt || a.done_at || a.lastDoneAt || 0).getTime();
    const bTime = new Date(b.doneAt || b.done_at || b.lastDoneAt || 0).getTime();
    return bTime - aTime;
  });
  for (const log of ordered) {
    const type = log.serviceType || log.service_type;
    if (type && type !== "other" && !latest.has(type)) latest.set(type, log);
  }
  return latest;
}

export function predictAssistantMaintenance(vehicle, logs = [], now = new Date()) {
  const odometerKm = Number(vehicle.odometerKm ?? vehicle.odometer_km);
  if (!Number.isFinite(odometerKm) || odometerKm < 0) return [];
  const latest = latestLogsByService(logs);
  const items = [];

  for (const [serviceType, rule] of Object.entries(MAINTENANCE_RULES)) {
    const log = latest.get(serviceType);
    const lastDoneKm = log
      ? (log.doneAtKm ?? log.done_at_km ?? log.lastDoneKm ?? null)
      : unknownHistoryBaseline(odometerKm, rule.intervalKm);
    const lastDoneAt = log ? (log.doneAt || log.done_at || log.lastDoneAt || null) : null;
    const due = computeNextDue({
      lastDoneKm,
      lastDoneAt,
      intervalKm: rule.intervalKm,
      intervalDays: log ? rule.intervalDays : null,
    });
    const status = computeScheduleStatus({
      nextDueKm: due.nextDueKm,
      nextDueAt: due.nextDueAt,
      odometerKm,
      soonKm: rule.soonKm,
      soonDays: rule.soonDays,
      now,
    });
    items.push({
      serviceType,
      serviceTypeAr: serviceLabelAr(serviceType),
      scheduleStatus: status.status,
      nextDueKm: due.nextDueKm,
      remainingKm: status.remainingKm,
      lastDoneKm,
      assumedBaseline: !log,
    });
  }

  const rank = { overdue: 1, upcoming: 2, scheduled: 3 };
  return items.sort((a, b) => (rank[a.scheduleStatus] || 9) - (rank[b.scheduleStatus] || 9));
}

function vehicleTitle(vehicle) {
  const name = [vehicle.make, vehicle.model].filter(Boolean).join(" ");
  const year = vehicle.year ? ` ${vehicle.year}` : "";
  const nickname = vehicle.nickname ? ` (${vehicle.nickname})` : "";
  return `${name}${year}${nickname}`.trim() || "مركبة";
}

function maintenanceLine(item) {
  const status = STATUS_AR[item.scheduleStatus] || item.scheduleStatus;
  const due = item.nextDueKm != null ? `الاستحقاق عند ${item.nextDueKm} كم` : "موعد الكيلومتر غير محسوب";
  const remaining = item.remainingKm == null
    ? ""
    : item.remainingKm < 0
      ? `، متأخرة ${Math.abs(item.remainingKm)} كم`
      : `، متبقي ${item.remainingKm} كم`;
  const basis = item.assumedBaseline ? "، لا يوجد سجل مكتمل لهذا البند" : "";
  return `- ${item.serviceTypeAr}: ${status}، ${due}${remaining}${basis}`;
}

export function formatAssistantVehicleContext(snapshot) {
  const vehicles = Array.isArray(snapshot?.vehicles) ? snapshot.vehicles : [];
  if (!vehicles.length) {
    return "لا توجد مركبات مسجلة في حساب هذا المستخدم.";
  }

  const blocks = vehicles.map((vehicle) => {
    const faults = Array.isArray(vehicle.faults) ? vehicle.faults : [];
    const maintenance = Array.isArray(vehicle.maintenance) ? vehicle.maintenance : [];
    const faultLines = faults.length
      ? faults.map((fault) => {
          const status = fault.status === "pending" ? "معلّق" : "نشط";
          return `${formatFaultGuideLine({ ...fault, telemetry: vehicle.telemetry })} الحالة: ${status}.`;
        })
      : ["- لا توجد أكواد أعطال نشطة مسجلة من القطعة."];
    const telemetry = vehicle.telemetry;
    const telemetryLines = telemetry
      ? [[
          telemetry.rpm != null ? `الدوران ${telemetry.rpm}` : null,
          telemetry.coolantTemp != null ? `حرارة التبريد ${telemetry.coolantTemp}` : null,
          telemetry.batteryV != null ? `الجهد ${telemetry.batteryV} فولت` : null,
          telemetry.engineLoad != null ? `حمل المحرك ${telemetry.engineLoad}%` : null,
          telemetry.speedKmh != null ? `السرعة ${telemetry.speedKmh}` : null,
          telemetry.fuelLevelPct != null ? `الوقود ${telemetry.fuelLevelPct}%` : null,
        ].filter(Boolean).join("، ") || "القراءة المحفوظة ناقصة."]
      : ["- لا توجد قراءة محفوظة من القطعة."];
    const dueMaintenance = maintenance.filter((item) => item.scheduleStatus === "overdue" || item.scheduleStatus === "upcoming");
    const loggedScheduled = maintenance.filter((item) => item.scheduleStatus === "scheduled" && !item.assumedBaseline);
    const laterCount = maintenance.filter((item) => item.scheduleStatus === "scheduled" && item.assumedBaseline).length;
    const maintenanceLines = [...dueMaintenance, ...loggedScheduled].slice(0, 10).map(maintenanceLine);
    if (!maintenanceLines.length) maintenanceLines.push("- لا توجد صيانة متأخرة أو قريبة.");
    if (laterCount) maintenanceLines.push(`- بنود مجدولة بعيدة بلا سجل مكتمل: ${laterCount}`);
    const odometer = vehicle.odometerKm ?? vehicle.odometer_km;
    const fuel = Array.isArray(vehicle.fuel) ? vehicle.fuel : [];
    const maintenanceLogs = Array.isArray(vehicle.maintenanceLogs) ? vehicle.maintenanceLogs : [];
    const readings = [
      ...maintenanceLogs.map((log) => ({
        km: log.doneAtKm ?? log.done_at_km,
        at: log.doneAt || log.done_at,
        source: "صيانة",
      })),
      ...fuel.map((row) => ({
        km: row.odometerKm ?? row.odometer_km,
        at: row.filledAt || row.filled_at,
        source: "بنزين",
      })),
    ];
    const conflicts = findOdometerConflicts(readings);
    const fuelLines = fuel.length
      ? fuel.slice(0, 4).map((row) => `- تعبئة عند ${row.odometerKm ?? row.odometer_km} كم`)
      : ["- لا توجد تعبئات بنزين مسجلة."];
    const conflictLines = conflicts.length
      ? conflicts.map((item) => `- قراءة غلط: ${item.error}`)
      : ["- قراءات العداد متسقة."];
    return [
      `المركبة: ${vehicleTitle(vehicle)}`,
      `العداد: ${odometer ?? "غير مسجل"} كم`,
      "قراءات البنزين:",
      ...fuelLines,
      "مراجعة قراءات العداد:",
      ...conflictLines,
      "آخر قراءة من القطعة:",
      ...telemetryLines.map((line) => (line.startsWith("-") ? line : `- ${line}`)),
      "الأعطال النشطة:",
      ...faultLines,
      "الصيانة حسب بيانات المركبة:",
      ...maintenanceLines,
    ].join("\n");
  });

  return blocks.join("\n\n");
}

function maintenanceResult(answer, recommendations) {
  return {
    answer,
    severity: "low",
    canContinueDriving: true,
    possibleCauses: [],
    recommendations,
    requiredData: [],
    disclaimer: "الموعد حسب بيانات المركبة المسجلة.",
  };
}

function kmNumbersInText(text) {
  return [...String(text || "").replace(/,/g, "").matchAll(/\d{4,7}/g)]
    .map((match) => Number(match[0]))
    .filter((km) => Number.isFinite(km) && km >= 1000 && (km < 1900 || km > 2100));
}

export function localOdometerAnswer(message, snapshot) {
  const text = String(message || "").trim();
  const mentioned = kmNumbersInText(text);
  const asksAboutReading = /عداد|ممشى|قراءة العداد/.test(text);
  const asksAboutEntry = mentioned.length >= 2 && /صيانة|بنزين/.test(text);
  if (!text || (!asksAboutReading && !asksAboutEntry)) return null;
  if (mentioned.length >= 2) {
    const checked = checkOdometerConsistency({
      previousKm: mentioned[0],
      nextKm: mentioned[mentioned.length - 1],
    });
    if (!checked.ok) {
      return maintenanceResult(
        `القراءة غلط. ${checked.error} لا تعتمد على الرقم الغلط في الصيانة أو صرفية البنزين أو التحليل.`,
        ["راجع قراءة العداد قبل الاعتماد على الصيانة أو صرفية البنزين."],
      );
    }
  }
  const vehicles = Array.isArray(snapshot?.vehicles) ? snapshot.vehicles : [];
  const blocks = vehicles.map((vehicle) => {
    const odometer = vehicle.odometerKm ?? vehicle.odometer_km;
    const fuel = Array.isArray(vehicle.fuel) ? vehicle.fuel : [];
    const maintenanceLogs = Array.isArray(vehicle.maintenanceLogs) ? vehicle.maintenanceLogs : [];
    const conflicts = findOdometerConflicts([
      ...maintenanceLogs.map((log) => ({ km: log.doneAtKm ?? log.done_at_km, at: log.doneAt || log.done_at, source: "صيانة" })),
      ...fuel.map((row) => ({ km: row.odometerKm ?? row.odometer_km, at: row.filledAt || row.filled_at, source: "بنزين" })),
    ]);
    if (!conflicts.length) {
      return `${vehicleTitle(vehicle)}: العداد الحالي ${odometer ?? "غير مسجل"} كم، والقراءات المسجلة متسقة.`;
    }
    return `${vehicleTitle(vehicle)}: فيه قراءة عداد غلط. ${conflicts[0].error}`;
  });
  if (!blocks.length) return null;
  return maintenanceResult(blocks.join("\n"), ["راجع قراءة العداد قبل الاعتماد على الصيانة أو صرفية البنزين."]);
}

export function localMaintenanceAnswer(message, snapshot) {
  const text = String(message || "").trim();
  if (!text || !/زيت|صيانة|موعد|تغيير/.test(text)) return null;
  if (/عطل|أعطال|اعطال|كود|أكواد|اكواد|لمبة|حرار|تقطع|تقطيع/.test(text)) return null;

  const vehicles = Array.isArray(snapshot?.vehicles) ? snapshot.vehicles : [];
  if (!vehicles.length) {
    return maintenanceResult(
      "ما فيه مركبة مسجلة في الحساب. أضف السيارة عشان أحدد مواعيد الصيانة من عدادها وسجلها.",
      ["أضف المركبة."],
    );
  }

  const oilOnly = /زيت/.test(text) && !/صيانة|الصيانات/.test(text);
  const blocks = vehicles.map((vehicle) => {
    const name = vehicleTitle(vehicle);
    const odometer = vehicle.odometerKm ?? vehicle.odometer_km ?? "غير مسجل";
    const maintenance = Array.isArray(vehicle.maintenance) ? vehicle.maintenance : [];
    if (oilOnly) {
      const oil = maintenance.find((item) => item.serviceType === "oil_change");
      if (!oil || oil.nextDueKm == null) {
        return `${name}: ما قدرت أحسب موعد الزيت من بيانات العداد.`;
      }
      const remaining = oil.remainingKm == null
        ? ""
        : oil.remainingKm < 0
          ? `متأخر ${Math.abs(oil.remainingKm)} كم`
          : `متبقي ${oil.remainingKm} كم`;
      const last = oil.assumedBaseline || oil.lastDoneKm == null
        ? "ما فيه سجل تغيير زيت مكتمل."
        : `آخر تغيير مسجل عند ${oil.lastDoneKm} كم.`;
      return `${name}: غيّر الزيت عند ${oil.nextDueKm} كم. العداد الآن ${odometer} كم${remaining ? `، ${remaining}` : ""}. ${last}`;
    }

    const due = maintenance.filter((item) => item.scheduleStatus === "overdue" || item.scheduleStatus === "upcoming");
    const logged = maintenance.filter((item) => item.scheduleStatus === "scheduled" && !item.assumedBaseline);
    const lines = [...due, ...logged].slice(0, 8).map((item) => maintenanceLine(item).replace(/^- /, ""));
    return `${name}، العداد ${odometer} كم:\n${lines.join("\n") || "ما فيه صيانة متأخرة أو قريبة."}`;
  });

  return maintenanceResult(
    blocks.join("\n\n"),
    oilOnly ? ["التزم بموعد تغيير الزيت المحسوب من سجل سيارتك."] : ["نفّذ البنود المتأخرة أولًا."],
  );
}
