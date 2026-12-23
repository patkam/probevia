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
