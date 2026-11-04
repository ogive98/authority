export type FleetVehicleStatus =
  | "ACTIVE"
  | "MAINTENANCE"
  | "OUT"
  | "ARCHIVED";

export type FleetLogKind =
  | "ODOMETER"
  | "OIL_CHANGE"
  | "TIRES"
  | "FUEL"
  | "OTHER";

export const FLEET_VEHICLE_STATUS_LABELS: Record<FleetVehicleStatus, string> = {
  ACTIVE: "Actif",
  MAINTENANCE: "En atelier",
  OUT: "Hors service",
  ARCHIVED: "Archivé",
};

export const FLEET_LOG_KIND_LABELS: Record<FleetLogKind, string> = {
  ODOMETER: "Kilométrage",
  OIL_CHANGE: "Vidange",
  TIRES: "Pneus",
  FUEL: "Carburant",
  OTHER: "Autre",
};

export type FleetFuelFillType = "FULL" | "PARTIAL";

export type FleetFuelType = "DIESEL" | "GASOLINE";

export const FLEET_FUEL_TYPE_LABELS: Record<FleetFuelType, string> = {
  DIESEL: "Diesel",
  GASOLINE: "Essence",
};

export type FleetCalibrationPoint = { percent: number; liters: number };

export type FleetVehicle = {
  id: string;
  companyId: string;
  code: string;
  plate: string;
  capacityKg: string | null;
  cold: boolean;
  odometerKm: string | null;
  tankCapacityL: string | null;
  consumptionRefL100: string | null;
  fuelType: FleetFuelType | null;
  gaugeCalibration: FleetCalibrationPoint[] | null;
  reeferConsumptionLh: string | null;
  reeferHoursPerDay: string | null;
  fuelAlertThresholdPct: number | null;
  usualDriverLabel: string | null;
  nextServiceKm: string | null;
  nextServiceAt: string | null;
  serviceDue: boolean;
  status: FleetVehicleStatus;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type FleetReading = {
  id: string;
  companyId: string;
  vehicleId: string;
  readOn: string;
  odometerKm: string;
  gaugePercent: number;
  litersInTank: string | null;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FleetFuelAlertCode =
  | "OVER_CONSUMPTION"
  | "LOW_AUTONOMY"
  | "MISSING_READING"
  | "UNLOGGED_FILL"
  | "LITERS_OVER_TANK"
  | "GAUGE_MISMATCH"
  | "ODOMETER_REGRESSION"
  | "MISSING_TANK_CAPACITY";

export type FleetFuelAlert = {
  code: FleetFuelAlertCode;
  tone: "warning" | "danger";
  date: string | null;
  actualL100?: number;
  referenceL100?: number;
  thresholdPct?: number;
  days?: number;
  liters?: number;
  tankCapacityL?: number;
  autonomyKm?: number;
  gaugePercent?: number;
  odometerKm?: number;
};

export type FleetFuelStats = {
  available: boolean;
  reliable: boolean;
  from: string;
  to: string;
  reference: {
    baseL100: number | null;
    reeferL100: number | null;
    totalL100: number | null;
    thresholdPct: number;
  };
  latest: {
    readOn: string | null;
    odometerKm: number | null;
    gaugePercent: number | null;
    litersInTank: number | null;
    autonomyKm: number | null;
    daysSinceReading: number | null;
  };
  kpis: {
    consumptionL100: number | null;
    variancePct: number | null;
    distanceKm: number;
    litersConsumed: number;
    litersPurchased: number;
    amountTnd: number;
    costPer100Km: number | null;
    pricePerLiter: number | null;
    fills: number;
    fullFills: number;
    partialFills: number;
  };
  window: {
    startReadOn: string;
    endReadOn: string;
    distanceKm: number;
    days: number;
    litersAdded: number;
    amountTnd: number;
    litersConsumed: number;
    consumptionL100: number | null;
  } | null;
  series: Array<{
    date: string;
    consumptionL100: number | null;
    gaugePercent: number;
    odometerKm: number;
    litersInTank: number | null;
  }>;
  months: Array<{
    month: string;
    liters: number;
    amountTnd: number;
    distanceKm: number;
    consumptionL100: number | null;
  }>;
  fills: Array<{
    occurredAt: string;
    liters: number;
    amountTnd: number | null;
    odometerKm: number | null;
    fillType: FleetFuelFillType | null;
    distanceKm: number | null;
    consumptionL100: number | null;
    pricePerLiter: number | null;
  }>;
  alerts: FleetFuelAlert[];
};

export type FleetDailyReadingItem = {
  vehicle: FleetVehicle;
  reading: FleetReading | null;
};

export type FleetFuelOverview = {
  readOn: string;
  kpis: {
    vehicles: number;
    distanceKm: number;
    litersConsumed: number;
    litersPurchased: number;
    amountTnd: number;
    consumptionL100: number | null;
    alerts: number;
    overConsumption: number;
    missing: number;
  };
  items: Array<{
    vehicle: FleetVehicle;
    reading: FleetReading | null;
    stats: FleetFuelStats;
  }>;
};

export type FleetVehicleLog = {
  id: string;
  companyId: string;
  vehicleId: string;
  kind: FleetLogKind;
  fuelFillType: FleetFuelFillType | null;
  occurredAt: string;
  odometerKm: string | null;
  liters: string | null;
  amountTnd: string | null;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type FleetAssignment = {
  id: string;
  companyId: string;
  roundId: string;
  vehicleId: string;
  driverLabel: string;
  payloadKg: string | null;
  notes: string | null;
  assignedAt: string;
  cancelledAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  vehicle?: {
    id: string;
    code: string;
    plate: string;
    cold: boolean;
    capacityKg: string | null;
    status: FleetVehicleStatus;
  };
  round?: {
    id: string;
    date: string;
    driverLabel: string;
    status: string;
  };
};

export type FleetAssignHints = {
  roundId: string;
  requiresCold: boolean;
  perishableProductCount: number;
};

type ApiFail = { ok: false; status: number; message: string; code?: string };

async function parseFail(res: Response): Promise<ApiFail> {
  let message = res.statusText || "Erreur";
  let code: string | undefined;
  try {
    const body = (await res.json()) as {
      message?: string | string[];
      code?: string;
    };
    if (Array.isArray(body.message)) message = body.message.join(", ");
    else if (typeof body.message === "string") message = body.message;
    if (typeof body.code === "string") code = body.code;
  } catch {
    /* ignore */
  }
  return { ok: false, status: res.status, message, code };
}

export async function fetchVehicles(opts?: {
  q?: string;
  status?: FleetVehicleStatus | "";
}): Promise<{ ok: true; data: { items: FleetVehicle[] } } | ApiFail> {
  const sp = new URLSearchParams();
  if (opts?.q?.trim()) sp.set("q", opts.q.trim());
  if (opts?.status) sp.set("status", opts.status);
  const qs = sp.toString();
  const res = await fetch(`/api/v1/fleet/vehicles${qs ? `?${qs}` : ""}`, {
    credentials: "include",
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as { items: FleetVehicle[] },
  };
}

export async function fetchVehicle(
  id: string,
): Promise<{ ok: true; data: FleetVehicle } | ApiFail> {
  const res = await fetch(`/api/v1/fleet/vehicles/${id}`, {
    credentials: "include",
  });
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as FleetVehicle };
}

export async function createVehicle(body: {
  code: string;
  plate: string;
  capacityKg?: number;
  cold?: boolean;
  odometerKm?: number;
  tankCapacityL?: number;
  consumptionRefL100?: number;
  fuelType?: FleetFuelType;
  gaugeCalibration?: FleetCalibrationPoint[];
  reeferConsumptionLh?: number;
  reeferHoursPerDay?: number;
  fuelAlertThresholdPct?: number;
  usualDriverLabel?: string;
  notes?: string;
}): Promise<{ ok: true; data: FleetVehicle } | ApiFail> {
  const res = await fetch("/api/v1/fleet/vehicles", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as FleetVehicle };
}

export async function updateVehicle(
  id: string,
  body: {
    version: number;
    plate?: string;
    capacityKg?: number | null;
    cold?: boolean;
    odometerKm?: number | null;
    tankCapacityL?: number | null;
    consumptionRefL100?: number | null;
    fuelType?: FleetFuelType | null;
    gaugeCalibration?: FleetCalibrationPoint[] | null;
    reeferConsumptionLh?: number | null;
    reeferHoursPerDay?: number | null;
    fuelAlertThresholdPct?: number | null;
    usualDriverLabel?: string | null;
    nextServiceKm?: number | null;
    nextServiceAt?: string | null;
    notes?: string | null;
    status?: FleetVehicleStatus;
  },
): Promise<{ ok: true; data: FleetVehicle } | ApiFail> {
  const res = await fetch(`/api/v1/fleet/vehicles/${id}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as FleetVehicle };
}

export async function fetchVehicleLogs(
  vehicleId: string,
  opts?: { limit?: number; cursor?: string },
): Promise<
  | { ok: true; data: { items: FleetVehicleLog[]; nextCursor: string | null } }
  | ApiFail
> {
  const sp = new URLSearchParams();
  if (opts?.limit !== undefined) sp.set("limit", String(opts.limit));
  if (opts?.cursor) sp.set("cursor", opts.cursor);
  const qs = sp.toString();
  const res = await fetch(`/api/v1/fleet/vehicles/${vehicleId}/logs${qs ? `?${qs}` : ""}`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as { items: FleetVehicleLog[]; nextCursor: string | null },
  };
}

export async function createVehicleLog(
  vehicleId: string,
  body: {
    kind: FleetLogKind;
    fuelFillType?: FleetFuelFillType;
    occurredAt: string;
    odometerKm?: number;
    liters?: number;
    amountTnd?: number;
    fuelStation?: string;
    fuelCardId?: string;
    vatRatePct?: number;
    notes?: string;
  },
): Promise<
  | { ok: true; data: { log: FleetVehicleLog; vehicle: FleetVehicle } }
  | ApiFail
> {
  const res = await fetch(`/api/v1/fleet/vehicles/${vehicleId}/logs`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as {
      log: FleetVehicleLog;
      vehicle: FleetVehicle;
    },
  };
}

export async function fetchDailyReadings(
  readOn?: string,
): Promise<
  { ok: true; data: { readOn: string; items: FleetDailyReadingItem[] } } | ApiFail
> {
  const sp = new URLSearchParams();
  if (readOn) sp.set("readOn", readOn);
  const qs = sp.toString();
  const res = await fetch(`/api/v1/fleet/readings${qs ? `?${qs}` : ""}`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as {
      readOn: string;
      items: FleetDailyReadingItem[];
    },
  };
}

export async function saveDailyReadings(body: {
  readOn: string;
  items: Array<{
    vehicleId: string;
    odometerKm: number;
    gaugePercent: number;
    litersInTank?: number;
  }>;
}): Promise<
  | {
      ok: true;
      data: {
        readOn: string;
        items: Array<{
          vehicleId: string;
          reading: FleetReading;
          created: boolean;
        }>;
      };
    }
  | ApiFail
> {
  const res = await fetch("/api/v1/fleet/readings", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as {
      readOn: string;
      items: Array<{
        vehicleId: string;
        reading: FleetReading;
        created: boolean;
      }>;
    },
  };
}

export async function fetchVehicleReadings(
  vehicleId: string,
  opts?: { from?: string; to?: string; limit?: number },
): Promise<{ ok: true; data: { items: FleetReading[] } } | ApiFail> {
  const sp = new URLSearchParams();
  if (opts?.from) sp.set("from", opts.from);
  if (opts?.to) sp.set("to", opts.to);
  if (opts?.limit !== undefined) sp.set("limit", String(opts.limit));
  const qs = sp.toString();
  const res = await fetch(
    `/api/v1/fleet/vehicles/${vehicleId}/readings${qs ? `?${qs}` : ""}`,
    { credentials: "include", cache: "no-store" },
  );
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as { items: FleetReading[] } };
}

export async function fetchVehicleFuelStats(
  vehicleId: string,
  opts?: { from?: string; to?: string },
): Promise<
  { ok: true; data: { vehicle: FleetVehicle; stats: FleetFuelStats } } | ApiFail
> {
  const sp = new URLSearchParams();
  if (opts?.from) sp.set("from", opts.from);
  if (opts?.to) sp.set("to", opts.to);
  const qs = sp.toString();
  const res = await fetch(
    `/api/v1/fleet/vehicles/${vehicleId}/fuel-stats${qs ? `?${qs}` : ""}`,
    { credentials: "include", cache: "no-store" },
  );
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as {
      vehicle: FleetVehicle;
      stats: FleetFuelStats;
    },
  };
}

export async function fetchFuelOverview(
  readOn?: string,
): Promise<{ ok: true; data: FleetFuelOverview } | ApiFail> {
  const sp = new URLSearchParams();
  if (readOn) sp.set("readOn", readOn);
  const qs = sp.toString();
  const res = await fetch(`/api/v1/fleet/fuel-overview${qs ? `?${qs}` : ""}`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as FleetFuelOverview };
}

export async function fetchAssignments(opts?: {
  roundId?: string;
  vehicleId?: string;
  includeCancelled?: boolean;
  limit?: number;
  cursor?: string;
}): Promise<
  | { ok: true; data: { items: FleetAssignment[]; nextCursor: string | null } }
  | ApiFail
> {
  const sp = new URLSearchParams();
  if (opts?.roundId) sp.set("roundId", opts.roundId);
  if (opts?.vehicleId) sp.set("vehicleId", opts.vehicleId);
  if (opts?.includeCancelled) sp.set("includeCancelled", "1");
  if (opts?.limit !== undefined) sp.set("limit", String(opts.limit));
  if (opts?.cursor) sp.set("cursor", opts.cursor);
  const qs = sp.toString();
  const res = await fetch(`/api/v1/fleet/assignments${qs ? `?${qs}` : ""}`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as { items: FleetAssignment[]; nextCursor: string | null },
  };
}

export async function fetchAssignHints(
  roundId: string,
): Promise<{ ok: true; data: FleetAssignHints } | ApiFail> {
  const res = await fetch(`/api/v1/fleet/rounds/${roundId}/assign-hints`, {
    credentials: "include",
  });
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as FleetAssignHints };
}

export async function createAssignment(body: {
  roundId: string;
  vehicleId: string;
  driverLabel: string;
  payloadKg?: number;
  notes?: string;
}): Promise<{ ok: true; data: FleetAssignment } | ApiFail> {
  const res = await fetch("/api/v1/fleet/assignments", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as FleetAssignment };
}

export async function cancelAssignment(
  id: string,
): Promise<{ ok: true; data: FleetAssignment } | ApiFail> {
  const res = await fetch(`/api/v1/fleet/assignments/${id}/cancel`, {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as FleetAssignment };
}

export async function copyAssignmentDriver(
  id: string,
): Promise<
  | {
      ok: true;
      data: { assignment: FleetAssignment; roundDriverLabel: string };
    }
  | ApiFail
> {
  const res = await fetch(`/api/v1/fleet/assignments/${id}/copy-driver`, {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as {
      assignment: FleetAssignment;
      roundDriverLabel: string;
    },
  };
}

export type FleetFuelCardStatus = "ACTIVE" | "BLOCKED" | "ARCHIVED";

export const FLEET_FUEL_CARD_STATUS_LABELS: Record<
  FleetFuelCardStatus,
  string
> = {
  ACTIVE: "Active",
  BLOCKED: "Bloquée",
  ARCHIVED: "Archivée",
};

export type FleetFuelCardHolder = {
  employeeId: string;
  employeeName: string;
  employeeMatricule: string | null;
  assignedAt: string;
};

export type FleetFuelCard = {
  id: string;
  companyId: string;
  label: string;
  provider: string | null;
  last4: string;
  status: FleetFuelCardStatus;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  holder: FleetFuelCardHolder | null;
};

export type FleetFuelCardAssignment = {
  id: string;
  companyId: string;
  cardId: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string | null;
  assignedAt: string;
  releasedAt: string | null;
  assignedByUserId: string;
  releasedByUserId: string | null;
};

export type FleetFuelCardUsage = {
  cardId: string;
  fills: number;
  liters: number;
  amountTnd: number;
};

export type FleetFuelCardsOverview = {
  from: string;
  to: string;
  totals: { fills: number; liters: number; amountTnd: number };
  cards: Array<FleetFuelCard & { usage: FleetFuelCardUsage }>;
  byDriver: Array<{
    employeeId: string | null;
    employeeName: string;
    employeeMatricule: string | null;
    fills: number;
    liters: number;
    amountTnd: number;
  }>;
};

export async function fetchFuelCards(opts?: {
  q?: string;
  status?: FleetFuelCardStatus | "";
}): Promise<{ ok: true; data: { items: FleetFuelCard[] } } | ApiFail> {
  const sp = new URLSearchParams();
  if (opts?.q?.trim()) sp.set("q", opts.q.trim());
  if (opts?.status) sp.set("status", opts.status);
  const qs = sp.toString();
  const res = await fetch(`/api/v1/fleet/fuel-cards${qs ? `?${qs}` : ""}`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as { items: FleetFuelCard[] },
  };
}

export async function fetchFuelCardsOverview(opts?: {
  from?: string;
  to?: string;
}): Promise<{ ok: true; data: FleetFuelCardsOverview } | ApiFail> {
  const sp = new URLSearchParams();
  if (opts?.from) sp.set("from", opts.from);
  if (opts?.to) sp.set("to", opts.to);
  const qs = sp.toString();
  const res = await fetch(
    `/api/v1/fleet/fuel-cards/overview${qs ? `?${qs}` : ""}`,
    { credentials: "include", cache: "no-store" },
  );
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as FleetFuelCardsOverview,
  };
}

export async function createFuelCard(body: {
  label: string;
  provider?: string;
  last4: string;
  notes?: string;
}): Promise<{ ok: true; data: FleetFuelCard } | ApiFail> {
  const res = await fetch("/api/v1/fleet/fuel-cards", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as FleetFuelCard };
}

export async function updateFuelCard(
  id: string,
  body: {
    label?: string;
    provider?: string;
    status?: FleetFuelCardStatus;
    notes?: string;
  },
): Promise<{ ok: true; data: FleetFuelCard } | ApiFail> {
  const res = await fetch(`/api/v1/fleet/fuel-cards/${id}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return parseFail(res);
  return { ok: true, data: (await res.json()) as FleetFuelCard };
}

export async function fetchFuelCardAssignments(
  cardId: string,
): Promise<{ ok: true; data: { items: FleetFuelCardAssignment[] } } | ApiFail> {
  const res = await fetch(`/api/v1/fleet/fuel-cards/${cardId}/assignments`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as { items: FleetFuelCardAssignment[] },
  };
}

export async function assignFuelCard(
  cardId: string,
  body: { employeeId: string },
): Promise<{ ok: true; data: FleetFuelCardAssignment } | ApiFail> {
  const res = await fetch(`/api/v1/fleet/fuel-cards/${cardId}/assign`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as FleetFuelCardAssignment,
  };
}

export async function releaseFuelCard(
  cardId: string,
): Promise<{ ok: true; data: { released: number } } | ApiFail> {
  const res = await fetch(`/api/v1/fleet/fuel-cards/${cardId}/release`, {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) return parseFail(res);
  return {
    ok: true,
    data: (await res.json()) as { released: number },
  };
}

// Employee/vehicle custody is independent from round assignments above.
export type FleetDriverEmployee = {
  id: string;
  displayName: string;
  matricule: string;
  status: string;
};

export type FleetDriverVehicle = Pick<
  FleetVehicle,
  "id" | "code" | "plate" | "status" | "version"
> & {
  currentDriver: {
    employeeId: string;
    employeeName: string;
    employeeMatricule: string;
  } | null;
};

export type FleetDriverAssignment = {
  id: string;
  vehicleId: string;
  employeeId: string;
  /** Historical identity snapshots; employee contains the current identity. */
  employeeName: string;
  employeeMatricule: string;
  assignedAt: string;
  releasedAt: string | null;
  assignedByUserId: string;
  releasedByUserId: string | null;
  vehicle: Omit<FleetDriverVehicle, "currentDriver">;
  employee: FleetDriverEmployee;
};

export type FleetDriverPage<T> = { items: T[]; nextCursor: string | null };
export type FleetDriverScope =
  | { vehicleId: string; employeeId?: never }
  | { employeeId: string; vehicleId?: never };

export class FleetDriverRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "FleetDriverRequestError";
  }
}

async function driverRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1/fleet/${path}`, {
      ...init,
      credentials: "include",
      cache: "no-store",
    });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new FleetDriverRequestError("Connexion interrompue. Rechargez l’état avant de confirmer.", 0);
  }
  if (!res.ok) {
    const failure = await parseFail(res);
    throw new FleetDriverRequestError(failure.message, failure.status, failure.code);
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new FleetDriverRequestError("Réponse serveur invalide. Rechargez l’état.", res.status);
  }
}

async function driverPage<T>(
  path: string,
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<FleetDriverPage<T>> {
  const page = await driverRequest<FleetDriverPage<T>>(`${path}?${params}`, { signal });
  if (
    !page || !Array.isArray(page.items) ||
    (page.nextCursor !== null && (
      typeof page.nextCursor !== "string" ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(page.nextCursor) ||
      page.nextCursor === params.get("cursor") || page.items.length === 0
    ))
  ) {
    throw new FleetDriverRequestError("Pagination incohérente. Rechargez la liste.", 200);
  }
  return page;
}

export function fetchFleetDrivers(opts: { q?: string; cursor?: string; signal?: AbortSignal } = {}) {
  const params = new URLSearchParams({ limit: "50" });
  if (opts.q?.trim()) params.set("q", opts.q.trim());
  if (opts.cursor) params.set("cursor", opts.cursor);
  return driverPage<FleetDriverEmployee>("drivers", params, opts.signal);
}

export function fetchFleetDriverVehicles(opts: {
  q?: string;
  id?: string;
  cursor?: string;
  signal?: AbortSignal;
} = {}) {
  const params = new URLSearchParams({ limit: "50" });
  if (opts.q?.trim()) params.set("q", opts.q.trim());
  if (opts.id) params.set("id", opts.id);
  if (opts.cursor) params.set("cursor", opts.cursor);
  return driverPage<FleetDriverVehicle>("driver-vehicles", params, opts.signal);
}

export function fetchFleetDriverAssignments(
  scope: FleetDriverScope,
  opts: { currentOnly?: boolean; cursor?: string; signal?: AbortSignal } = {},
) {
  if (Boolean(scope.vehicleId) === Boolean(scope.employeeId)) {
    throw new FleetDriverRequestError("Sélectionnez un véhicule ou un salarié, pas les deux.", 400);
  }
  const params = new URLSearchParams({ limit: "20" });
  if (scope.vehicleId) params.set("vehicleId", scope.vehicleId);
  if (scope.employeeId) params.set("employeeId", scope.employeeId);
  if (opts.currentOnly) params.set("currentOnly", "1");
  if (opts.cursor) params.set("cursor", opts.cursor);
  return driverPage<FleetDriverAssignment>("driver-assignments", params, opts.signal);
}

export function updateFleetVehicleDriver(
  vehicleId: string,
  body: { version: number; employeeId: string | null },
): Promise<{ vehicle: FleetDriverVehicle; assignment: FleetDriverAssignment | null }> {
  return driverRequest(`vehicles/${encodeURIComponent(vehicleId)}/driver`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
