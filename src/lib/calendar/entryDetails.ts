import { brandLabel } from "../recipeBrand";

export function consumedTime(value: string | Date | { toDate(): Date } | null | undefined) {
  const date = typeof value === "string" || value instanceof Date ? new Date(value) : value?.toDate?.();
  return date && Number.isFinite(date.getTime()) ? date.getTime() : null;
}

export function entryDetails(brand?: string | null, size?: string | null, time?: number | null) {
  let clock = "";
  if (time != null) {
    const date = new Date(time);
    const hour = date.getHours();
    clock = `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
  return [brandLabel(brand), size?.trim(), clock].filter(Boolean).join(" · ");
}
