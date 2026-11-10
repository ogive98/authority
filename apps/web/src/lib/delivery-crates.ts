export type CrateSheetStatus = "DRAFT" | "VALIDATED";
export type CrateSheetSource = "OPERATOR" | "PORTAL";

export type CratePrices = { small: number; large: number; currency: string };

export type FleetVehicleBrief = {
  id: string;
  code: string;
  plate: string;
  usualDriverLabel: string | null;
};

export type CrateSheet = {
  id: string;
  date: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  roundId: string | null;
  roundLabel: string | null;
  status: CrateSheetStatus;
  source: CrateSheetSource;
  smallDeposited: number;
  smallLoaded: number;
  largeDeposited: number;
  largeLoaded: number;
  kmDriven: number | null;
  fuelLiters: number | null;
  fuelAmount: number | null;
  vehicleId: string | null;
  vehiclePlate: string | null;
  fuelLogId: string | null;
  portalSubmittedAt: string | null;
  referenceDate: string | null;
  smallRefDeposited: number;
  largeRefDeposited: number;
  smallRefLoaded: number;
  largeRefLoaded: number;
  variance: {
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
  };
  missing: { small: number; large: number; value: number };
  notes: string | null;
  validatedAt: string | null;
  validatedByUserId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type CratePreviousRef = {
  date: string;
  smallLoaded: number;
  largeLoaded: number;
  smallDeposited: number;
  largeDeposited: number;
};

export type CrateBoardDriver = {
  employeeId: string | null;
  employeeName: string;
  employeeMatricule: string | null;
  roundId: string | null;
  roundLabel: string;
  roundStatus: "PLANNED" | "IN_PROGRESS" | "DONE" | null;
  defaultVehicleId: string | null;
  sheet: CrateSheet | null;
  previous: CratePreviousRef | null;
};

export type CrateBoard = {
  date: string;
  prices: CratePrices;
  drivers: CrateBoardDriver[];
  employees: Array<{ id: string; matricule: string; displayName: string }>;
  vehicles: FleetVehicleBrief[];
  summary: {
    driversExpected: number;
    driversCovered: number;
    driversPending: number;
    sheetsDraft: number;
    sheetsValidated: number;
    portalDrafts: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
    missingValue: number;
    kmDriven: number;
    fuelLiters: number;
    fuelAmount: number;
  };
};

export type CratePeriodRow = {
  key: string;
  from: string;
  to: string;
  sheets: number;
  smallDeposited: number;
  largeDeposited: number;
  smallLoaded: number;
  largeLoaded: number;
  varianceSheets: number;
  missingSmall: number;
  missingLarge: number;
  missingValue: number;
  kmDriven: number;
  fuelLiters: number;
  fuelAmount: number;
};

export type CrateFuelAggregate = {
  sheets: number;
  liters: number;
  amount: number;
  kmDriven: number;
  l100: number;
  costPerKm: number;
  pricePerLiter: number;
};

export type CrateFuelVehicleRow = CrateFuelAggregate & {
  vehicleId: string | null;
  plate: string;
};

export type CrateFuelDriverRow = CrateFuelAggregate & {
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
};

export type CrateFuelClientRow = {
  customerId: string;
  customerCode: string | null;
  customerName: string;
  orders: number;
  kmDriven: number;
  liters: number;
  amount: number;
};

export type CrateFuelBreakdown = CrateFuelAggregate & {
  byVehicle: CrateFuelVehicleRow[];
  byDriver: CrateFuelDriverRow[];
  byClient: CrateFuelClientRow[];
  daily: Array<{
    date: string;
    liters: number;
    amount: number;
    kmDriven: number;
  }>;
};

export type CrateMetrics = {
  generatedAt: string;
  days: number;
  prices: CratePrices;
  today: {
    date: string;
    sheets: number;
    validated: number;
    driversExpected: number;
    driversCovered: number;
    driversPending: number;
    portalDrafts: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
    missingValue: number;
    kmDriven: number;
    fuelLiters: number;
    fuelAmount: number;
  };
  totals: {
    sheets: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
    missingSmall: number;
    missingLarge: number;
    missingValue: number;
    kmDriven: number;
    fuelLiters: number;
    fuelAmount: number;
  };
  conformity: {
    conform: number;
    missing: number;
    excess: number;
    noReference: number;
  };
  formatSplit: {
    smallLoaded: number;
    largeLoaded: number;
    smallDeposited: number;
    largeDeposited: number;
  };
  series: CratePeriodRow[];
  periods: {
    days: CratePeriodRow[];
    weeks: CratePeriodRow[];
    months: CratePeriodRow[];
  };
  topDrivers: Array<{
    employeeId: string;
    employeeName: string;
    employeeMatricule: string;
    sheets: number;
    smallLoaded: number;
    largeLoaded: number;
    smallDeposited: number;
    largeDeposited: number;
    varianceSheets: number;
    missingValue: number;
    kmDriven: number;
    fuelLiters: number;
  }>;
  fuel: CrateFuelBreakdown;
  anomalies: Array<{
    id: string;
    date: string;
    employeeId: string;
    employeeName: string;
    smallVariance: number;
    largeVariance: number;
    missingValue: number;
  }>;
};

export type CrateDriverDetail = {
  driver: {
    id: string;
    displayName: string;
    matricule: string;
    status: string;
  };
  days: number;
  prices: CratePrices;
  today: CrateSheet | null;
  vehicles: FleetVehicleBrief[];
  defaultVehicleId: string | null;
  kpis: {
    sheets: number;
    validated: number;
    smallLoaded: number;
    largeLoaded: number;
    smallDeposited: number;
    largeDeposited: number;
    varianceSheets: number;
    missingSmall: number;
    missingLarge: number;
    missingValue: number;
    recoveryDue: number;
    kmDriven: number;
    fuelLiters: number;
    fuelAmount: number;
    avgKmPerSheet: number;
    l100: number;
    costPerKm: number;
    pricePerLiter: number;
  };
  history: CrateSheet[];
  fuelByVehicle: CrateFuelVehicleRow[];
  clients: CrateFuelClientRow[];
  consignes: Array<{
    id: string;
    date: string;
    customerId: string;
    customerName: string;
    customerCode: string | null;
    smallDelivered: number;
    smallReturned: number;
    largeDelivered: number;
    largeReturned: number;
    notes: string | null;
  }>;
};

export type CrateClientBalance = {
  customerId: string;
  customerCode: string | null;
  customerName: string;
  smallBalance: number;
  largeBalance: number;
  lastEntryDate: string | null;
};

export type CrateClientEntry = {
  id: string;
  date: string;
  customerId: string;
  employeeId: string | null;
  employeeName: string | null;
  smallDelivered: number;
  smallReturned: number;
  largeDelivered: number;
  largeReturned: number;
  notes: string | null;
  createdAt: string;
};

export const CRATE_SHEET_STATUS_LABELS: Record<CrateSheetStatus, string> = {
  DRAFT: "Brouillon",
  VALIDATED: "Validée",
};

type ApiFail = { ok: false; status: number; code?: string; message: string };

async function parseFail(res: Response): Promise<ApiFail> {
  const body = (await res.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
  };
  return {
    ok: false,
    status: res.status,
    code: body.code,
    message: body.message ?? `HTTP ${res.status}`,
  };
}

export async function fetchCrateBoard(
  date?: string,
): Promise<{ ok: true; data: CrateBoard } | ApiFail> {
  try {
    const qs = date?.trim() ? `?date=${encodeURIComponent(date.trim())}` : "";
    const res = await fetch(`/api/v1/delivery/crates/board${qs}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as CrateBoard };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchCrateHistory(opts?: {
  q?: string;
  status?: CrateSheetStatus | "";
  from?: string;
  to?: string;
  limit?: number;
}): Promise<
  { ok: true; data: { items: CrateSheet[]; nextCursor: string | null } } | ApiFail
> {
  try {
    const params = new URLSearchParams();
    if (opts?.q?.trim()) params.set("q", opts.q.trim());
    if (opts?.status) params.set("status", opts.status);
    if (opts?.from?.trim()) params.set("from", opts.from.trim());
    if (opts?.to?.trim()) params.set("to", opts.to.trim());
    if (opts?.limit) params.set("limit", String(opts.limit));
    const qs = params.toString();
    const res = await fetch(
      `/api/v1/delivery/crates/history${qs ? `?${qs}` : ""}`,
      {
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    if (!res.ok) return parseFail(res);
    return {
      ok: true,
      data: (await res.json()) as {
        items: CrateSheet[];
        nextCursor: string | null;
      },
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchCrateMetrics(
  days?: number,
): Promise<{ ok: true; data: CrateMetrics } | ApiFail> {
  try {
    const qs = days ? `?days=${days}` : "";
    const res = await fetch(`/api/v1/delivery/crates/metrics${qs}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as CrateMetrics };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchCrateClients(q?: string): Promise<
  | {
      ok: true;
      data: {
        items: CrateClientBalance[];
        totals: { small: number; large: number };
      };
    }
  | ApiFail
> {
  try {
    const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    const res = await fetch(`/api/v1/delivery/crates/clients${qs}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseFail(res);
    return {
      ok: true,
      data: (await res.json()) as {
        items: CrateClientBalance[];
        totals: { small: number; large: number };
      },
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchCrateClientDetail(customerId: string): Promise<
  | {
      ok: true;
      data: {
        customer: { id: string; code: string | null; name: string };
        balance: { small: number; large: number };
        items: CrateClientEntry[];
      };
    }
  | ApiFail
> {
  try {
    const res = await fetch(
      `/api/v1/delivery/crates/clients/${encodeURIComponent(customerId)}`,
      {
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    if (!res.ok) return parseFail(res);
    return {
      ok: true,
      data: (await res.json()) as {
        customer: { id: string; code: string | null; name: string };
        balance: { small: number; large: number };
        items: CrateClientEntry[];
      },
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function fetchCrateDriver(
  employeeId: string,
  days?: number,
): Promise<{ ok: true; data: CrateDriverDetail } | ApiFail> {
  try {
    const qs = days ? `?days=${days}` : "";
    const res = await fetch(
      `/api/v1/delivery/crates/drivers/${encodeURIComponent(employeeId)}${qs}`,
      {
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as CrateDriverDetail };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function upsertCrateSheet(body: {
  date: string;
  employeeId: string;
  roundId?: string;
  smallDeposited: number;
  smallLoaded: number;
  largeDeposited: number;
  largeLoaded: number;
  vehicleId?: string | null;
  kmDriven?: number;
  fuelLiters?: number;
  fuelAmount?: number;
  notes?: string;
}): Promise<{ ok: true; data: CrateSheet } | ApiFail> {
  try {
    const res = await fetch("/api/v1/delivery/crates/sheets", {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as CrateSheet };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function validateCrateSheet(
  id: string,
): Promise<{ ok: true; data: CrateSheet } | ApiFail> {
  try {
    const res = await fetch(
      `/api/v1/delivery/crates/sheets/${encodeURIComponent(id)}/validate`,
      {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) return parseFail(res);
    return { ok: true, data: (await res.json()) as CrateSheet };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function deleteCrateSheet(
  id: string,
): Promise<{ ok: true } | ApiFail> {
  try {
    const res = await fetch(
      `/api/v1/delivery/crates/sheets/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) return parseFail(res);
    return { ok: true };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function createCrateClientEntry(body: {
  date: string;
  customerId: string;
  employeeId?: string;
  smallDelivered: number;
  smallReturned: number;
  largeDelivered: number;
  largeReturned: number;
  notes?: string;
}): Promise<
  | {
      ok: true;
      data: {
        entry: CrateClientEntry;
        balance: { small: number; large: number };
      };
    }
  | ApiFail
> {
  try {
    const res = await fetch("/api/v1/delivery/crates/clients/entries", {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) return parseFail(res);
    return {
      ok: true,
      data: (await res.json()) as {
        entry: CrateClientEntry;
        balance: { small: number; large: number };
      },
    };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export async function deleteCrateClientEntry(
  id: string,
): Promise<{ ok: true } | ApiFail> {
  try {
    const res = await fetch(
      `/api/v1/delivery/crates/clients/entries/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) return parseFail(res);
    return { ok: true };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}
