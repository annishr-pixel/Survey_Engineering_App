import { NextResponse } from "next/server";
import JSZip from "jszip";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { getLeadByJobId, getSurveyByJobId, getSurveyPhotos } from "@/lib/db/surveys";
import { getVisitsForSurvey } from "@/lib/db/visits";
import { buildSurveyCsv, buildSurveyReportPdf } from "@/lib/survey-report";
import { logEvent } from "@/lib/logger";

export const runtime = "nodejs";
export const maxDuration = 60;

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/gif": "gif",
};

/**
 * Downloads the complete survey pack for a job as a ZIP:
 *   Survey-Report.pdf   — all details entered by the engineer + site visits
 *   survey-details.csv  — the same fields, Excel-friendly
 *   photos/<section>/…  — every photo the engineer took, grouped by section
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> },
): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user || !["sales", "surveyor"].includes(session.user.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId: raw } = await params;
  const jobId = decodeURIComponent(raw);

  try {
    const survey = await getSurveyByJobId(jobId);
    if (!survey) {
      return NextResponse.json({ error: "No survey found for this job" }, { status: 404 });
    }

    const [lead, photos, visits] = await Promise.all([
      getLeadByJobId(jobId),
      getSurveyPhotos(survey.id),
      getVisitsForSurvey(survey.id),
    ]);

    let surveyorName: string | null = null;
    if (survey.surveyorId) {
      const [u] = await db
        .select({ name: users.name, email: users.email })
        .from(users)
        .where(eq(users.id, survey.surveyorId));
      surveyorName = u?.name ?? u?.email ?? null;
    }

    const photoCountBySection: Record<string, number> = {};
    for (const p of photos) {
      photoCountBySection[p.section] = (photoCountBySection[p.section] ?? 0) + 1;
    }

    const reportInput = { jobId, survey, lead, visits, surveyorName, photoCountBySection };
    const zip = new JSZip();
    zip.file("Survey-Report.pdf", await buildSurveyReportPdf(reportInput));
    zip.file("survey-details.csv", buildSurveyCsv(reportInput));

    // Photos, grouped by PRD section, fetched from blob storage.
    // Local dev stores photos at relative /uploads/... paths; production uses
    // absolute Vercel Blob URLs — resolve both against the request origin.
    const origin = new URL(req.url).origin;
    const counters: Record<string, number> = {};
    const results = await Promise.allSettled(
      photos.map(async (p) => {
        const url = p.blobUrl.startsWith("http") ? p.blobUrl : origin + p.blobUrl;
        const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        if (!res.ok) throw new Error(`photo fetch ${res.status}`);
        return { photo: p, bytes: await res.arrayBuffer() };
      }),
    );
    let failed = 0;
    for (const r of results) {
      if (r.status !== "fulfilled") {
        failed++;
        continue;
      }
      const { photo, bytes } = r.value;
      const n = (counters[photo.section] = (counters[photo.section] ?? 0) + 1);
      const ext = EXT_BY_TYPE[photo.contentType ?? ""] ?? "jpg";
      zip.file(`photos/section-${photo.section}/photo-${n}.${ext}`, bytes);
    }
    if (failed > 0) {
      zip.file(
        "README.txt",
        `${failed} photo(s) could not be fetched from storage at export time.\r\n`,
      );
    }

    const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });

    await logEvent("info", "survey_pack.download", {
      jobId,
      actor: session.user.email,
      photos: photos.length,
      failedPhotos: failed,
      bytes: bytes.length,
    });

    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${jobId}-survey-pack.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    await logEvent("error", "survey_pack.failed", { jobId, error: e });
    return NextResponse.json({ error: "Failed to build survey pack" }, { status: 500 });
  }
}
