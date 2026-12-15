import { brandKey, drinkLabel, sizeKey } from "../../lib/recipeBrand";
import type { EntryDoc } from "../../types/drinky";
import type { GuestEntry } from "./repositories/guestEntriesRepository";
import { calculateToppingNutrition } from "../toppings/caculateToppingNutrition";
import { cupLabel } from "./recordForm";
import buildEntryPayload, { type BuildEntryInput } from "./buildEntryPayload";

type HistoryEntry = EntryDoc | GuestEntry;

// Only persist repeatable drink details. Dates, location and memo stay with the original entry.
export function quickDrink(entry: HistoryEntry) {
  const name = entry.drinkName?.trim();
  const amount = Number(entry.servings);
  if (!name || !Number.isFinite(amount) || amount <= 0) return null;
  const unit = entry.unit === "ml" ? "ml" : "cup";
  const toppings = entry.toppings ?? [];
  const brand = entry.recipeSnapshot?.brand ?? null;
  const sizeLabel = entry.sizeLabel ?? null;
  const extras = toppings.map(t => [t.toppingId, t.quantity] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  const id = JSON.stringify([entry.drinkId || name, brandKey(brand), sizeKey(sizeLabel), unit, amount, extras]);
  return {
    id, name, brand, sizeLabel, toppings, amount, unit: unit as EntryDoc["unit"],
    drinkId: entry.drinkId || null,
    recipeSnapshot: entry.recipeSnapshot ?? null,
    iconKey: entry.iconKey ?? "default",
    calendarIconUrl: entry.calendarIconUrl ?? null,
    isWaterOnly: !!entry.isWaterOnly,
    mlPerUnit: entry.mlPerUnit ?? 200,
    totalMl: entry.totalMl ?? 0,
    totalCaffeineMg: entry.totalCaffeineMg ?? 0,
    totalSugarG: entry.totalSugarG ?? 0,
    totalCalorieKcal: entry.totalCalorieKcal ?? 0,
  };
}

export type QuickDrink = NonNullable<ReturnType<typeof quickDrink>>;

export type FavoriteRecipe = Pick<BuildEntryInput,
  "sizeLabel" | "mlPerServing" | "caffeineMgPerServing" | "sugarGPerServing" |
  "calorieKcalPerServing" | "isWaterOnly"
> & {
  id: string;
  name: string;
  brand?: string | null;
  calendarIconKey?: string;
  ingredientIconUrl?: string | null;
};

// Match the same one-cup favorite created from history without writing an entry.
export function recipeFavorite(recipe: FavoriteRecipe) {
  if (!recipe.name.trim()) return null;
  const now = new Date();
  return quickDrink(buildEntryPayload({
    ...recipe, drinkName: recipe.name, drinkId: recipe.id, recipeBrand: recipe.brand,
    iconKey: recipe.calendarIconKey, calendarIconUrl: recipe.ingredientIconUrl,
    amount: 1, unit: "cup", date: now, consumedAt: now,
  }));
}

export function quickLists(entries: HistoryEntry[]) {
  // Both repositories supply newest first. Keep the newest snapshot on ties.
  const groups = new Map<string, { drink: QuickDrink; count: number }>();
  for (const entry of entries) {
    const drink = quickDrink(entry);
    if (!drink) continue;
    const group = groups.get(drink.id);
    if (group) group.count++;
    else groups.set(drink.id, { drink, count: 1 });
  }
  const rows = [...groups.values()];
  return {
    recent: rows.slice(0, 12).map(row => row.drink),
    frequent: rows.sort((a, b) => b.count - a.count).slice(0, 8).map(row => row.drink),
  };
}

export function quickDetails(drink: QuickDrink) {
  return [
    drink.unit === "cup" ? cupLabel(drink.amount) : `${drink.amount}mL`,
    ...drink.toppings.map(t => `${t.name} ${t.quantity}회`),
  ].join(" · ");
}

export function quickTitle(drink: QuickDrink) {
  return drinkLabel(drink.name, drink.brand, drink.sizeLabel);
}

export function repeatPayload(drink: QuickDrink, date: Date, now = new Date()) {
  const consumedAt = new Date(date);
  consumedAt.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
  const extras = calculateToppingNutrition(drink.toppings);
  const ratio = drink.unit === "cup" ? drink.amount : 1;
  // Old entries only have totals. Remove toppings before calculating per-serving values.
  const recipe = drink.recipeSnapshot ?? {
    mlPerServing: drink.unit === "cup" ? drink.mlPerUnit : drink.totalMl,
    caffeineMgPerServing: Math.max(0, drink.totalCaffeineMg - extras.caffeine) / ratio,
    sugarGPerServing: Math.max(0, drink.totalSugarG - extras.sugar) / ratio,
    calorieKcalPerServing: Math.max(0, drink.totalCalorieKcal - extras.calories) / ratio,
  };
  return buildEntryPayload({
    ...recipe, date, consumedAt, drinkId: drink.drinkId, drinkName: drink.name,
    recipeBrand: drink.brand, sizeLabel: drink.sizeLabel,
    iconKey: drink.iconKey, calendarIconUrl: drink.calendarIconUrl, isWaterOnly: drink.isWaterOnly,
    unit: drink.unit, amount: drink.amount, toppings: drink.toppings,
  });
}
