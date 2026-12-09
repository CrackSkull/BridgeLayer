import { z } from "zod";

export const documentStatuses = [
  "sent",
  "awaiting_signature",
  "completed",
  "declined",
  "expired",
  "voided",
] as const;

export type DocumentStatus = (typeof documentStatuses)[number];

export const statusLabels: Record<DocumentStatus, string> = {
  sent: "Sent",
  awaiting_signature: "Awaiting signature",
  completed: "Completed",
  declined: "Declined",
  expired: "Expired",
  voided: "Voided",
};

const timestampPattern =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;

export function normalizeIsoTimestamp(value: string): string {
  const match = timestampPattern.exec(value);
  if (!match) throw new Error("updatedAt must be an ISO 8601 timestamp with an explicit timezone.");

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , zone, , offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (month < 1 || month > 12) throw new Error("updatedAt contains an invalid month.");
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthLengths = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > monthLengths[month - 1]!) throw new Error("updatedAt contains an invalid calendar date.");
  if (Number(hourText) > 23 || Number(minuteText) > 59 || Number(secondText) > 59) {
    throw new Error("updatedAt contains an invalid time.");
  }
  if (zone !== "Z") {
    const offsetHour = Number(offsetHourText);
    const offsetMinute = Number(offsetMinuteText);
    if (offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0)) {
      throw new Error("updatedAt contains an invalid timezone offset.");
    }
  }
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw new Error("updatedAt is not a valid date.");
  return parsed.toISOString();
}

const timestampSchema = z.string().transform((value, context) => {
  try {
    return normalizeIsoTimestamp(value);
  } catch (error) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: error instanceof Error ? error.message : "updatedAt is invalid.",
    });
    return z.NEVER;
  }
});

export const documentStatusChangedSchema = z
  .object({
    event: z.literal("__EVENT_NAME_JSON__"),
    schemaVersion: z.literal(__SCHEMA_VERSION__),
    data: z
      .object({
        status: z.enum(documentStatuses),
        updatedAt: timestampSchema,
        documentRef: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .refine((value) => !/[\u0000-\u001f\u007f-\u009f]/u.test(value), "documentRef cannot contain control characters.")
          .optional(),
      })
      .strict(),
  })
  .strict();

export type DocumentStatusChangedEvent = z.infer<typeof documentStatusChangedSchema>;
