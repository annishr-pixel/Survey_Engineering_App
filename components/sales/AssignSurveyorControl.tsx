"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { assignSurveyor, getSurveyors, type Surveyor } from "@/actions/approval";
import { Button } from "@/components/ui/button";

/** Inline assign/reassign control for a job's survey (sales only). */
export function AssignSurveyorControl({
  jobId,
  assignedSurveyor,
  disabled = false,
}: {
  jobId: string;
  assignedSurveyor: string | null;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [surveyors, setSurveyors] = useState<Surveyor[]>([]);
  const [selected, setSelected] = useState("");

  async function toggle() {
    setError(null);
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (surveyors.length === 0) {
      try {
        const list = await getSurveyors();
        setSurveyors(list);
        if (list.length > 0) setSelected(list[0].id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load surveyors");
      }
    }
  }

  async function confirm() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    const res = await assignSurveyor(jobId, selected);
    if (res.ok) {
      setOpen(false);
      router.refresh();
    } else {
      setError(res.error);
    }
    setBusy(false);
  }

  if (disabled) {
    return <span className="text-xs text-slate-400">Locked (submitted)</span>;
  }

  return (
    <div className="space-y-1">
      {!open ? (
        <button
          type="button"
          onClick={toggle}
          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          {assignedSurveyor ? "Reassign" : "Assign"}
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={busy || surveyors.length === 0}
            className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-600 dark:bg-slate-900"
          >
            {surveyors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name || s.email}
              </option>
            ))}
          </select>
          <Button className="min-h-7 px-2 py-0.5 text-xs" onClick={confirm} disabled={busy}>
            {busy ? "Saving…" : "Confirm"}
          </Button>
          <Button
            variant="secondary"
            className="min-h-7 px-2 py-0.5 text-xs"
            onClick={toggle}
            disabled={busy}
          >
            Cancel
          </Button>
        </div>
      )}
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
