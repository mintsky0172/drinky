import assert from "node:assert/strict";
import { test } from "node:test";
import { isExistingRecipe, recipeDocumentId } from "../seed/recipeIdentity";
import { drinkLabel, matchesDrink } from "../src/lib/recipeBrand";
import buildEntryPayload from "../src/features/entries/buildEntryPayload";

const latte = { name: "카페 라떼", id: "latte", brand: "mega" };
const other = { ...latte, brand: "starbucks" };

test("brand and name search distinguish same-name recipes", () => {
  assert.equal(drinkLabel(latte.name, latte.brand), "메가커피 · 카페 라떼");
  assert.equal(drinkLabel(latte.name, null), latte.name);
  assert.ok(matchesDrink(latte, "라떼 메가"));
  assert.ok(!matchesDrink(other, "라떼 메가"));
  assert.ok(matchesDrink(other, "STARBUCKS"));
});

test("seed IDs keep generic, branded and legacy references separate", () => {
  const existing = new Map([["latte", "메가커피"]]);
  assert.equal(recipeDocumentId({ id: "latte" }), "latte");
  assert.notEqual(recipeDocumentId(latte), recipeDocumentId(other));
  assert.ok(isExistingRecipe(latte, existing));
  assert.ok(!isExistingRecipe(other, existing));
  existing.set(recipeDocumentId(other), other.brand);
  assert.ok(isExistingRecipe(other, existing));
  assert.throws(() => isExistingRecipe({ id: "latte" }, existing));
});

test("the selected serving and brand survive edits independently of location and toppings", () => {
  const input = {
    date: new Date(), consumedAt: new Date(), drinkName: latte.name,
    unit: "ml" as const, amount: 200, brandLabel: "집",
    toppings: [{
      toppingId: "shot", name: "샷", brand: null, quantity: 1,
      servingLabel: "1회", calories: 5, caffeine: 30, sugar: 0,
      nutritionType: "official" as const, iconKey: null, iconUrl: null,
    }],
  };
  const first = buildEntryPayload({
    ...input, drinkId: recipeDocumentId(latte), recipeBrand: latte.brand,
    mlPerServing: 400, caffeineMgPerServing: 100, sugarGPerServing: 10,
    calorieKcalPerServing: 200,
  });
  const second = buildEntryPayload({
    ...input, drinkId: recipeDocumentId(other), recipeBrand: other.brand,
    mlPerServing: 200, caffeineMgPerServing: 80, sugarGPerServing: 12,
    calorieKcalPerServing: 150,
  });
  assert.equal(first.brandLabel, "집");
  assert.equal(first.recipeSnapshot?.brand, "mega");
  assert.equal(second.recipeSnapshot?.brand, "starbucks");
  assert.deepEqual([first.totalCaffeineMg, first.totalSugarG, first.totalCalorieKcal], [80, 5, 105]);
  assert.deepEqual([second.totalCaffeineMg, second.totalSugarG, second.totalCalorieKcal], [110, 12, 155]);
  const edited = buildEntryPayload({
    ...input, ...first.recipeSnapshot, recipeBrand: first.recipeSnapshot?.brand,
    drinkId: first.drinkId, unit: "cup", amount: 2,
  });
  assert.deepEqual(edited.recipeSnapshot, first.recipeSnapshot);
  assert.deepEqual([edited.totalMl, edited.totalCaffeineMg, edited.totalCalorieKcal], [800, 230, 405]);
});
