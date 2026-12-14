"use server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { siteVisits } from "@/lib/db/schema";
import { getLeadByJobId, getSurveyByJobId } from "@/lib/db/surveys";
import { getOpenVisit } from "@/lib/db/visits";
import { logEvent } from "@/lib/logger";
import {
  fenceCheck,
  performClockOut,
  revalidateJob,
  toVisitDTO,
  type VisitResult,
} from "@/lib/visits-core";
import { clockInSchema, clockOutSchema } from "@/lib/validation/visit";

export type { VisitDTO, VisitResult } from "@/lib/visits-core";

async function requireSurveyor() {
  const session = await auth();
  if (!session?.user || session.user.role !== "surveyor") {
    throw new Error("Unauthorized: only surveyors can clock in or out");
  }
  return session.user;
}

export async function clockIn(input: unknown): Promise<VisitResult> {
  const user = await requireSurveyor();
  const parsed = clockInSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const { jobId, position, overrideReason } = parsed.data;
  const ctx = { action: "clockIn", actor: user.email, actorId: user.id, jobId };

  const survey = await getSurveyByJobId(jobId);
  if (!survey) return { ok: false, error: "No survey found for this job." };
  if (survey.surveyorId && survey.surveyorId !== user.id) {
    await logEvent("warn", "site_visit.clock_in.rejected", { ...ctx, reason: "not assigned" });
    return { ok: false, error: "This job is not assigned to you." };
  }
  if (survey.status === "submitted") {
    await logEvent("warn", "site_visit.clock_in.rejected", { ...ctx, reason: "submitted" });
    return { ok: false, error: "This survey is already submitted — clock-in is closed." };
  }

  const existing = await getOpenVisit(survey.id);
  if (existing) return { ok: false, error: "You are already clocked in on this job." };

  const lead = await getLeadByJobId(jobId);
  const { radiusM, distanceM, overrideNeeded } = fenceCheck(lead, position);

  if (overrideNeeded && !overrideReason) {
    return {
      ok: false,
      needsOverride: true,
      distanceM,
      error:
        position === null
          ? "Your location is unavailable, so this clock-in needs a short reason."
          : `You appear to be ~${Math.round(distanceM!)} m from the site (allowed ${radiusM} m).`,
    };
  }

  const flagged = overrideNeeded;
  try {
    const [visit] = await db
      .insert(siteVisits)
      .values({
        surveyId: survey.id,
        jobId,
        surveyorId: user.id,
        clockInLat: position?.lat ?? null,
        clockInLng: position?.lng ?? null,
        clockInAccuracyM: position?.accuracyM ?? null,
        clockInDistanceM: distanceM,
        overrideReason: flagged && overrideReason ? `Clock-in: ${overrideReason}` : null,
        flagged,
      })
      .returning();

    await logEvent(
      "info",
      flagged ? "site_visit.clock_in.flagged" : "site_visit.clock_in.success",
      { ...ctx, distanceM, accuracyM: position?.accuracyM, radiusM, overrideReason },
    );
    revalidateJob(jobId);
    return { ok: true, visit: toVisitDTO(visit) };
  } catch (e) {
    // Partial unique index: another open visit won the race.
    await logEvent("error", "site_visit.clock_in.failed", { ...ctx, error: e });
    return { ok: false, error: "You are already clocked in on this job." };
  }
}

export async function clockOut(input: unknown): Promise<VisitResult> {
  const user = await requireSurveyor();
  const parsed = clockOutSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const { jobId, position, overrideReason, source } = parsed.data;

  const survey = await getSurveyByJobId(jobId);
  if (!survey) return { ok: false, error: "No survey found for this job." };
  if (survey.surveyorId && survey.surveyorId !== user.id) {
    return { ok: false, error: "This job is not assigned to you." };
  }
  return performClockOut({
    surveyId: survey.id,
    jobId,
    actor: { id: user.id, email: user.email ?? "" },
    position,
    overrideReason,
    // Clients only ever clock out manually; "submit" is reserved for submitSurvey.
    source: source === "submit" ? "manual" : source,
  });
}
