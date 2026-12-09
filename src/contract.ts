import { z } from "zod";

export const EVENT_NAME = "document.status_changed" as const;
export const SCHEMA_VERSION = 1 as const;

export const DOCUMENT_STATUSES = [
  "sent",
  "awaiting_signature",
  "completed",
  "declined",
  "expired",
  "voided",
] as const;

export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const STATUS_LABELS: Record<DocumentStatus, string> = {
  sent: "Sent",
  awaiting_signature: "Awaiting signature",
  completed: "Completed",
  declined: "Declined",
  expired: "Expired",
  voided: "Voided",
};

const timestampPattern =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;

/** Validate a real calendar timestamp with an explicit timezone and normalize it to UTC. */
export function normalizeIsoTimestamp(value: string): string {
  const match = timestampPattern.exec(value);
  if (!match) {
    throw new Error("updatedAt must be an ISO 8601 timestamp with an explicit timezone.");
  }

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , zone, , offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);

  if (month < 1 || month > 12) {
    throw new Error("updatedAt contains an invalid month.");
  }

  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthLengths = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > monthLengths[month - 1]!) {
    throw new Error("updatedAt contains an invalid calendar date.");
  }
  if (hour > 23 || minute > 59 || second > 59) {
    throw new Error("updatedAt contains an invalid time.");
  }

  if (zone !== "Z") {
    const offsetHour = Number(offsetHourText);
    const offsetMinute = Number(offsetMinuteText);
    if (
      offsetHour > 14 ||
      offsetMinute > 59 ||
      (offsetHour === 14 && offsetMinute !== 0)
    ) {
      throw new Error("updatedAt contains an invalid timezone offset.");
    }
  }

  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error("updatedAt is not a valid date.");
  }
  return date.toISOString();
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

const documentRefSchema = z
  .string()
  .trim()
  .min(1, "documentRef cannot be empty.")
  .max(64, "documentRef must be 64 characters or fewer.")
  .refine((value) => !/[\u0000-\u001f\u007f-\u009f]/u.test(value), {
    message: "documentRef cannot contain control characters.",
  });

export const DocumentStatusChangedEventSchema = z
  .object({
    event: z.literal(EVENT_NAME),
    schemaVersion: z.literal(SCHEMA_VERSION),
    data: z
      .object({
        status: z.enum(DOCUMENT_STATUSES),
        updatedAt: timestampSchema,
        documentRef: documentRefSchema.optional(),
      })
      .strict(),
  })
  .strict();

export type DocumentStatusChangedEvent = z.infer<typeof DocumentStatusChangedEventSchema>;

export function parseDocumentStatusChangedEvent(input: unknown): DocumentStatusChangedEvent {
  return DocumentStatusChangedEventSchema.parse(input);
}
