import type { EntryTopping } from "../../types/topping";
import type { Unit } from "../../types/drinky";

export function saveBlockReason(
  hasDrink: boolean, hasRecipe: boolean, sizeCount: number, amount: number, mlPerUnit = 1,
) {
  if (!hasDrink) return "기록할 음료를 먼저 선택해 주세요.";
  if (!hasRecipe) return sizeCount > 1
    ? "사이즈를 선택하면 저장할 수 있어요."
    : "선택 가능한 사이즈가 없어요. 음료를 다시 선택해 주세요.";
  if (!Number.isFinite(amount) || amount <= 0) return "마신 양을 0보다 크게 입력해 주세요.";
  if (Math.round(amount * mlPerUnit) < 1) return "마신 양을 1mL 이상 입력해 주세요.";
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
    location.trim(), Number(servings), unit, memo.trim(),
    toppings.map(t => [t.toppingId, t.quantity, t.calories, t.caffeine, t.sugar]),
  ]);
}

export function amountInput(text: string, unit: Unit) {
  const normalized = text.replace(",", ".");
  if (!(unit === "cup" ? /^\d*(\.\d{0,4})?$/ : /^\d*$/).test(normalized)) return null;
  if (Number(normalized) > 9999) return null;
  return normalized.startsWith(".") ? "0" + normalized : normalized;
}

export function stepAmount(amount: number, unit: Unit, direction: -1 | 1) {
  const step = unit === "cup" ? 0.5 : 50;
  const minimum = unit === "cup" ? 0.5 : 1;
  const next = Number((amount + direction * step).toFixed(4));
  return Math.min(9999, Math.max(minimum, next));
}

export function convertAmount(amount: number, target: Unit, mlPerCup: number) {
  if (target === "ml") return Math.max(1, Math.round(amount * mlPerCup));
  // Recover half cups exactly when a serving has an odd number of millilitres.
  const cups = amount / mlPerCup;
  const nearestHalf = Math.round(cups * 2) / 2;
  return Math.round(nearestHalf * mlPerCup) === amount ? nearestHalf : Number(cups.toFixed(4));
}

export function cupLabel(servings: number) {
  return `${Number(servings.toFixed(4))}잔`;
}
