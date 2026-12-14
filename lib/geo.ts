/**
 * Pure geo/time helpers shared by server actions and client components.
 */

const EARTH_RADIUS_M = 6371008.8;

/** Great-circle distance in metres between two WGS84 points. */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

/** Extracts and normalises a UK postcode ("SW1A 1AA") from free text. */
export function extractUkPostcode(text: string): string | null {
  const m = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i.exec(text);
  return m ? `${m[1].toUpperCase()} ${m[2].toUpperCase()}` : null;
}

/**
 * Geofence check tolerant of GPS error: the reported accuracy (capped at the
 * radius itself) is subtracted from the distance before comparing, so a poor
 * fix while standing at the property still verifies.
 */
export function isWithinFence(
  distanceM: number,
  accuracyM: number | null | undefined,
  radiusM: number,
): boolean {
  const slack = Math.min(accuracyM ?? 0, radiusM);
  return Math.max(0, distanceM - slack) <= radiusM;
}

/** "1h 23m" (or "12m") — for tables and summaries. */
export function formatDuration(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** "1:23:45" — for the live on-site timer. */
export function formatTimer(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${h}:${pad(m)}:${pad(sec)}`;
}
