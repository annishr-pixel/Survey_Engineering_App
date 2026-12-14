import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "./client";
import { leads, siteVisits, users } from "./schema";
import type { SiteVisit } from "./schema";

export async function getOpenVisit(surveyId: string): Promise<SiteVisit | undefined> {
  const [visit] = await db
    .select()
    .from(siteVisits)
    .where(and(eq(siteVisits.surveyId, surveyId), isNull(siteVisits.clockOutAt)));
  return visit;
}

export async function getVisitsForSurvey(surveyId: string): Promise<SiteVisit[]> {
  return db
    .select()
    .from(siteVisits)
    .where(eq(siteVisits.surveyId, surveyId))
    .orderBy(asc(siteVisits.clockInAt));
}

export type OpenVisitContext = {
  visit: SiteVisit;
  customerName: string | null;
  surveyorName: string | null;
  surveyorEmail: string | null;
};

/** Open visits with customer + surveyor context, for the sales "on site now" banner. */
export async function getOpenVisitsWithContext(): Promise<OpenVisitContext[]> {
  const rows = await db
    .select({
      visit: siteVisits,
      customerName: leads.customerName,
      surveyorName: users.name,
      surveyorEmail: users.email,
    })
    .from(siteVisits)
    .leftJoin(leads, eq(siteVisits.jobId, leads.jobId))
    .leftJoin(users, eq(siteVisits.surveyorId, users.id))
    .where(isNull(siteVisits.clockOutAt))
    .orderBy(asc(siteVisits.clockInAt));
  return rows;
}

export type VisitSummary = {
  visitCount: number;
  totalMs: number;
  lastIn: Date | null;
  lastOut: Date | null;
  anyOpen: boolean;
  anyFlagged: boolean;
  anyUnverified: boolean;
};

/** Per-job attendance roll-up for the sales dashboard table. */
export async function getVisitSummariesByJobIds(
  jobIds: string[],
): Promise<Map<string, VisitSummary>> {
  const map = new Map<string, VisitSummary>();
  if (jobIds.length === 0) return map;

  const rows = await db
    .select()
    .from(siteVisits)
    .where(inArray(siteVisits.jobId, jobIds))
    .orderBy(asc(siteVisits.clockInAt));

  for (const v of rows) {
    const s = map.get(v.jobId) ?? {
      visitCount: 0,
      totalMs: 0,
      lastIn: null,
      lastOut: null,
      anyOpen: false,
      anyFlagged: false,
      anyUnverified: false,
    };
    s.visitCount += 1;
    s.lastIn = v.clockInAt;
    if (v.clockOutAt) {
      s.lastOut = v.clockOutAt;
      s.totalMs += Math.max(0, v.clockOutAt.getTime() - v.clockInAt.getTime());
    } else {
      s.anyOpen = true;
    }
    if (v.flagged) s.anyFlagged = true;
    if (!v.flagged && v.clockInDistanceM == null) s.anyUnverified = true;
    map.set(v.jobId, s);
  }
  return map;
}
