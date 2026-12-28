import type { ShoppingListRecurrence } from "@/types/ShoppingList";

const DAY_MS = 24 * 60 * 60 * 1000;

export function getShoppingListRecurrenceLabel(
  interval: ShoppingListRecurrence
): string {
  switch (interval) {
    case "weekly":
      return "Weekly";
    case "biweekly":
      return "Every 2 weeks";
    case "monthly":
      return "Monthly";
  }
}

function toUtcDate(value: string | Date): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new RangeError("Invalid shopping-list recurrence date");
    }

    return new Date(
      Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())
    );
  }

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    return new Date(
      Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    );
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new RangeError("Invalid shopping-list recurrence date");
  }

  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
  );
}

function formatUtcDate(date: Date): string {
  return [
    date.getUTCFullYear(),
    `${date.getUTCMonth() + 1}`.padStart(2, "0"),
    `${date.getUTCDate()}`.padStart(2, "0"),
  ].join("-");
}

function monthlyOccurrence(anchor: Date, monthOffset: number): Date {
  const monthStart = new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + monthOffset, 1)
  );
  const lastDay = new Date(
    Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const day = Math.min(anchor.getUTCDate(), lastDay);

  return new Date(
    Date.UTC(
      monthStart.getUTCFullYear(),
      monthStart.getUTCMonth(),
      day
    )
  );
}

export function getNextRecurrenceDate(
  anchorDate: string | Date,
  interval: ShoppingListRecurrence,
  afterDate: string | Date
): string {
  const anchor = toUtcDate(anchorDate);
  const after = toUtcDate(afterDate);
  if (anchor > after) return formatUtcDate(anchor);

  if (interval === "monthly") {
    let monthOffset =
      (after.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
      after.getUTCMonth() -
      anchor.getUTCMonth();

    while (true) {
      const occurrence = monthlyOccurrence(anchor, monthOffset);
      if (occurrence > after) return formatUtcDate(occurrence);
      monthOffset += 1;
    }
  }

  const intervalDays = interval === "weekly" ? 7 : 14;
  const elapsedDays = Math.floor((after.getTime() - anchor.getTime()) / DAY_MS);
  const occurrencesToAdvance = Math.max(
    1,
    Math.floor(elapsedDays / intervalDays) + 1
  );
  const next = new Date(anchor);
  next.setUTCDate(next.getUTCDate() + occurrencesToAdvance * intervalDays);
  return formatUtcDate(next);
}
