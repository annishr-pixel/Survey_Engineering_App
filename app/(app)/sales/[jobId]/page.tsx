import Link from "next/link";
import Image from "next/image";
import { ChevronLeft, Download } from "lucide-react";
import { eq } from "drizzle-orm";
import { getSurveyByJobId, getLeadByJobId, getSurveyPhotos } from "@/lib/db/surveys";
import { getVisitsForSurvey } from "@/lib/db/visits";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { formatDuration } from "@/lib/geo";
import { SECTIONS, type FieldDef } from "@/lib/survey-sections";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { Survey, Photo, SiteVisit } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

/** Format a stored survey value for read-only display. */
function displayValue(field: FieldDef, survey: Survey): string {
  let raw: unknown;
  if (field.name.startsWith("extras.")) {
    const extras = (survey.extras ?? {}) as Record<string, string>;
    raw = extras[field.name.slice("extras.".length)];
  } else {
    raw = (survey as Record<string, unknown>)[field.name];
  }

  if (raw == null || raw === "") return "—";
  if (field.type === "bool") return raw === true ? "Yes" : raw === false ? "No" : "—";
  if (field.type === "multi") {
    const arr = Array.isArray(raw) ? raw : [];
    if (arr.length === 0) return "—";
    return arr.map((v) => field.options?.find((o) => o.value === v)?.label ?? String(v)).join(", ");
  }
  if (field.type === "enum") {
    return field.options?.find((o) => o.value === raw)?.label ?? String(raw);
  }
  return String(raw);
}

export default async function SalesSurveyDetailPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId: rawJobId } = await params;
  const jobId = decodeURIComponent(rawJobId);

  const survey = await getSurveyByJobId(jobId);
  const lead = await getLeadByJobId(jobId);

  if (!survey || survey.status !== "submitted") {
    return (
      <div className="space-y-4">
        <Link href="/sales" className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800">
          <ChevronLeft className="h-4 w-4" /> Completed surveys
        </Link>
        <Card>
          <CardBody className="text-center text-slate-500 dark:text-slate-400">
            No submitted survey found for this job.
          </CardBody>
        </Card>
      </div>
    );
  }

  const photos = await getSurveyPhotos(survey.id);
  const photosBySection: Record<string, Photo[]> = {};
  for (const p of photos) (photosBySection[p.section] ??= []).push(p);

  const visits = await getVisitsForSurvey(survey.id);
  const surveyorNames = new Map<string, string>();
  for (const id of new Set(visits.map((v) => v.surveyorId))) {
    const [u] = await db
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, id));
    if (u) surveyorNames.set(id, u.name ?? u.email);
  }
  const totalOnSiteMs = visits.reduce(
    (sum, v) =>
      v.clockOutAt ? sum + Math.max(0, v.clockOutAt.getTime() - v.clockInAt.getTime()) : sum,
    0,
  );

  return (
    <div className="space-y-4">
      <div>
        <Link href="/sales" className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800">
          <ChevronLeft className="h-4 w-4" /> Completed surveys
        </Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="page-title">{lead?.customerName ?? jobId}</h1>
          <div className="flex items-center gap-2">
            <a href={`/api/survey-pack/${encodeURIComponent(jobId)}`} download>
              <Button variant="secondary">
                <Download className="h-4 w-4" aria-hidden /> Download photos &amp; details
              </Button>
            </a>
            <Link href={`/sales/${encodeURIComponent(jobId)}/edit`}>
              <Button>Edit</Button>
            </Link>
          </div>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Job {jobId}
          {survey.submittedAt
            ? ` · submitted ${new Date(survey.submittedAt).toLocaleString("en-GB")}`
            : ""}
        </p>
      </div>

      {/* 3.1 Customer & Site (from Notion) */}
      <Card>
        <CardHeader>
          <CardTitle>3.1 Customer &amp; Site (from Notion)</CardTitle>
        </CardHeader>
        <CardBody className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <Detail label="Customer" value={lead?.customerName} />
          <Detail label="Job ID" value={survey.jobId} />
          <Detail label="Property" value={lead?.propertyUse} />
          <Detail label="Address" value={lead?.address} />
          <Detail label="Phone" value={lead?.phone} />
          <Detail label="Email" value={lead?.email} />
          <Detail label="Annual kWh" value={lead?.annualConsumptionKwh} />
          <Detail label="Service" value={lead?.serviceInterested?.join(", ")} />
          <Detail
            label="Initial est."
            value={lead?.initialEstimatedAmount ? `£${lead.initialEstimatedAmount}` : null}
          />
        </CardBody>
      </Card>

      {/* Site attendance — clock-in/out record for the office team */}
      <Card>
        <CardHeader>
          <CardTitle>Site visits (clock in / clock out)</CardTitle>
        </CardHeader>
        <CardBody>
          {visits.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No site visits recorded for this job.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <tr>
                    {["Surveyor", "Clock in", "Clock out", "Duration", "Distance", "Status", "Reason"].map((h) => (
                      <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visits.map((v) => (
                    <tr key={v.id} className="border-b border-slate-100 dark:border-slate-700/60 align-top">
                      <td className="whitespace-nowrap px-3 py-2">
                        {surveyorNames.get(v.surveyorId) ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {v.clockInAt.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {v.clockOutAt ? (
                          v.clockOutAt.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })
                        ) : (
                          <span className="font-medium text-green-700 dark:text-green-300">On site now</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-500 dark:text-slate-400">
                        {v.clockOutAt
                          ? formatDuration(v.clockOutAt.getTime() - v.clockInAt.getTime())
                          : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-500 dark:text-slate-400">
                        {visitDistance(v)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <VisitStatusBadge visit={v} />
                      </td>
                      <td className="min-w-[14rem] px-3 py-2 text-slate-600 dark:text-slate-400">
                        {v.overrideReason ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                {totalOnSiteMs > 0 && (
                  <tfoot>
                    <tr className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      <td className="px-3 py-2" colSpan={3}>
                        Total time on site
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">{formatDuration(totalOnSiteMs)}</td>
                      <td colSpan={3} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {SECTIONS.map((section) => {
        const sectionPhotos = photosBySection[section.id] ?? [];
        return (
          <Card key={section.id}>
            <CardHeader>
              <CardTitle>
                {section.id} {section.title}
              </CardTitle>
            </CardHeader>
            <CardBody className="space-y-4">
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {section.fields.map((field) => (
                  <div key={field.name} className={field.type === "textarea" ? "sm:col-span-2" : ""}>
                    <dt className="text-xs uppercase tracking-wide text-slate-400">{field.label}</dt>
                    <dd className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">{displayValue(field, survey)}</dd>
                  </div>
                ))}
              </dl>

              {sectionPhotos.length > 0 && (
                <div className="border-t border-slate-100 dark:border-slate-700/60 pt-3">
                  <p className="mb-2 text-xs uppercase tracking-wide text-slate-400">
                    Photos ({sectionPhotos.length})
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {sectionPhotos.map((p) => (
                      <a
                        key={p.id}
                        href={p.blobUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="relative h-24 w-24 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-brand"
                      >
                        <Image src={p.blobUrl} alt="Survey photo" fill sizes="96px" className="object-cover" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}

function visitDistance(v: SiteVisit): string {
  const fmt = (n: number | null) => (n == null ? "—" : `${Math.round(n)} m`);
  if (v.clockInDistanceM == null && v.clockOutDistanceM == null) return "—";
  return `in ${fmt(v.clockInDistanceM)} / out ${fmt(v.clockOutDistanceM)}`;
}

function VisitStatusBadge({ visit }: { visit: SiteVisit }) {
  const base = "rounded-full px-2 py-0.5 text-xs font-medium";
  if (visit.flagged) {
    return (
      <span className={`${base} bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300`}>
        Flagged
      </span>
    );
  }
  if (visit.clockInDistanceM == null) {
    return (
      <span className={`${base} bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300`}>
        Unverified
      </span>
    );
  }
  return (
    <span className={`${base} bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300`}>
      Verified
    </span>
  );
}

function Detail({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="text-slate-800 dark:text-slate-200">{value || "—"}</dd>
    </div>
  );
}
