import type { EntryTopping } from "../../types/topping";
import type { Unit } from "../../types/drinky";

export function saveBlockReason(
  hasDrink: boolean, hasRecipe: boolean, sizeCount: number, amount: number,
) {
  if (!hasDrink) return "기록할 음료를 먼저 선택해 주세요.";
  if (!hasRecipe) return sizeCount > 1
    ? "사이즈를 선택하면 저장할 수 있어요."
    : "선택 가능한 사이즈가 없어요. 음료를 다시 선택해 주세요.";
  if (!Number.isFinite(amount) || amount <= 0) return "마신 양을 0보다 크게 입력해 주세요.";
  return null;
}

// Compare editable values only. Catalog refreshes and opening a picker aren't edits.
export function recordEditKey(draft: {
  recipe: {
    id: string;
    sizeLabel?: string | null;
    mlPerServing?: number;
    caffeineMgPerServing?: number | null;
    sugarGPerServing?: number | null;
    calorieKcalPerServing?: number | null;
  } | null;
  date: Date;
  consumedAt: Date;
  location: string;
  servings: string;
  unit: Unit;
  memo: string;
  toppings: EntryTopping[];
}) {
  const { recipe, date, consumedAt, location, servings, unit, memo, toppings } = draft;
  return JSON.stringify([
    recipe?.id, recipe?.sizeLabel, recipe?.mlPerServing, recipe?.caffeineMgPerServing,
    recipe?.sugarGPerServing, recipe?.calorieKcalPerServing,
    date.getFullYear(), date.getMonth(), date.getDate(),
    consumedAt.getHours(), consumedAt.getMinutes(),
    location.trim(), servings, unit, memo.trim(),
    toppings.map(t => [t.toppingId, t.quantity, t.calories, t.caffeine, t.sugar]),
  ]);
}
