import type { IntentActionsPreview, XAction, XPaymentMethod } from "./types";

export type ActionDefaults = {
  autoActions?: readonly XAction[];
  defaultPaymentMethod?: XPaymentMethod | null;
};

/** Pre-checks personal defaults on top of a fresh preview. Never executes anything. */
export function applyActionDefaults(
  value: Pick<IntentActionsPreview, "actions" | "selectedActions">,
  defaults: ActionDefaults,
): { actions: XAction[]; paymentMethod: XPaymentMethod | undefined } {
  const available = new Set(value.actions.map((action) => action.id));
  const next = value.selectedActions.filter((id) => available.has(id));
  for (const id of defaults.autoActions ?? []) {
    if (!available.has(id) || next.includes(id)) continue;
    next.push(id);
    const graph = value.actions.find((action) => action.id === id);
    for (const dependency of graph?.dependencies ?? []) {
      if (available.has(dependency) && !next.includes(dependency))
        next.push(dependency);
    }
  }
  const paymentMethod = next.includes("transfer_order")
    ? "transfer"
    : next.includes("record_payment")
      ? (defaults.defaultPaymentMethod ?? undefined)
      : undefined;
  return { actions: next, paymentMethod };
}
