import type { EntryDoc } from "../../types/drinky";

type NutritionEntry = Pick<EntryDoc, "recipeSnapshot" | "toppings">;

export function missingNutrients(entries: NutritionEntry[]) {
  const missing = { caffeine: false, sugar: false, calorie: false };
  for (const { recipeSnapshot, toppings } of entries) {
    // Older records without a snapshot only retain the totals.
    if (recipeSnapshot) {
      missing.caffeine ||= recipeSnapshot.caffeineMgPerServing == null;
      missing.sugar ||= recipeSnapshot.sugarGPerServing == null;
      missing.calorie ||= recipeSnapshot.calorieKcalPerServing == null;
    }
    for (const topping of toppings ?? []) {
      missing.caffeine ||= topping.caffeine == null;
      missing.sugar ||= topping.sugar == null;
      missing.calorie ||= topping.calories == null;
    }
  }
  return missing;
}

export function hasIncompleteNutrition(entries: NutritionEntry[]) {
  return Object.values(missingNutrients(entries)).some(Boolean);
}
