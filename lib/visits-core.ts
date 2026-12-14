import "server-only";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { siteVisits, type Lead, type SiteVisit } from "@/lib/db/schema";
import { getLeadByJobId } from "@/lib/db/surveys";
import { getOpenVisit } from "@/lib/db/visits";
import { env } from "@/lib/env";
import { haversineMeters, isWithinFence } from "@/lib/geo";
import { logEvent } from "@/lib/logger";
import type { Position } from "@/lib/validation/visit";

/** Client-safe shape (ISO date strings). */
export type VisitDTO = {
  id: string;
  clockInAt: string;
  clockOutAt: string | null;
  clockInDistanceM: number | null;
  clockOutDistanceM: number | null;
  flagged: boolean;
  overrideReason: string | null;
};

export type VisitResult =
  | { ok: true; visit: VisitDTO }
  | { ok: false; error: string; needsOverride?: boolean; distanceM?: number | null };

export function toVisitDTO(v: SiteVisit): VisitDTO {
  return {
    id: v.id,
    clockInAt: v.clockInAt.toISOString(),
    clockOutAt: v.clockOutAt?.toISOString() ?? null,
    clockInDistanceM: v.clockInDistanceM,
    clockOutDistanceM: v.clockOutDistanceM,
    flagged: v.flagged,
    overrideReason: v.overrideReason,
  };
}

/**
 * Geofence verdict. Override is demanded when GPS is missing entirely or the
 * fix is clearly outside the fence. A site that could not be geocoded does
 * not punish the surveyor: allowed, recorded as unverified.
 */
export function fenceCheck(lead: Lead | undefined, position: Position | null) {
  const radiusM = env.GEOFENCE_RADIUS_M;
  const siteKnown = lead?.lat != null && lead?.lng != null;
  const distanceM =
    siteKnown && position
      ? haversineMeters(position.lat, position.lng, lead!.lat!, lead!.lng!)
      : null;
  const within =
    distanceM != null && isWithinFence(distanceM, position?.accuracyM, radiusM);
  const overrideNeeded = position === null || (distanceM != null && !within);
  return { radiusM, distanceM, overrideNeeded };
}

export function revalidateJob(jobId: string) {
  revalidatePath(`/jobs/${encodeURIComponent(jobId)}`);
  revalidatePath("/sales");
  revalidatePath(`/sales/${encodeURIComponent(jobId)}`);
}

/**
 * Shared clock-out core — called by the clockOut action (source "manual")
 * and by submitSurvey (source "submit", never blocks, never asks).
 * Caller is responsible for auth + job-assignment checks.
 */
export async function performClockOut(args: {
  surveyId: string;
  jobId: string;
  actor: { id: string; email: string };
  position: Position | null;
  overrideReason?: string;
  source: "manual" | "submit";
}): Promise<VisitResult> {
  const { surveyId, jobId, actor, position, overrideReason, source } = args;
  const ctx = { action: "clockOut", actor: actor.email, actorId: actor.id, jobId, source };

  const open = await getOpenVisit(surveyId);
  if (!open) {
    if (source === "manual") {
      await logEvent("warn", "site_visit.clock_out.rejected", { ...ctx, reason: "no open visit" });
    }
    return { ok: false, error: "You are not clocked in on this job." };
  }

  const lead = await getLeadByJobId(jobId);
  const { radiusM, distanceM, overrideNeeded } = fenceCheck(lead, position);

  let reason = overrideReason;
  if (overrideNeeded && !reason) {
    if (source === "submit") {
      reason = "auto clock-out on survey submission (location unverified)";
    } else {
      return {
        ok: false,
        needsOverride: true,
        distanceM,
        error:
          position === null
            ? "Your location is unavailable, so this clock-out needs a short reason."
            : `You appear to be ~${Math.round(distanceM!)} m from the site (allowed ${radiusM} m).`,
      };
    }
  }

  const newFlag = overrideNeeded;
  const outReason = newFlag && reason ? `Clock-out: ${reason}` : null;
  const mergedReason = [open.overrideReason, outReason].filter(Boolean).join(" | ") || null;

  const [updated] = await db
    .update(siteVisits)
    .set({
      clockOutAt: new Date(),
      clockOutLat: position?.lat ?? null,
      clockOutLng: position?.lng ?? null,
      clockOutAccuracyM: position?.accuracyM ?? null,
      clockOutDistanceM: distanceM,
      overrideReason: mergedReason,
      flagged: open.flagged || newFlag,
    })
    .where(eq(siteVisits.id, open.id))
    .returning();

  await logEvent(
    "info",
    source === "submit"
      ? "site_visit.clock_out.auto"
      : newFlag
        ? "site_visit.clock_out.flagged"
        : "site_visit.clock_out.success",
    { ...ctx, distanceM, accuracyM: position?.accuracyM, radiusM, overrideReason: reason },
  );
  revalidateJob(jobId);
  return { ok: true, visit: toVisitDTO(updated) };
}
