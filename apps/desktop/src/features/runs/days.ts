export function startOfDay(day: string, daysLater = 0): string | undefined {
  const [year = 0, month = 0, date = 0] = day.split("-").map(Number);
  if (year < 1000) return undefined;
  return new Date(year, month - 1, date + daysLater).toISOString();
}

export function daysAgo(days: number): string {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - days,
  ).toISOString();
}

export function lastDays(count: number): string[] {
  const now = new Date();
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - (count - 1 - index),
    );
    return [day.getFullYear(), day.getMonth() + 1, day.getDate()]
      .map((part) => String(part).padStart(2, "0"))
      .join("-");
  });
}
