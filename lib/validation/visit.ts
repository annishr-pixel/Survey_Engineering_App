import { z } from "zod";

/** GPS fix from navigator.geolocation; null when unavailable/denied. */
export const positionSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(100_000),
});

export const clockInSchema = z.object({
  jobId: z.string().min(1),
  position: positionSchema.nullable(),
  overrideReason: z
    .string()
    .trim()
    .min(5, "Please give a short reason (at least 5 characters).")
    .max(500)
    .optional(),
});

export const clockOutSchema = clockInSchema.extend({
  /** "submit" = automatic clock-out during survey submission (never blocks). */
  source: z.enum(["manual", "submit"]).default("manual"),
});

export type Position = z.infer<typeof positionSchema>;
export type ClockInInput = z.infer<typeof clockInSchema>;
export type ClockOutInput = z.infer<typeof clockOutSchema>;
