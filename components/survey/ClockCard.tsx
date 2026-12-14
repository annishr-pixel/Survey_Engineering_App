"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, LogOut, MapPin } from "lucide-react";
import { clockIn, clockOut, type VisitDTO } from "@/actions/visit";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import { formatDuration, formatTimer } from "@/lib/geo";
import type { Position } from "@/lib/validation/visit";

type Props = {
  jobId: string;
  surveyStatus: "draft" | "submitted";
  openVisit: VisitDTO | null;
  pastVisits: VisitDTO[];
  siteGeocoded: boolean;
  address: string | null;
  radiusM: number;
};

type Mode = "in" | "out";

/** Resolves a GPS fix, or null when unavailable/denied/timed out. */
function getPosition(timeoutMs = 10_000): Promise<Position | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracyM: p.coords.accuracy,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
  });
}

function visitBadge(v: VisitDTO) {
  if (v.flagged) {
    return (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
        Flagged
      </span>
    );
  }
  if (v.clockInDistanceM == null) {
    return (
      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">
        Unverified
      </span>
    );
  }
  return (
    <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800 dark:bg-green-900/40 dark:text-green-300">
      Verified on site
    </span>
  );
}

export function ClockCard({
  jobId,
  surveyStatus,
  openVisit,
  pastVisits,
  siteGeocoded,
  address,
  radiusM,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [override, setOverride] = useState<{
    mode: Mode;
    position: Position | null;
    message: string;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [now, setNow] = useState(() => Date.now());

  // Live elapsed timer while clocked in.
  useEffect(() => {
    if (!openVisit) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [openVisit]);

  async function run(mode: Mode, position: Position | null, overrideReason?: string) {
    const action = mode === "in" ? clockIn : clockOut;
    const res = await action({ jobId, position, overrideReason, source: "manual" });
    if (res.ok) {
      setOverride(null);
      setReason("");
      setError(null);
      router.refresh();
    } else if (res.needsOverride) {
      setOverride({ mode, position, message: res.error });
    } else {
      setError(res.error);
      router.refresh();
    }
    setBusy(false);
  }

  async function start(mode: Mode) {
    setBusy(true);
    setError(null);
    setOverride(null);
    const position = await getPosition();
    await run(mode, position);
  }

  async function confirmOverride() {
    if (!override || reason.trim().length < 5) {
      setError("Please give a short reason (at least 5 characters).");
      return;
    }
    setBusy(true);
    setError(null);
    await run(override.mode, override.position, reason.trim());
  }

  const elapsedMs = openVisit ? now - Date.parse(openVisit.clockInAt) : 0;
  const forgotten = openVisit != null && elapsedMs > 12 * 60 * 60 * 1000;

  return (
    <Card>
      <CardHeader className="flex items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-brand" aria-hidden /> Site visit
        </CardTitle>
        {openVisit ? (
          <span className="flex items-center gap-2 text-sm font-medium text-green-700 dark:text-green-300">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-green-500" />
            </span>
            On site
          </span>
        ) : null}
      </CardHeader>
      <CardBody className="space-y-3">
        {address && (
          <p className="text-sm text-slate-600 dark:text-slate-400">{address}</p>
        )}
        {!siteGeocoded && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Site location unknown — visits will record as unverified.
          </p>
        )}

        {openVisit ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Clocked in at{" "}
                <strong>
                  {new Date(openVisit.clockInAt).toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </strong>
                {openVisit.flagged && <span className="ml-2">{visitBadge(openVisit)}</span>}
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatTimer(elapsedMs)}
              </p>
              {forgotten && (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                  Still clocked in after 12 hours — forgot to clock out?
                </p>
              )}
            </div>
            <Button variant="secondary" onClick={() => start("out")} disabled={busy}>
              <LogOut className="h-4 w-4" aria-hidden />
              {busy ? "Getting location…" : "Clock out"}
            </Button>
          </div>
        ) : surveyStatus === "draft" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Clock in when you arrive at the property (within {radiusM} m).
            </p>
            <Button onClick={() => start("in")} disabled={busy}>
              <LogIn className="h-4 w-4" aria-hidden />
              {busy ? "Getting location…" : "Clock in"}
            </Button>
          </div>
        ) : null}

        {override && (
          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
            <p className="text-sm text-amber-800 dark:text-amber-300">{override.message}</p>
            <p className="text-xs text-amber-700 dark:text-amber-400">
              You can continue with a reason — this entry will be flagged for office review.
            </p>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Parked on the next street; GPS signal poor at the property"
              disabled={busy}
            />
            <div className="flex gap-2">
              <Button onClick={confirmOverride} disabled={busy}>
                {busy
                  ? "Saving…"
                  : override.mode === "in"
                    ? "Clock in anyway"
                    : "Clock out anyway"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setOverride(null);
                  setReason("");
                  setError(null);
                }}
                disabled={busy}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        {pastVisits.length > 0 && (
          <div className="border-t border-slate-100 pt-3 dark:border-slate-700/60">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Previous visits
            </p>
            <ul className="space-y-1.5">
              {pastVisits.map((v) => (
                <li
                  key={v.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700 dark:text-slate-300"
                >
                  <span>
                    {new Date(v.clockInAt).toLocaleString("en-GB", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {" → "}
                    {v.clockOutAt
                      ? new Date(v.clockOutAt).toLocaleTimeString("en-GB", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"}
                  </span>
                  {v.clockOutAt && (
                    <span className="text-slate-500 dark:text-slate-400">
                      {formatDuration(Date.parse(v.clockOutAt) - Date.parse(v.clockInAt))}
                    </span>
                  )}
                  {visitBadge(v)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
