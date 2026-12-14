import type { EntryDoc } from "../../types/drinky";
import { hasUnknownToppingNutritiion } from "../toppings/hasUnknownToppingNutrition";

export function hasIncompleteNutrition(entries: Pick<EntryDoc, "recipeSnapshot" | "toppings">[]) {
  return hasUnknownToppingNutritiion(entries) || entries.some(({ recipeSnapshot: recipe }) =>
    recipe != null && (
      recipe.calorieKcalPerServing == null ||
      recipe.caffeineMgPerServing == null ||
      recipe.sugarGPerServing == null
    ),
  );
}
