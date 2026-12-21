"use client";

import { useQuery } from "@tanstack/react-query";
import { useMeRegistry } from "@/hooks/use-me-registry";
import { loadHomeKpiCards } from "@/lib/home-kpis";
import { useLocaleStore } from "@/stores/locale-store";
import { useShellStore } from "@/stores/shell-store";

export function useHomeKpis() {
  const { data: registry } = useMeRegistry();
  const selectedModuleId = useShellStore((s) => s.selectedModuleId);
  const locale = useLocaleStore((s) => s.locale);
  const keys = registry.modules.map((m) => m.key).sort().join(",");

  return useQuery({
    queryKey: ["home-kpis", keys, selectedModuleId, locale],
    queryFn: () =>
      loadHomeKpiCards(
        new Set(registry.modules.map((m) => m.key)),
        selectedModuleId,
        locale,
      ),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}
