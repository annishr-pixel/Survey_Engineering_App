import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { leads, surveys, users } from "@/lib/db/schema";
import { queryEstimatesForApproval } from "@/lib/notion/sync";
import { HeroBanner } from "@/components/HeroBanner";
import { ChevronLeft } from "lucide-react";
import {
  SurveyApprovalsList,
  type Assignment,
} from "@/components/sales/SurveyApprovalsList";

export const dynamic = "force-dynamic";

export default async function SurveyApprovalsPage() {
  let rows: Awaited<ReturnType<typeof queryEstimatesForApproval>> = [];
  let loadError: string | null = null;
  try {
    rows = await queryEstimatesForApproval();
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Failed to load enquiries from Notion.";
  }

  // All approved jobs in the local cache with their survey assignment — the
  // office's always-available view, independent of Notion status filters.
  const approvedJobs = await db
    .select({
      jobId: leads.jobId,
      customerName: leads.customerName,
      surveyStatus: surveys.status,
      surveyorName: users.name,
      surveyorEmail: users.email,
    })
    .from(leads)
    .leftJoin(surveys, eq(surveys.jobId, leads.jobId))
    .leftJoin(users, eq(surveys.surveyorId, users.id))
    .where(eq(leads.customerApproval, "Y"))
    .orderBy(desc(leads.syncedAt));

  // Current surveyor assignment per job (shown + reassignable on approved rows).
  const jobIds = rows.map((r) => r.jobId).filter((j): j is string => !!j);
  const assignments: Record<string, Assignment> = {};
  if (jobIds.length > 0) {
    const assignmentRows = await db
      .select({
        jobId: surveys.jobId,
        status: surveys.status,
        surveyorName: users.name,
        surveyorEmail: users.email,
      })
      .from(surveys)
      .leftJoin(users, eq(surveys.surveyorId, users.id))
      .where(inArray(surveys.jobId, jobIds));
    for (const a of assignmentRows) {
      assignments[a.jobId] = {
        surveyorName: a.surveyorName ?? a.surveyorEmail ?? null,
        surveyStatus: a.status,
      };
    }
  }

  return (
    <div className="space-y-5">
      <div className="mb-4">
        <Link href="/sales" className="inline-flex items-center gap-1 text-sm text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300">
          <ChevronLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
      </div>

      <HeroBanner
        title="Survey Approvals"
        subtitle="Review and approve customer surveys. Assign surveyors to approved jobs."
      />

      <SurveyApprovalsList
        rows={rows}
        approvedJobs={approvedJobs}
        assignments={assignments}
        loadError={loadError}
      />
    </div>
  );
}
