import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import {
  getLeadByJobId,
  getOrCreateDraft,
  getSurveyPhotos,
  getSurveyByJobId,
} from "@/lib/db/surveys";
import { getOpenVisit, getVisitsForSurvey } from "@/lib/db/visits";
import { ensureLeadGeocoded } from "@/lib/geocode";
import { env } from "@/lib/env";
import { toVisitDTO } from "@/lib/visits-core";
import { SurveyForm } from "@/components/survey/SurveyForm";
import { ClockCard } from "@/components/survey/ClockCard";
import { Card, CardBody } from "@/components/ui/card";
import { HeroBanner } from "@/components/HeroBanner";
import type { PhotoRecord } from "@/actions/photo";

export const dynamic = "force-dynamic";

export default async function JobSurveyPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId: rawJobId } = await params;
  const jobId = decodeURIComponent(rawJobId);

  const session = await auth();
  const surveyorId = session!.user.id;

  const lead = await getLeadByJobId(jobId);
  const existingSurvey = await getSurveyByJobId(jobId);

  // Check if survey is assigned to this surveyor
  if (existingSurvey && existingSurvey.surveyorId && existingSurvey.surveyorId !== surveyorId) {
    return (
      <div className="space-y-4">
        <Link
          href="/jobs"
          className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800"
        >
          <ChevronLeft className="h-4 w-4" /> All jobs
        </Link>
        <Card>
          <CardBody className="text-center text-red-600 dark:text-red-400">
            This job is not assigned to you. Please contact your manager.
          </CardBody>
        </Card>
      </div>
    );
  }

  const survey = await getOrCreateDraft(jobId, surveyorId, lead?.id ?? null);
  const photos = await getSurveyPhotos(survey.id);

  // Geocode the site lazily (cached on the lead); never break the page on failure.
  let site: { lat: number; lng: number } | null = null;
  if (lead) {
    try {
      site = await ensureLeadGeocoded(lead);
    } catch {
      site = null;
    }
  }

  const visits = await getVisitsForSurvey(survey.id);
  const openVisit = (await getOpenVisit(survey.id)) ?? null;
  const pastVisits = visits.filter((v) => v.clockOutAt != null);

  const photosBySection: Record<string, PhotoRecord[]> = {};
  for (const p of photos) {
    (photosBySection[p.section] ??= []).push({
      id: p.id,
      section: p.section,
      blobUrl: p.blobUrl,
    });
  }

  return (
    <div className="space-y-4">
      <Link
        href="/jobs"
        className="inline-flex items-center gap-1 text-sm text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
      >
        <ChevronLeft className="h-4 w-4" /> Back to Jobs
      </Link>

      <HeroBanner
        title={lead?.customerName ?? jobId}
        subtitle="Complete the site survey form with all technical details"
      />

      <ClockCard
        jobId={jobId}
        surveyStatus={survey.status}
        openVisit={openVisit ? toVisitDTO(openVisit) : null}
        pastVisits={pastVisits.map(toVisitDTO)}
        siteGeocoded={site != null}
        address={lead?.address ?? null}
        radiusM={env.GEOFENCE_RADIUS_M}
      />

      <SurveyForm
        survey={survey}
        lead={lead}
        photosBySection={photosBySection}
        hasOpenVisit={openVisit != null}
      />
    </div>
  );
}
