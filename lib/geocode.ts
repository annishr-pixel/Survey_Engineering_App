import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { leads, type Lead } from "@/lib/db/schema";
import { extractUkPostcode } from "@/lib/geo";
import { logEvent } from "@/lib/logger";

const FAILURE_RETRY_MS = 6 * 60 * 60 * 1000; // don't hammer providers after a failure

type Coords = { lat: number; lng: number };

/**
 * Returns the geocoded site location for a lead, resolving and caching it on
 * the leads row the first time. Returns null when the address can't be
 * geocoded (clock-ins then record as "unverified").
 */
export async function ensureLeadGeocoded(lead: Lead): Promise<Coords | null> {
  if (lead.lat != null && lead.lng != null) return { lat: lead.lat, lng: lead.lng };

  // Recent failure cached — don't retry on every page view.
  if (
    lead.geocodedAt &&
    lead.lat == null &&
    Date.now() - new Date(lead.geocodedAt).getTime() < FAILURE_RETRY_MS
  ) {
    return null;
  }

  const address = lead.address?.trim();
  if (!address) {
    await persist(lead.id, null, "failed");
    await logEvent("warn", "geofence.geocode.failed", {
      jobId: lead.jobId,
      reason: "no address on lead",
    });
    return null;
  }

  // 1) UK postcode → postcodes.io (free, no key, exact-enough centroid).
  const postcode = extractUkPostcode(address);
  if (postcode) {
    const coords = await tryPostcodesIo(postcode);
    if (coords) {
      await persist(lead.id, coords, "postcodes.io");
      await logEvent("info", "geofence.geocode.success", {
        jobId: lead.jobId,
        source: "postcodes.io",
        postcode,
        ...coords,
      });
      return coords;
    }
  }

  // 2) Fallback: full-address search via Nominatim (OpenStreetMap).
  const coords = await tryNominatim(address);
  if (coords) {
    await persist(lead.id, coords, "nominatim");
    await logEvent("info", "geofence.geocode.success", {
      jobId: lead.jobId,
      source: "nominatim",
      ...coords,
    });
    return coords;
  }

  await persist(lead.id, null, "failed");
  await logEvent("warn", "geofence.geocode.failed", { jobId: lead.jobId, address });
  return null;
}

async function persist(leadId: string, coords: Coords | null, source: string) {
  try {
    await db
      .update(leads)
      .set({
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        geocodedAt: new Date(),
        geocodeSource: source,
      })
      .where(eq(leads.id, leadId));
  } catch {
    // Caching failure is non-fatal; next view retries.
  }
}

async function tryPostcodesIo(postcode: string): Promise<Coords | null> {
  try {
    const res = await fetch(
      `https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`,
      { signal: AbortSignal.timeout(4000), cache: "no-store" },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      result?: { latitude?: number; longitude?: number };
    };
    const { latitude, longitude } = json.result ?? {};
    return latitude != null && longitude != null
      ? { lat: latitude, lng: longitude }
      : null;
  } catch {
    return null;
  }
}

async function tryNominatim(address: string): Promise<Coords | null> {
  try {
    const url =
      "https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=gb&q=" +
      encodeURIComponent(address);
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
      headers: { "User-Agent": "TreadlightSurveyApp/1.0 (solar survey geofencing)" },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    const first = json[0];
    if (!first?.lat || !first?.lon) return null;
    const lat = Number(first.lat);
    const lng = Number(first.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  } catch {
    return null;
  }
}
