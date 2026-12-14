import "server-only";

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { SECTIONS, type FieldDef } from "@/lib/survey-sections";
import { formatDuration } from "@/lib/geo";
import type { Lead, SiteVisit, Survey } from "@/lib/db/schema";

/** Strip characters WinAnsi (pdf-lib standard fonts) cannot encode. */
function pdfSafe(text: unknown): string {
  return String(text ?? "")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/→/g, "->")
    .replace(/←/g, "<-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/•/g, "-")
    .replace(/…/g, "...")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

/** Read a survey field for display (mirrors the sales detail view). */
export function surveyFieldValue(field: FieldDef, survey: Survey): string {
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
    return arr.length
      ? arr.map((v) => field.options?.find((o) => o.value === v)?.label ?? String(v)).join(", ")
      : "—";
  }
  if (field.type === "enum") return field.options?.find((o) => o.value === raw)?.label ?? String(raw);
  return String(raw);
}

export type SurveyReportInput = {
  jobId: string;
  survey: Survey;
  lead: Lead | undefined;
  visits: SiteVisit[];
  surveyorName: string | null;
  photoCountBySection: Record<string, number>;
};

/** Full "Site Survey Report" PDF: customer, all sections, site visits. */
export async function buildSurveyReportPdf(input: SurveyReportInput): Promise<Uint8Array> {
  const { jobId, survey, lead, visits, surveyorName, photoCountBySection } = input;

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const A4: [number, number] = [595.28, 841.89];
  const margin = 48;
  const size = 10;
  const lh = 15;
  let page: PDFPage = doc.addPage(A4);
  let y = A4[1] - margin;

  const newPageIfNeeded = () => {
    if (y < margin + lh) {
      page = doc.addPage(A4);
      y = A4[1] - margin;
    }
  };
  const wrap = (text: string, f: PDFFont, fSize: number, maxW: number): string[] => {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const trial = cur ? `${cur} ${w}` : w;
      if (f.widthOfTextAtSize(trial, fSize) > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = trial;
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  };
  const heading = (text: string) => {
    newPageIfNeeded();
    y -= 6;
    page.drawText(pdfSafe(text), { x: margin, y, size: 13, font: bold, color: rgb(0.05, 0.46, 0.43) });
    y -= lh + 2;
  };
  const kv = (rawLabel: string, rawValue: string) => {
    const label = pdfSafe(rawLabel);
    const value = pdfSafe(rawValue) || "-";
    const labelW = 190;
    const valLines = wrap(value, font, size, A4[0] - margin * 2 - labelW);
    newPageIfNeeded();
    page.drawText(label, { x: margin, y, size, font: bold, color: rgb(0.28, 0.33, 0.4) });
    valLines.forEach((ln, i) => {
      if (i > 0) {
        y -= lh;
        newPageIfNeeded();
      }
      page.drawText(ln, { x: margin + labelW, y, size, font, color: rgb(0.06, 0.09, 0.16) });
    });
    y -= lh;
  };

  // Title
  page.drawText(pdfSafe("Site Survey Report"), {
    x: margin, y, size: 18, font: bold, color: rgb(0.06, 0.09, 0.16),
  });
  y -= 22;
  page.drawText(
    pdfSafe(
      `${lead?.customerName ?? "Unknown customer"}  -  Job ${jobId}` +
        (survey.submittedAt
          ? `  -  submitted ${survey.submittedAt.toLocaleString("en-GB")}`
          : "  -  draft"),
    ),
    { x: margin, y, size: 11, font, color: rgb(0.4, 0.45, 0.5) },
  );
  y -= lh + 6;

  // Customer & site
  heading("Customer & Site");
  kv("Customer", lead?.customerName ?? "—");
  kv("Address", lead?.address ?? "—");
  kv("Phone", lead?.phone ?? "—");
  kv("Email", lead?.email ?? "—");
  kv("Property use", lead?.propertyUse ?? "—");
  kv("Services", lead?.serviceInterested?.join(", ") || "—");
  kv("Initial estimate", lead?.initialEstimatedAmount ? `GBP ${lead.initialEstimatedAmount}` : "—");
  kv("Surveyor", surveyorName ?? "—");

  // Survey sections
  for (const section of SECTIONS) {
    heading(`${section.id} ${section.title}`);
    for (const field of section.fields) {
      kv(field.label, surveyFieldValue(field, survey));
    }
    const count = photoCountBySection[section.id] ?? 0;
    if (count > 0) kv("Photos", `${count} attached (see photos folder)`);
  }

  // Site visits (clock in / out)
  heading("Site Visits (Clock In / Out)");
  if (visits.length === 0) {
    kv("Visits", "None recorded");
  } else {
    let totalMs = 0;
    visits.forEach((v, i) => {
      const inAt = v.clockInAt.toLocaleString("en-GB");
      const outAt = v.clockOutAt ? v.clockOutAt.toLocaleString("en-GB") : "still on site";
      const dur = v.clockOutAt
        ? formatDuration(v.clockOutAt.getTime() - v.clockInAt.getTime())
        : "—";
      if (v.clockOutAt) totalMs += v.clockOutAt.getTime() - v.clockInAt.getTime();
      const status = v.flagged ? "FLAGGED" : v.clockInDistanceM == null ? "Unverified" : "Verified";
      kv(`Visit ${i + 1}`, `${inAt} -> ${outAt} (${dur}, ${status})`);
      if (v.overrideReason) kv("", `Reason: ${v.overrideReason}`);
    });
    kv("Total time on site", formatDuration(totalMs));
  }

  return doc.save();
}

/** Excel-friendly CSV of every survey field, one row per field. */
export function buildSurveyCsv(input: SurveyReportInput): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows: string[] = ["Section,Field,Value"];
  rows.push(`Customer & Site,Customer,${esc(input.lead?.customerName ?? "")}`);
  rows.push(`Customer & Site,Address,${esc(input.lead?.address ?? "")}`);
  rows.push(`Customer & Site,Job ID,${esc(input.jobId)}`);
  for (const section of SECTIONS) {
    for (const field of section.fields) {
      rows.push(
        `${esc(`${section.id} ${section.title}`)},${esc(field.label)},${esc(surveyFieldValue(field, input.survey))}`,
      );
    }
  }
  for (const [i, v] of input.visits.entries()) {
    rows.push(
      `Site Visits,Visit ${i + 1},${esc(
        `${v.clockInAt.toISOString()} -> ${v.clockOutAt?.toISOString() ?? "open"}${v.flagged ? " (flagged)" : ""}`,
      )}`,
    );
  }
  return rows.join("\r\n");
}
