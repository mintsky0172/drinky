import { brandLabel, drinkLabel } from "../../lib/recipeBrand";
import type { EntryDoc } from "../../types/drinky";
import { cupLabel } from "./recordForm";

type HomeEntry = Pick<EntryDoc, "drinkName" | "unit" | "servings" | "totalMl" | "recipeSnapshot" | "sizeLabel" | "toppings"> & {
  id: string;
  consumedAt: EntryDoc["consumedAt"] | string | Date;
};

export function goalPercent(value: number, goal: number) {
  if (!(goal > 0) || !Number.isFinite(value / goal)) return null;
  return Math.round((value / goal) * 100);
}

function entryTime(value: HomeEntry["consumedAt"]) {
  const date = typeof value === "string" || value instanceof Date ? new Date(value) : value?.toDate?.();
  return date?.getTime() || 0;
}

export function groupDayDrinks(entries: HomeEntry[]) {
  const groups = new Map<string, {
    name: string;
    total: number;
    unit: HomeEntry["unit"];
    records: { id: string; time: string; detail: string }[];
  }>();
  const newestFirst = [...entries].sort((a, b) => entryTime(b.consumedAt) - entryTime(a.consumedAt));
  for (const entry of newestFirst) {
    const name = drinkLabel(entry.drinkName || "알 수 없는 음료", null, entry.sizeLabel);
    const unit = entry.unit ?? "cup";
    const amount = Number(unit === "cup" ? entry.servings : entry.totalMl) || 0;
    const key = JSON.stringify([brandLabel(entry.recipeSnapshot?.brand), name, unit]);
    const group = groups.get(key) ?? { name, unit, total: 0, records: [] };
    const timestamp = entryTime(entry.consumedAt);
    const date = new Date(timestamp);
    const time = timestamp
      ? [date.getHours(), date.getMinutes()].map(n => String(n).padStart(2, "0")).join(":")
      : "시간 미상";
    const detail = [
      unit === "cup" ? cupLabel(amount) : `${amount}mL`,
      ...(entry.toppings ?? []).map(t => `${t.name} ${t.quantity}회`),
    ].join(" · ");
    group.total += amount;
    group.records.push({ id: entry.id, time, detail });
    groups.set(key, group);
  }
  return Array.from(groups, ([key, group]) => ({
    key, name: group.name, records: group.records,
    servingsText: group.unit === "cup" ? cupLabel(group.total) : `${Math.round(group.total)}mL`,
  }));
}
