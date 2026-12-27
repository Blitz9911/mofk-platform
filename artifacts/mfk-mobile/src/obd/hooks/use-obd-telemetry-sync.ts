import {
  getGetAiRecommendationsQueryKey,
  getGetLiveTelemetryQueryKey,
  getGetUpcomingMaintenanceQueryKey,
  getListDtcCodesQueryKey,
  getListVehiclesQueryKey,
  useListVehicles,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { presentTypedLockScreen } from "@/lib/app-notifications";
import { useAuth } from "@/context/AuthContext";
import { liveAlertTypesFromTelemetry } from "@/lib/obd-insight-alerts.mjs";
import {
  buildAutoFuelLogBody,
  detectFuelFillFromLive,
  recentlyAutoLogged,
  tankLitersFromLastFullFill,
} from "@/lib/fuel-fill-detect.mjs";
import { analyzeFromLatestSources } from "@/lib/source-health-analysis.mjs";
import { MAINTENANCE_LOGS_QUERY_KEY } from "@/lib/maintenance-catalog";
import {
  buildObdVehicleCreateBody,
  buildObdVehicleFillPatch,
  findVehicleByVin,
  pickVehicleForObdFill,
} from "@/lib/obd-vehicle-fill.mjs";
import { loadLastVerification } from "@/lib/mfk-binding-api";

import { isBindingEnforcementEnabled } from "../binding/feature-flags";
import { buildLiveTelemetryPayload } from "../telemetry/live-telemetry-payload";
import { decodeVinIdentity } from "../vehicle-info/vin-identity";
import { useObdConnection } from "./use-obd-connection";

const PERSIST_INTERVAL_MS = 20_000;
const SCAN_INTERVAL_MS = 5 * 60_000;

function infoField(info: { fields?: Array<{ key: string; value?: string | number | null }> } | null | undefined, key: string) {
  return info?.fields?.find((item) => item.key === key)?.value ?? null;
}

export function useObdTelemetrySync() {
  const { user } = useAuth();
  const obd = useObdConnection();
  const queryClient = useQueryClient();
  const { data: vehicles = [] } = useListVehicles({
    query: { enabled: Boolean(user) } as never,
  });

  const obdRef = useRef(obd);
  obdRef.current = obd;
  const vehiclesRef = useRef(vehicles);
  vehiclesRef.current = vehicles;
  const lastFillKey = useRef("");
  const lastCreateKey = useRef("");
  const lastScanId = useRef("");
  const seenAlerts = useRef(new Set<string>());
  const lastFuelPct = useRef<number | null>(null);
  const lastAutoFuelAt = useRef<number>(0);

  const targetVehicle =
    findVehicleByVin(vehicles, obd.vehicleInfo?.vin) ??
    pickVehicleForObdFill(vehicles, obd.vehicleInfo?.vin);
  const vehicleId = targetVehicle?.id ?? null;

  useEffect(() => {
    lastFuelPct.current = null;
    lastAutoFuelAt.current = 0;
  }, [vehicleId]);

  useEffect(() => {
    if (obd.state !== "vehicle_connected") return;
    obd.startBackgroundLivePolling();
  }, [obd.state, obd.startBackgroundLivePolling]);

  useEffect(() => {
    if (!user || !vehicleId || obd.state !== "vehicle_connected") return;
    let cancelled = false;
    const runScan = async () => {
      if (cancelled) return;
      await obd.runDiagnosticScan();
    };
    const timeout = setTimeout(() => {
      void runScan();
    }, 12_000);
    const interval = setInterval(() => {
      void runScan();
    }, SCAN_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, [user, vehicleId, obd.state, obd.runDiagnosticScan]);

  useEffect(() => {
    if (!user || !vehicleId) return;
    const scan = obd.dtcScan;
    if (!scan || scan.status !== "complete" || !scan.id) return;
    if (lastScanId.current === scan.id) return;
    lastScanId.current = scan.id;

    void (async () => {
      try {
        const response = await fetch(`/api/diagnostics/scan/${vehicleId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            milOn: scan.milOn,
            afterClear: /تم مسح|الرموز الدائمة/.test(obdRef.current.userMessage || ""),
            codes: (scan.codes ?? []).map((item) => ({
              code: item.code,
              status: item.status,
              severity: item.severity,
              descriptionAr: item.descriptionAr,
              descriptionEn: item.descriptionEn,
            })),
          }),
        });
        const payload = (await response.json().catch(() => ({}))) as {
          created?: string[];
          reappeared?: string[];
        };
        if (!response.ok) return;
        for (const _code of payload.created ?? []) {
          void presentTypedLockScreen("dtc_new");
          break;
        }
        for (const _code of payload.reappeared ?? []) {
          void presentTypedLockScreen("dtc_reappeared");
          break;
        }
        await queryClient.invalidateQueries({ queryKey: getListDtcCodesQueryKey() });
        await queryClient.invalidateQueries({ queryKey: getGetAiRecommendationsQueryKey(vehicleId) });
      } catch {
        lastScanId.current = "";
      }
    })();
  }, [user, vehicleId, obd.dtcScan, queryClient]);

  useEffect(() => {
    if (!user || obd.state !== "vehicle_connected") return;

    let cancelled = false;

    const persist = async () => {
      const snapshot = obdRef.current;
      if (snapshot.state !== "vehicle_connected") return;
      if (snapshot.vehicleInfo?.status && snapshot.vehicleInfo.status !== "complete") return;

      const currentVehicles = vehiclesRef.current;
      const vin = snapshot.vehicleInfo?.vin ?? null;
      const identity = decodeVinIdentity(vin);
      const odometerValue =
        infoField(snapshot.vehicleInfo, "odometerKm") ?? snapshot.liveReadings?.["01A6"]?.value ?? null;
      const reading = {
        vin,
        make: identity.make,
        model: identity.model,
        year: identity.modelYear,
        odometerKm: odometerValue == null ? null : Number(odometerValue),
      };

      let vehicle =
        findVehicleByVin(currentVehicles, vin) ??
        (vin ? null : pickVehicleForObdFill(currentVehicles, vin));

      if (!vehicle?.id) {
        const createBody = buildObdVehicleCreateBody(reading);
        if (!createBody) return;
        const createKey = JSON.stringify(createBody);
        if (createKey === lastCreateKey.current) return;
        lastCreateKey.current = createKey;
        try {
          const created = await fetch("/api/vehicles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(createBody),
          });
          if (!created.ok || cancelled) {
            lastCreateKey.current = "";
            return;
          }
          await queryClient.invalidateQueries({ queryKey: getListVehiclesQueryKey() });
          await queryClient.invalidateQueries({ queryKey: getGetUpcomingMaintenanceQueryKey() });
        } catch {
          lastCreateKey.current = "";
        }
        return;
      }

      const fillPatch = buildObdVehicleFillPatch(vehicle, {
        vin,
        make: identity.make,
        model: identity.model,
        year: identity.modelYear,
        odometerKm: odometerValue == null ? null : Number(odometerValue),
      });
      if (fillPatch) {
        const fillKey = `${vehicle.id}:${JSON.stringify(fillPatch)}`;
        if (fillKey !== lastFillKey.current) {
          lastFillKey.current = fillKey;
          try {
            const filled = await fetch(`/api/vehicles/${vehicle.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(fillPatch),
            });
            if (filled.ok && !cancelled) {
              await queryClient.invalidateQueries({ queryKey: getListVehiclesQueryKey() });
              await queryClient.invalidateQueries({ queryKey: getGetUpcomingMaintenanceQueryKey() });
            }
          } catch {
            lastFillKey.current = "";
          }
        }
      }

      const body = buildLiveTelemetryPayload(snapshot.liveValues, snapshot.liveReadings);
      if (!body) return;
      const persistBody = {
        ...body,
        odometerKm: odometerValue == null ? undefined : Number(odometerValue),
      };

      if (isBindingEnforcementEnabled()) {
        const last = await loadLastVerification();
        if (last?.result === "MISMATCH" || last?.result === "INCONCLUSIVE" || last?.result === "UNSUPPORTED") {
          return;
        }
      }

      try {
        const response = await fetch(`/api/diagnostics/live/${vehicle.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(persistBody),
        });

        if (!response.ok || cancelled) return;

        const liveFuel = persistBody.fuelLevelPct;
        if (liveFuel != null && Number.isFinite(Number(liveFuel))) {
          try {
            const fuelRes = await fetch(`/api/fuel?vehicleId=${encodeURIComponent(vehicle.id)}`);
            const fuelPayload = (await fuelRes.json().catch(() => null)) as { logs?: Array<Record<string, unknown>> } | null;
            const lastLog = fuelPayload?.logs?.[0] ?? null;
            if (!recentlyAutoLogged(lastLog)) {
            const detected = detectFuelFillFromLive({
              previousPct: lastFuelPct.current,
              currentPct: liveFuel,
              speedKmh: persistBody.speedKmh,
              tankLiters: tankLitersFromLastFullFill(lastLog),
              now: Date.now(),
              lastAutoFillAt: lastAutoFuelAt.current,
            });
            const autoBody = detected
              ? buildAutoFuelLogBody({
                  vehicleId: vehicle.id,
                  odometerKm: odometerValue == null ? vehicle.odometerKm : Number(odometerValue),
                  fill: detected,
                  lastLog,
                  fuelType: vehicle.fuelType || vehicle.fuel_type,
                })
              : null;
            if (autoBody) {
              const saved = await fetch("/api/fuel", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(autoBody),
              });
              if (saved.ok) {
                lastAutoFuelAt.current = Date.now();
                void presentTypedLockScreen("fuel_filled");
                await queryClient.invalidateQueries({ queryKey: ["fuel-logs"] });
                await queryClient.invalidateQueries({ queryKey: ["fuel-stats"] });
              }
            }
            }
          } catch {
            /* next live tick retries */
          }
          lastFuelPct.current = Number(liveFuel);
        }

        const alertTypes = liveAlertTypesFromTelemetry(persistBody);
        if ((persistBody.fuelLevelPct ?? 100) > 15) {
          seenAlerts.current.delete(`${vehicle.id}:fuel_low`);
        }
        if ((persistBody.coolantTemp ?? 0) < 105) {
          seenAlerts.current.delete(`${vehicle.id}:coolant_high`);
        }
        if ((persistBody.batteryV ?? 13) >= 12.2) {
          seenAlerts.current.delete(`${vehicle.id}:battery_low`);
        }
        for (const type of alertTypes) {
          const key = `${vehicle.id}:${type}`;
          if (seenAlerts.current.has(key)) continue;
          seenAlerts.current.add(key);
          void presentTypedLockScreen(type);
        }

        const cachedLogs = (queryClient.getQueryData(MAINTENANCE_LOGS_QUERY_KEY) as Array<Record<string, unknown>> | undefined) ?? [];
        const analysis = analyzeFromLatestSources({
          vehicleId: vehicle.id,
          logs: cachedLogs.filter((row) => String(row.vehicleId || row.vehicle_id || "") === String(vehicle.id)),
          live: {
            ...persistBody,
            odometerKm: odometerValue == null ? vehicle.odometerKm : Number(odometerValue),
            time: new Date().toISOString(),
          },
          lastReadingKm: vehicle.odometerKm,
          vehicleKm: vehicle.odometerKm,
        });
        for (const rec of [...analysis.overdue, ...analysis.upcoming]) {
          const type = rec.scheduleStatus === "overdue" ? "maintenance_overdue" : "maintenance_upcoming";
          const key = `${vehicle.id}:${type}:${rec.serviceType || rec.sourceKey || "na"}`;
          if (seenAlerts.current.has(key)) continue;
          seenAlerts.current.add(key);
          void presentTypedLockScreen(type);
        }

        await queryClient.invalidateQueries({
          queryKey: getGetLiveTelemetryQueryKey(vehicle.id),
        });
        await queryClient.invalidateQueries({
          queryKey: getGetAiRecommendationsQueryKey(vehicle.id),
        });
      } catch {
        // Keep polling; the next interval retries persistence.
      }
    };

    const timeout = setTimeout(() => {
      void persist();
    }, 400);
    const interval = setInterval(() => {
      void persist();
    }, PERSIST_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, [user, vehicleId, obd.state, obd.vehicleInfo?.status, queryClient]);
}
