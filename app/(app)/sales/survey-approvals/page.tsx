import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { leads, surveys, users } from "@/lib/db/schema";
import { AssignSurveyorControl } from "@/components/sales/AssignSurveyorControl";
import { queryEstimatesForApproval } from "@/lib/notion/sync";
import { Card, CardBody } from "@/components/ui/card";
import { ApprovalActions } from "@/components/sales/ApprovalActions";
import { Button } from "@/components/ui/button";
import { HeroBanner } from "@/components/HeroBanner";
import { ChevronLeft } from "lucide-react";

export const dynamic = "force-dynamic";

function approvalBadge(a: string | null) {
  if (a === "Y") return "bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300";
  if (a === "N") return "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300";
  return "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300";
}

export default async function SurveyApprovalsPage() {
  let rows: Awaited<ReturnType<typeof queryEstimatesForApproval>> = [];
  let loadError: string | null = null;
  try {
    rows = await queryEstimatesForApproval();
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Failed to load enquiries from Notion.";
  }

  const pending = rows.filter((r) => r.customerApproval !== "Y" && r.customerApproval !== "N").length;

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
  const assignments = new Map<
    string,
    { surveyorName: string | null; surveyStatus: "draft" | "submitted" }
  >();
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
      assignments.set(a.jobId, {
        surveyorName: a.surveyorName ?? a.surveyorEmail ?? null,
        surveyStatus: a.status,
      });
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

      {approvedJobs.length > 0 && (
        <Card>
          <CardBody className="space-y-2">
            <h2 className="section-title">Job assignments</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Approved jobs and the surveyor responsible. Unassigned jobs are visible to every
              surveyor until one claims them.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <tr>
                    {["Job ID", "Customer", "Surveyor", "Survey", ""].map((h, i) => (
                      <th key={h || `c${i}`} className="whitespace-nowrap px-3 py-2 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {approvedJobs.map((j) => {
                    const surveyor = j.surveyorName ?? j.surveyorEmail ?? null;
                    return (
                      <tr key={j.jobId} className="border-b border-slate-100 dark:border-slate-700/60">
                        <td className="whitespace-nowrap px-3 py-2 text-slate-500 dark:text-slate-400">
                          {j.jobId}
                        </td>
                        <td className="px-3 py-2">{j.customerName ?? "—"}</td>
                        <td className="whitespace-nowrap px-3 py-2">
                          {surveyor ?? (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
                              Unassigned
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-slate-500 dark:text-slate-400">
                          {j.surveyStatus ?? "not started"}
                        </td>
                        <td className="px-3 py-2">
                          <AssignSurveyorControl
                            jobId={j.jobId}
                            assignedSurveyor={surveyor}
                            disabled={j.surveyStatus === "submitted"}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="rounded-lg bg-blue-50 dark:bg-blue-950/40 p-4 border border-blue-200 dark:border-blue-900">
        <p className="text-sm text-slate-700 dark:text-slate-300">
          <strong>Total Enquiries:</strong> {rows.length} ·
          <strong className="ml-4">Awaiting Approval:</strong> {pending}
        </p>
      </div>

      {loadError ? (
        <Card>
          <CardBody className="text-center text-red-600 dark:text-red-400">{loadError}</CardBody>
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <CardBody className="text-center text-slate-500 dark:text-slate-400">
            No enquiries awaiting survey approval.
          </CardBody>
        </Card>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.enquiryPageId}>
              <Card>
                <CardBody className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{r.customerName ?? "Unknown customer"}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{r.jobId ?? "—"}</p>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
                        <span>
                          Initial estimate:{" "}
                          <strong>
                            {r.initialEstimatedAmount != null
                              ? `£${r.initialEstimatedAmount.toLocaleString("en-GB")}`
                              : "—"}
                          </strong>
                        </span>
                        {r.serviceInterested.length > 0 && (
                          <span>{r.serviceInterested.join(", ")}</span>
                        )}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${approvalBadge(r.customerApproval)}`}
                    >
                      {r.customerApproval === "Y"
                        ? "Approved"
                        : r.customerApproval === "N"
                          ? "Rejected"
                          : "Awaiting approval"}
                    </span>
                  </div>

                  <div className="flex justify-end border-t border-slate-100 dark:border-slate-700/60 pt-3">
                    <ApprovalActions
                      enquiryPageId={r.enquiryPageId}
                      currentApproval={r.customerApproval}
                      currentReason={r.reasonForRejection}
                      jobId={r.jobId}
                      assignedSurveyor={r.jobId ? (assignments.get(r.jobId)?.surveyorName ?? null) : null}
                      surveySubmitted={r.jobId ? assignments.get(r.jobId)?.surveyStatus === "submitted" : false}
                    />
                  </div>
                </CardBody>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
