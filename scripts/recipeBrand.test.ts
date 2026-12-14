import assert from "node:assert/strict";
import { test } from "node:test";
import { isExistingRecipe, recipeDocumentId } from "../seed/recipeIdentity";
import { brandOptions, drinkLabel, groupDrinkResults, matchesDrink, multiBrandNames, recipesForBrand } from "../src/lib/recipeBrand";
import { duplicateBrands, existingVariant, newVariant, prepareVariants } from "../src/features/admin/recipeVariants";
import { calculateToppingNutrition } from "../src/features/toppings/caculateToppingNutrition";
import buildEntryPayload, { calculateEntryNutrition } from "../src/features/entries/buildEntryPayload";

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

test("the dropdown groups brand aliases and keeps the saved brand and generic option", () => {
  const options = brandOptions(
    [latte, { ...latte, brand: "메가커피" }, { name: "물" }],
    other,
  );
  assert.deepEqual(options.map((option) => option.label), ["공통", "메가커피", "스타벅스"]);
});

test("brand-first selection filters recipes and only a unique same-name recipe switches directly", () => {
  const target = { ...other, id: "new", name: "카페라떼", mlPerServing: 355 };
  const catalog = [latte, target];
  assert.deepEqual(recipesForBrand(catalog, "starbucks", null).available, [target]);
  assert.equal(recipesForBrand(catalog, "starbucks", latte).match, target);
  assert.equal(recipesForBrand(catalog, "starbucks", { name: "라떼" }).match, null);
  const large = { ...target, id: "large", mlPerServing: 470 };
  assert.equal(recipesForBrand([...catalog, large], "starbucks", latte).match, null);
});

test("admin variants keep independent nutrition through the brand dropdown", () => {
  const { variants, errors } = prepareVariants([
    { ...newVariant(0, "mega"), mlPerServing: "500", caffeineMgPerServing: "120",
      sugarGPerServing: "10.5", calorieKcalPerServing: "210" },
    { ...newVariant(1, "스타벅스"), mlPerServing: "355", caffeineMgPerServing: "75",
      sugarGPerServing: "8", calorieKcalPerServing: "140" },
  ]);
  assert.deepEqual(errors, []);
  const recipes = variants.map((variant) => ({ name: "카페라떼", ...variant }));
  assert.equal(brandOptions(recipes, null).length, 2);
  assert.equal(recipes[0].sugarGPerServing, 10.5);
  const selected = recipesForBrand(recipes, "starbucks", recipes[0]).match;
  assert.deepEqual(selected, {
    name: "카페라떼", brand: "스타벅스", mlPerServing: 355,
    caffeineMgPerServing: 75, sugarGPerServing: 8, calorieKcalPerServing: 140,
  });
});

test("admin rejects duplicate brands, missing selections and invalid nutrition", () => {
  const valid = { ...newVariant(0), brand: "메가커피", mlPerServing: "400" };
  const second = { ...valid, id: 1 };
  for (const patch of [
    { brand: " MEGA " }, { brand: "" }, { brand: "공차", mlPerServing: "0" },
    { brand: "공차", sugarGPerServing: "-1" },
    { brand: "공차", calorieKcalPerServing: "NaN" },
  ]) {
    assert.ok(prepareVariants([valid, { ...second, ...patch }]).errors.length);
  }
  const generic = prepareVariants([valid, { ...second, brand: "공통" }]);
  assert.deepEqual(generic.errors, []);
  assert.equal(generic.variants[1].brand, "");
  assert.equal(generic.variants[1].caffeineMgPerServing, 0);
  assert.deepEqual(prepareVariants([{ ...valid, brand: "" }]).errors, []);
});

test("editing a generic drink keeps it alongside two new branded recipes", () => {
  const original = existingVariant({ brand: null, mlPerServing: 300, sugarGPerServing: 4.5 });
  const { variants, errors } = prepareVariants([
    original,
    { ...newVariant(1, "mega"), mlPerServing: "500" },
    { ...newVariant(2, "starbucks"), mlPerServing: "355" },
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(variants.map((v) => [v.brand, v.mlPerServing]), [
    ["", 300], ["메가커피", 500], ["스타벅스", 355],
  ]);
  assert.equal(variants[0].sugarGPerServing, 4.5);
});

test("edits detect saved brand aliases and common recipes", () => {
  const original = existingVariant({ brand: "mega", mlPerServing: 500 });
  assert.equal(original.brand, "메가커피");
  assert.deepEqual(
    duplicateBrands([original, { brand: "" }, { brand: "공차" }], [{ brand: "MEGA" }, { brand: null }]),
    ["메가커피", "공통"],
  );
});

test("search groups multi-brand drinks, preserving sort order and individual recipe choices", () => {
  const a = { ...latte, id: "a", mlPerServing: 500 };
  const b = { ...other, id: "b", name: "카페라떼", mlPerServing: 355 };
  const iced = { ...a, id: "iced", name: "아이스 카페 라떼" };
  const catalog = [b, iced, a];
  const multiple = multiBrandNames(catalog);
  const rows = groupDrinkResults(catalog, multiple);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].hideBrand, true);
  assert.deepEqual(rows[0].choices, [b, a]);
  assert.equal(rows[1].hideBrand, false);
  assert.equal(rows[1].item, iced);
  const filtered = groupDrinkResults(catalog.filter((r) => matchesDrink(r, "스타벅스")), multiple);
  assert.equal(filtered[0].hideBrand, true);
  assert.deepEqual(filtered[0].choices, [b]);
});

test("generic and branded recipes share a row, while brand aliases alone do not hide labels", () => {
  const common = { ...latte, id: "common", brand: null };
  const catalog = [common, latte];
  const rows = groupDrinkResults(catalog, multiBrandNames(catalog));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].hideBrand, true);
  assert.equal(multiBrandNames([latte, { ...latte, brand: "메가커피" }]).size, 0);
});

test("nutrition preview and saved totals agree for cups, mL and repeated toppings", () => {
  const recipe = {
    mlPerServing: 400, calorieKcalPerServing: 150,
    caffeineMgPerServing: 100, sugarGPerServing: 10.5,
  };
  const toppings = [{
    toppingId: "shot", name: "샷", brand: null, quantity: 2,
    servingLabel: "1회", calories: 5, caffeine: 30, sugar: null,
    nutritionType: "official" as const, iconKey: null, iconUrl: null,
  }];
  const extras = calculateToppingNutrition(toppings);
  assert.equal(extras.hasUnknownNutrition, true);
  for (const [unit, amount, expected] of [
    ["cup", 2, [800, 310, 260, 21]],
    ["ml", 200, [200, 85, 110, 5]],
  ] as const) {
    const preview = calculateEntryNutrition(recipe, unit, amount, extras);
    const saved = buildEntryPayload({
      ...recipe, drinkName: "라떼", date: new Date(), consumedAt: new Date(),
      unit, amount, toppings,
    });
    for (const result of [preview, saved]) {
      assert.deepEqual([
        result.totalMl, result.totalCalorieKcal, result.totalCaffeineMg, result.totalSugarG,
      ], expected);
    }
  }
});
