"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { ApprovalActions } from "@/components/sales/ApprovalActions";
import { AssignSurveyorControl } from "@/components/sales/AssignSurveyorControl";

/** Serializable shape of one Enquiries row (see queryEstimatesForApproval). */
export type EnquiryRow = {
  enquiryPageId: string;
  jobId: string | null;
  customerName: string | null;
  initialEstimatedAmount: number | null;
  serviceInterested: string[];
  customerApproval: string | null; // "Y" | "N" | null
  reasonForRejection: string | null;
  status: string | null;
};

export type ApprovedJobRow = {
  jobId: string;
  customerName: string | null;
  surveyStatus: "draft" | "submitted" | null;
  surveyorName: string | null;
  surveyorEmail: string | null;
};

export type Assignment = {
  surveyorName: string | null;
  surveyStatus: "draft" | "submitted";
};

function approvalBadge(a: string | null) {
  if (a === "Y") return "bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300";
  if (a === "N") return "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300";
  return "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300";
}

/** Badge colour for the Notion enquiry Status. */
function statusBadge(status: string | null) {
  if (status === "Form Received")
    return "bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300";
  if (status === "Initial Estimation Generated")
    return "bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300";
  return "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300";
}

export function SurveyApprovalsList({
  rows,
  approvedJobs,
  assignments,
  loadError,
}: {
  rows: EnquiryRow[];
  approvedJobs: ApprovedJobRow[];
  assignments: Record<string, Assignment>;
  loadError: string | null;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const matches = (jobId: string | null, customerName: string | null) =>
    !q ||
    (jobId ?? "").toLowerCase().includes(q) ||
    (customerName ?? "").toLowerCase().includes(q);

  const filteredRows = useMemo(
    () => rows.filter((r) => matches(r.jobId, r.customerName)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, q],
  );
  const filteredJobs = useMemo(
    () => approvedJobs.filter((j) => matches(j.jobId, j.customerName)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [approvedJobs, q],
  );

  const pending = rows.filter(
    (r) => r.customerApproval !== "Y" && r.customerApproval !== "N",
  ).length;

  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="space-y-2">
          <label
            htmlFor="approvals-search"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Search
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              id="approvals-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by Job ID or customer name…"
              className="pl-9 pr-9"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {q && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {filteredRows.length} of {rows.length} enquiries
              {approvedJobs.length > 0 &&
                ` · ${filteredJobs.length} of ${approvedJobs.length} assigned jobs`}{" "}
              match “{query.trim()}”
            </p>
          )}
        </CardBody>
      </Card>

      {approvedJobs.length > 0 && (
        <Card>
          <CardBody className="space-y-2">
            <h2 className="section-title">Job assignments</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Approved jobs and the surveyor responsible. Unassigned jobs are visible to every
              surveyor until one claims them.
            </p>
            {filteredJobs.length === 0 ? (
              <p className="py-3 text-center text-sm text-slate-500 dark:text-slate-400">
                No assigned jobs match “{query.trim()}”.
              </p>
            ) : (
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
                    {filteredJobs.map((j) => {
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
            )}
          </CardBody>
        </Card>
      )}

      <div className="rounded-lg bg-blue-50 dark:bg-blue-950/40 p-4 border border-blue-200 dark:border-blue-900">
        <p className="text-sm text-slate-700 dark:text-slate-300">
          <strong>Total Enquiries:</strong> {rows.length} ·
          <strong className="ml-4">Awaiting Approval:</strong> {pending}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Showing enquiries with Notion status “Initial Estimation Generated”.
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
      ) : filteredRows.length === 0 ? (
        <Card>
          <CardBody className="text-center text-slate-500 dark:text-slate-400">
            No enquiries match “{query.trim()}”. Check the Job ID and try again.
          </CardBody>
        </Card>
      ) : (
        <ul className="space-y-3">
          {filteredRows.map((r) => (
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
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {r.status && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadge(r.status)}`}
                        >
                          {r.status}
                        </span>
                      )}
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
                  </div>

                  <div className="flex justify-end border-t border-slate-100 dark:border-slate-700/60 pt-3">
                    <ApprovalActions
                      enquiryPageId={r.enquiryPageId}
                      currentApproval={r.customerApproval}
                      currentReason={r.reasonForRejection}
                      jobId={r.jobId}
                      assignedSurveyor={
                        r.jobId ? (assignments[r.jobId]?.surveyorName ?? null) : null
                      }
                      surveySubmitted={
                        r.jobId ? assignments[r.jobId]?.surveyStatus === "submitted" : false
                      }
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
