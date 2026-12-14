import Link from "next/link";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { leads, surveys } from "@/lib/db/schema";
import { RefreshLeadsButton } from "@/components/RefreshLeadsButton";
import { Card, CardBody } from "@/components/ui/card";
import { HeroBanner } from "@/components/HeroBanner";

// Always read fresh from the leads cache.
export const dynamic = "force-dynamic";

const statusBadge: Record<string, string> = {
  draft: "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300",
  submitted: "bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300",
  none: "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400",
};

export default async function JobsPage() {
  const session = await auth();
  const surveyorId = session?.user?.id;

  // Approved jobs assigned to me, plus approved jobs not yet assigned to any
  // surveyor (no survey row yet, or one without a surveyor) — open to claim.
  const rows = surveyorId
    ? await db
        .select({
          lead: leads,
          surveyStatus: surveys.status,
          assignedTo: surveys.surveyorId,
        })
        .from(leads)
        .leftJoin(surveys, eq(surveys.jobId, leads.jobId))
        .where(
          and(
            eq(leads.customerApproval, "Y"),
            or(eq(surveys.surveyorId, surveyorId), isNull(surveys.surveyorId)),
          ),
        )
        .orderBy(desc(leads.syncedAt))
    : [];

  const allLeads = rows.map((r) => r.lead);
  const statusByJob = new Map(
    rows.filter((r) => r.surveyStatus != null).map((r) => [r.lead.jobId, r.surveyStatus!]),
  );
  const unassignedJobs = new Set(
    rows.filter((r) => r.assignedTo == null).map((r) => r.lead.jobId),
  );

  return (
    <div className="space-y-6">
      <HeroBanner
        title="Your Assigned Surveys"
        subtitle="Complete solar PV site surveys and battery storage assessments"
      >
        <RefreshLeadsButton />
      </HeroBanner>

      {allLeads.length === 0 ? (
        <Card>
          <CardBody className="text-center text-slate-500 dark:text-slate-400">
            {!surveyorId ? (
              <>Not authenticated. Please log in.</>
            ) : (
              <>No jobs assigned to you yet. Check back later.</>
            )}
          </CardBody>
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {allLeads.map((lead) => {
            const status = statusByJob.get(lead.jobId) ?? "none";
            return (
              <li key={lead.id}>
                <Link href={`/jobs/${encodeURIComponent(lead.jobId)}`} className="block">
                  <Card className="transition-shadow hover:shadow-md">
                    <CardBody className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">
                            {lead.customerName ?? "Unknown customer"}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{lead.jobId}</p>
                        </div>
                        <span className="flex flex-col items-end gap-1">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadge[status]}`}
                          >
                            {status === "none" ? "Not started" : status}
                          </span>
                          {unassignedJobs.has(lead.jobId) && (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
                              Unassigned — open to claim
                            </span>
                          )}
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        {lead.address ?? "No address on file"}
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        {lead.propertyUse && <span>{lead.propertyUse}</span>}
                        {lead.serviceInterested?.length ? (
                          <span>{lead.serviceInterested.join(", ")}</span>
                        ) : null}
                        {lead.initialEstimatedAmount && (
                          <span>Est. £{lead.initialEstimatedAmount}</span>
                        )}
                      </div>
                    </CardBody>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
