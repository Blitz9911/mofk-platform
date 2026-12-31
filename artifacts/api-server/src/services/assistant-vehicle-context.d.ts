export function predictAssistantMaintenance(
  vehicle: Record<string, unknown>,
  logs?: Array<Record<string, unknown>>,
  now?: Date,
): Array<{
  serviceType: string;
  serviceTypeAr: string;
  scheduleStatus: string;
  nextDueKm: number | null;
  remainingKm: number | null;
  lastDoneKm: number | null;
  assumedBaseline: boolean;
}>;

export function formatAssistantVehicleContext(snapshot: {
  vehicles?: Array<Record<string, unknown>>;
}): string;
