// Formats a UTC offset given in minutes east of UTC (e.g. 330 for UTC+05:30)
// as "+HH:MM" / "-HH:MM", the form used in ISO 8601 timestamps.
export const formatTimezoneOffset = (offsetMinutes: number): string => {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absMinutes = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absMinutes / 60)).padStart(2, "0");
  const minutes = String(absMinutes % 60).padStart(2, "0");
  return `${sign}${hours}:${minutes}`;
};
