/** Routes /dev accessibles uniquement hors production (ou opt-in explicite). */
export function devRoutesEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.AUTHORITY_ENABLE_DEV_ROUTES === "1"
  );
}
