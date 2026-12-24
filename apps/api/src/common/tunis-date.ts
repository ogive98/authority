const TUNIS_TZ = 'Africa/Tunis';
const DAY_MS = 24 * 60 * 60 * 1000;

const tunisFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TUNIS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function tunisParts(value: Date) {
  const parts = tunisFormatter.formatToParts(value);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  let hour = get('hour');
  if (hour === '24') hour = '00';
  return {
    year: get('year').padStart(4, '0'),
    month: get('month'),
    day: get('day'),
    hour,
    minute: get('minute'),
    second: get('second'),
  };
}

/** Date calendaire YYYY-MM-DD dans le fuseau Africa/Tunis. */
export function tunisDateIso(
  value: Date | string | number = new Date(),
): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const p = tunisParts(d);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Décalage local Tunis (ms, positif vers l'est) à un instant UTC donné. */
function tunisOffsetMs(utcMs: number): number {
  const p = tunisParts(new Date(utcMs));
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Instant UTC de 00:00:00.000 heure de Tunis pour une date (YYYY-MM-DD ou Date). */
export function tunisDayStartUtc(value: string | Date): Date {
  const iso =
    typeof value === 'string' ? value.slice(0, 10) : tunisDateIso(value);
  const [y, m, d] = iso.split('-').map(Number);
  const target = Date.UTC(y, (m ?? 1) - 1, d ?? 1);
  let start = target - tunisOffsetMs(target);
  start = target - tunisOffsetMs(start);
  return new Date(start);
}

/** Instant UTC de 23:59:59.999 heure de Tunis pour une date (YYYY-MM-DD ou Date). */
export function tunisDayEndUtc(value: string | Date): Date {
  return new Date(tunisDayStartUtc(value).getTime() + DAY_MS - 1);
}
