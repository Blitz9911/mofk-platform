declare module "@/lib/obd-insight-alerts.mjs" {
  export function insightNotificationRow(input: {
    userId: string;
    vehicleId: string;
    type: string;
    severity: string;
    suffix?: string;
  }): Record<string, unknown>;
  export function insightAlertsFromTelemetry(
    userId: string,
    vehicleId: string,
    latest: {
      fuelLevelPct?: number | null;
      coolantTemp?: number | null;
      batteryV?: number | null;
    } | null,
  ): Array<{ type: string }>;
  export function insightAlertsFromDtcs(
    userId: string,
    vehicleId: string,
    codes: Array<{ code?: string } | string>,
  ): Array<{ type: string }>;
  export function liveAlertTypesFromTelemetry(latest: {
    fuelLevelPct?: number | null;
    coolantTemp?: number | null;
    batteryV?: number | null;
  } | null): string[];
}

declare module "@/lib/obd-vehicle-fill.mjs" {
  export function isUnsetVehicleField(value: unknown): boolean;
  export function arabicMakeName(make?: string | null): string | null;
  export function arabicModelName(model?: string | null): string | null;
  export function readingFromVehicleInfo(
    vehicleInfo?: {
      vin?: string | null;
      fields?: Array<{ key: string; value?: string | number | null }>;
    } | null,
    liveReadings?: Record<string, { value?: string | number | null }> | null,
  ): {
    vin: string | null;
    make: string | null;
    model: string | null;
    year: number | null;
    odometerKm: number | null;
  };
  export function buildAddVehicleDraft(
    reading: {
      vin?: string | null;
      make?: string | null;
      model?: string | null;
      year?: number | null;
      odometerKm?: number | string | null;
    },
    brands?: Record<string, { label: string; models: string[] }>,
  ): {
    makeKey: string;
    makeOther: string;
    makeLabel: string;
    model: string;
    modelOther: boolean;
    year: number | null;
    odometerKm: string;
    vin: string;
  };
  export function findVehicleByVin<T extends { vin?: string | null }>(
    vehicles: T[] | null | undefined,
    vin?: string | null,
  ): T | null;
  export function pickVehicleForObdFill<T extends { vin?: string | null }>(
    vehicles: T[] | null | undefined,
    vin?: string | null,
  ): T | null;
  export function buildObdVehicleCreateBody(reading: {
    vin?: string | null;
    make?: string | null;
    model?: string | null;
    year?: number | null;
    odometerKm?: number | null;
  }): {
    make: string;
    model: string;
    year: number;
    vin?: string;
    odometerKm: number;
    fuelType: string;
  } | null;
  export function buildObdVehicleFillPatch(
    vehicle: {
      id?: string;
      vin?: string | null;
      make?: string | null;
      model?: string | null;
      year?: number | null;
      odometerKm?: number | null;
    } | null,
    reading: {
      vin?: string | null;
      make?: string | null;
      model?: string | null;
      year?: number | null;
      odometerKm?: number | null;
    },
  ): Record<string, string | number> | null;
}

declare module "@/lib/invoice-ocr.mjs" {
  export const INVOICE_SERVICE_KEYWORDS: Record<string, string[]>;
  export function detectInvoiceServices(text: string): string[];
  export function parseInvoiceText(text: string): {
    available: boolean;
    services: string[];
    fields: {
      date: string | null;
      workshopName: string | null;
      totalSar: number | null;
      odometerKm: number | null;
    } | null;
  };
  export function invoiceNotesFromParse(
    parsed: { services?: string[] } | null | undefined,
    labels?: Record<string, string>,
  ): string;
  export function invoiceImmediateReadMessage(
    parsed: {
      services?: string[];
      fields?: {
        date?: string | null;
        odometerKm?: number | null;
        totalSar?: number | null;
      } | null;
    } | null | undefined,
    labels?: Record<string, string>,
  ): string;
}

declare module "@/lib/fuel-fill-detect.mjs" {
  export const MIN_FILL_JUMP_PCT: number;
  export const DEFAULT_TANK_LITERS: number;
  export const AUTO_FILL_COOLDOWN_MS: number;
  export const OFFICIAL_FUEL_PRICES_SAR: { "91": number; "95": number };
  export function isPetrolFuelType(fuelType?: string | null): boolean;
  export function officialPricePerLiter(grade?: string | null): number;
  export function fuelGradeFromVehicle(fuelType?: string | null, lastLog?: Record<string, unknown> | null): string;
  export function detectFuelFillFromLive(input?: Record<string, unknown>): {
    deltaPct: number;
    fromPct: number;
    toPct: number;
    liters: number;
    isFull: boolean;
    tankLiters: number;
    usedDefaultTank: boolean;
  } | null;
  export function recentlyAutoLogged(lastLog?: Record<string, unknown> | null, now?: number): boolean;
  export function tankLitersFromLastFullFill(lastLog?: Record<string, unknown> | null): number | null;
  export function buildAutoFuelLogBody(input?: Record<string, unknown>): Record<string, unknown> | null;
}

declare module "@/lib/source-health-analysis.mjs" {
  export function pickBestOdometerKm(input?: {
    liveKm?: number | null;
    lastReadingKm?: number | null;
    invoiceKm?: number | null;
    vehicleKm?: number | null;
  }): number | null;
  export function latestMaintenanceSnapshot(logs?: unknown[]): {
    serviceType: string;
    doneAtKm: number | null;
    doneAt: string | null;
  } | null;
  export function analyzeFromLatestSources(input?: Record<string, unknown>): {
    odometerKm: number | null;
    lastInvoice: { serviceType: string; doneAtKm: number | null; doneAt: string | null } | null;
    liveTypes: string[];
    upcoming: Array<Record<string, unknown>>;
    overdue: Array<Record<string, unknown>>;
    evaluation: Record<string, unknown>;
    briefAr: string;
    sources: { lastInvoice: boolean; lastReading: boolean; live: boolean };
  };
  export function invoiceLiveAnalysisMessage(input?: Record<string, unknown>): string;
}

declare module "@/lib/maintenance-engine.mjs" {
  export const LIFECYCLE_STATUSES: string[];
  export const OPEN_STATUSES: string[];
  export const MAINTENANCE_LABELS: Record<string, string>;
  export const MAINTENANCE_RULES: Record<
    string,
    {
      intervalKm?: number;
      intervalDays?: number;
      soonKm?: number;
      soonDays?: number;
      estimatedCost?: number;
    }
  >;

  export function serviceLabelAr(serviceType: string): string;
  export function ruleSourceLabelAr(source?: string): string;
  export function mergeLifecycleOntoRecommendation(
    rec: Record<string, unknown> | null | undefined,
    overlay?: Record<string, unknown> | null,
  ): Record<string, unknown> | null | undefined;
  export function addDaysIso(dateInput: Date | string, days: number): string | null;
  export function daysUntilIso(dateInput: Date | string, now?: Date): number | null;
  export function validateMaintenanceInput(input: Record<string, unknown>): {
    ok: boolean;
    errors: string[];
  };
  export function computeNextDue(input: {
    lastDoneKm?: number | null;
    lastDoneAt?: string | null;
    intervalKm?: number | null;
    intervalDays?: number | null;
  }): { nextDueKm: number | null; nextDueAt: string | null };
  export function describeNextDueAfterService(input: {
    serviceType?: string;
    lastDoneKm?: number | null;
    lastDoneAt?: string | Date | null;
    label?: string;
  }): string | null;
  export function nextDueSummaryAfterLogs(input: {
    serviceTypes?: string[];
    lastDoneKm?: number | null;
    lastDoneAt?: string | Date | null;
    labels?: Record<string, string>;
  }): string;
  export function computeScheduleStatus(input: {
    nextDueKm?: number | null;
    nextDueAt?: string | null;
    odometerKm?: number | null;
    soonKm?: number;
    soonDays?: number;
    now?: Date;
  }): {
    status: "scheduled" | "upcoming" | "overdue";
    remainingKm: number | null;
    remainingDays: number | null;
  };
  export function sourceKeyForMaintenance(serviceType: string): string;
  export function sourceKeyForDtc(code: string): string;
  export function sourceKeyForTelemetry(signal: string): string;
  export function dedupeKey(vehicleId: string, kind: string, sourceKey: string): string;
  export function isOpenStatus(status?: string): boolean;
  export function canCloseByMaintenance(recommendation: Record<string, unknown>): boolean;
  export function applyMaintenanceToRecommendations(
    recommendations: Record<string, unknown>[],
    log: Record<string, unknown>,
  ): Record<string, unknown>[];
  export function buildMaintenanceRecommendation(input: {
    vehicleId?: string;
    serviceType?: string;
    lastDoneKm?: number | null;
    lastDoneAt?: string | null;
    odometerKm?: number | null;
    estimatedCost?: number | null;
    rule?: Record<string, unknown> | null;
    now?: Date;
  }): Record<string, unknown> | null;
  export function buildDtcRecommendation(input: Record<string, unknown>): Record<string, unknown> | null;
  export function visibleRecommendations(
    rows: Record<string, unknown>[],
    now?: Date,
  ): Record<string, unknown>[];
}

declare module "@/lib/vehicle-health-engine.mjs" {
  export type MaintenanceRuleOverride = {
    serviceType?: string;
    vehicleId?: string | null;
    make?: string | null;
    model?: string | null;
    year?: number | string | null;
    intervalKm?: number | null;
    intervalDays?: number | null;
    soonKm?: number | null;
    soonDays?: number | null;
    estimatedCost?: number | null;
    ruleSource?: string;
  };

  export type ResolvedMaintenanceRule = {
    intervalKm?: number | null;
    intervalDays?: number | null;
    soonKm?: number;
    soonDays?: number;
    estimatedCost?: number | null;
    ruleSource: string;
  };

  export function maintenanceIdempotencyKey(input?: {
    userId?: string;
    vehicleId?: string;
    serviceType?: string;
    doneAt?: string | Date | null;
    doneAtKm?: number | string | null;
  }): string;
  export function describeVehicleLink(input?: {
    adapterMac?: string | null;
    lastTelemetryAt?: string | Date | null;
    now?: Date;
  }): {
    paired: boolean;
    connected: boolean;
    lastSeenAt: string | null;
    live: boolean;
  };
  export function resolveMaintenanceRule(
    serviceType: string,
    overrides?: MaintenanceRuleOverride[],
    vehicle?: { id?: string; make?: string | null; model?: string | null; year?: number | string | null },
  ): ResolvedMaintenanceRule | null;
  export function isFreshTimestamp(
    time: Date | string | null | undefined,
    now?: Date,
    maxAgeMs?: number,
  ): boolean;
  export function buildRepeatedCoolantAnomaly(
    vehicleId: string,
    samples: Array<Record<string, unknown>>,
    now?: Date,
  ): Record<string, unknown> | null;
  export function evaluateVehicleHealth(input?: {
    vehicleId?: string;
    vehicle?: Record<string, unknown>;
    odometerKm?: number | null;
    logs?: Array<Record<string, unknown>>;
    schedule?: Array<Record<string, unknown>>;
    dtcs?: Array<Record<string, unknown>>;
    telemetrySamples?: Array<Record<string, unknown>>;
    ruleOverrides?: MaintenanceRuleOverride[];
    now?: Date;
    anomalyEnabled?: boolean;
  }): {
    healthScore: number;
    dataQuality: Record<string, unknown>;
    lastReadingAt: string | Date | null;
    insufficientData: boolean;
    candidates: Record<string, unknown>[];
  };
}

declare module "@/lib/notification-preference-policy.mjs" {
  export function parseStoredNotificationEnabled(stored: unknown): boolean;
  export function localNotificationsEnabledFromStorage(
    stored: unknown,
    env?: Record<string, string | undefined>,
  ): boolean;
  export function shouldCreateSchedulesOnNotificationEnable(): boolean;
  export function shouldCreateSchedulesOnPreferencePatch(input?: {
    coverAllServices?: boolean;
    pushEnabled?: boolean;
  }): boolean;
  export function shouldWritePreferencesOnSettingsOpen(): boolean;
  export function settingsPageReadPath(): { method: string; path: string };
  export function applyPreferencePatch(
    current?: Record<string, unknown>,
    patch?: Record<string, unknown>,
  ): Record<string, unknown>;
  export function describeNotificationUiState(input?: {
    globalEnabled?: boolean;
    permissionGranted?: boolean;
    permissionStatus?: string;
    tokenRegistered?: boolean;
  }): {
    key: string;
    globalEnabled: boolean;
    permissionGranted: boolean;
    permissionStatus: string;
    tokenRegistered: boolean;
    lockScreenWorking: boolean;
    pretendsWorking: boolean;
    label: string;
  };
  export function notificationsAreWorking(input?: {
    globalEnabled?: boolean;
    permissionGranted?: boolean;
    tokenRegistered?: boolean;
  }): boolean;
}

declare module "@/lib/qa-write-guards.mjs" {
  export function isUnknownColumnError(error: unknown): boolean;
  export function isMissingTableError(error: unknown): boolean;
  export function buildMaintenanceLogInsert(input: {
    vehicleId: string;
    userId: string;
    serviceType: string;
    customServiceName?: string | null;
    doneAt: string;
    doneAtKm: number | null;
    costSar: number | null;
    notes?: string | null;
    source?: string;
    recommendationId?: string | null;
    idempotencyKey?: string | null;
    serviceTypeAr?: string | null;
  }): Record<string, unknown>;
  export function maintenanceInsertFallbacks(
    row: Record<string, unknown>,
  ): Array<Record<string, unknown>>;
  export function assertOdometerWrite(input: {
    km: number;
    previousKm?: number;
    estimated?: boolean;
  }):
    | { ok: true; km: number; estimated: boolean; confirmed: boolean; error?: undefined }
    | { ok: false; error: string };
  export function committedOdometerResponse(input: {
    km: number;
    estimated: boolean;
    vehicleUpdated: boolean;
    historyStored?: boolean;
  }):
    | {
        ok: true;
        km: number;
        estimated: boolean;
        confirmed: boolean;
        stored: string;
        error?: undefined;
      }
    | { ok: false; error: string };
}
