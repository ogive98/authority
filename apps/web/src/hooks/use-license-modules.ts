"use client";

import { useQuery } from "@tanstack/react-query";
import {
  fetchLicenseModuleKeys,
  type LicenseModuleKeys,
} from "@/lib/license-modules";

/**
 * Licensed module keys from `/api/v1/license/status`.
 * `moduleKeys` is `null` while loading or on error; `settled` tells the two
 * loading/error states apart from the pending one.
 */
export function useLicenseModuleKeys(): {
  moduleKeys: LicenseModuleKeys | null;
  settled: boolean;
} {
  const query = useQuery({
    queryKey: ["license-module-keys"],
    queryFn: fetchLicenseModuleKeys,
    staleTime: 300_000,
    retry: false,
  });
  return {
    moduleKeys: query.data ?? null,
    settled: query.status !== "pending",
  };
}
