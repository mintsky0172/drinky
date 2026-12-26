import { ingredientCatalog, mergeIngredientIcons, iconSections } from "../src/features/entries/ingredientCatalog";
import assert from "node:assert/strict";
import { test } from "node:test";
import { isExistingRecipe, recipeDocumentId } from "../seed/recipeIdentity";
import {
  brandLabel, brandOptions, distinctBrandChoices, drinkLabel, groupDrinkResults, matchesDrink,
  multiBrandNames, recipesForBrand, recipeSizes, groupSearchResults, resolveSizeSelection, sizeDescription, sortByBrandLabel,
} from "../src/lib/recipeBrand";
import { groupSearchFieldSources, mergeSearchFields, adminRecipeGroups, recipeRecordCount, renameBrand, missingNutrition, newSize, duplicateBrands, existingVariant, newVariant, prepareVariants, sortByBrandAndVolume, sortEditDrafts } from "../src/features/admin/recipeVariants";
import { calculateToppingNutrition } from "../src/features/toppings/caculateToppingNutrition";
import { recipeFavorite, quickDrink, quickLists, quickDetails, repeatPayload } from "../src/features/entries/quickDrinks";
import { amountInput, convertAmount, cupLabel, recordEditKey, saveBlockReason, stepAmount } from "../src/features/entries/recordForm";
import { consumedTime, entryDetails } from "../src/lib/calendar/entryDetails";
import { addMonths, toDateKey } from "../src/lib/calendar/calendarUtils";
import { dayIconKey, dayIcons } from "../src/features/entries/dayIcons";
import { goalPercent, groupDayDrinks } from "../src/features/entries/homeOverview";
import { hasIncompleteNutrition, missingNutrients } from "../src/features/entries/hasIncompleteNutrition";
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

test("the dropdown only lists registered brands for this drink across all sizes", () => {
  const catalog = [
    { ...latte, sizeLabel: "S" },
    { ...latte, brand: "메가커피", sizeLabel: "L" },
    { ...other, name: "카페라떼" },
    { name: "물" },
    { name: "아이스 카페 라떼", brand: "paik" },
  ];
  const labels = brandOptions(catalog, latte).map((option) => option.label);
  assert.deepEqual(labels, ["메가커피", "스타벅스"]);
  assert.deepEqual(brandOptions(catalog, { name: "물" }), [{ key: "", label: "공통" }]);
  assert.deepEqual(brandOptions(catalog, { name: "단종 메뉴", brand: "공차" }), []);
  assert.equal(brandOptions(catalog, null).length, 4);
});

test("the common option requires a matching unbranded recipe", () => {
  const options = brandOptions([latte, { name: "카페라떼", brand: null }], other);
  assert.deepEqual(options.map((option) => option.label), ["공통", "메가커피"]);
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
  assert.equal(generic.variants[1].brand, "브랜드 없음");
  assert.equal(generic.variants[1].caffeineMgPerServing, null);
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
    ["브랜드 없음", 300], ["메가커피", 500], ["스타벅스", 355],
  ]);
  assert.equal(variants[0].sugarGPerServing, 4.5);
});

test("edits detect saved brand aliases and common recipes", () => {
  const original = existingVariant({ brand: "mega", mlPerServing: 500 });
  assert.equal(original.brand, "메가커피");
  assert.deepEqual(
    duplicateBrands([original, { brand: "" }, { brand: "공차" }], [{ brand: "MEGA" }, { brand: null }]),
    ["메가커피", "브랜드 없음"],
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

test("admin groups matching names across brands and sizes, retaining each editable ID", () => {
  const recipes = [
    { ...latte, id: "large", name: "카페라떼", isPublic: false },
    { ...latte, id: "iced", name: "아이스 카페라떼", isPublic: true },
    { ...latte, id: "small", isPublic: true },
    { ...other, id: "other", isPublic: true },
  ];
  const rows = groupDrinkResults(recipes, "allNames");
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].choices.map((r) => r.id), ["large", "small", "other"]);
  assert.equal(rows[1].item.id, "iced");
  const visible = groupDrinkResults(recipes.filter((r) => r.isPublic), "allNames");
  assert.deepEqual(visible[1].choices.map((r) => r.id), ["small", "other"]);
  assert.equal(visible[1].key, rows[0].key);
  const singleBrand = groupDrinkResults(recipes.filter((r) => r.brand === "mega"), "allNames");
  assert.deepEqual(singleBrand[0].choices.map((r) => r.id), ["large", "small"]);
});

test("bulk edit updates only changed fields on the right saved IDs, including hidden sizes", () => {
  const saved = [
    { id: "small", brand: "mega", mlPerServing: 300, sugarGPerServing: 4 },
    { id: "large", brand: "메가커피", mlPerServing: 500, isPublic: false, sugarGPerServing: 9 },
    { id: "generic", brand: null, mlPerServing: 350 },
    { id: "other", brand: "starbucks", mlPerServing: 355, calorieKcalPerServing: 125 },
  ];
  const drafts = saved.map(existingVariant);
  assert.deepEqual(prepareVariants(drafts, saved).edits, []);
  drafts[0].sugarGPerServing = "4.5";
  drafts[1].calorieKcalPerServing = "0";
  drafts[3].mlPerServing = "360";
  drafts.push({ ...newVariant(5, "이디야"), mlPerServing: "400" });
  const result = prepareVariants(drafts, saved);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.variants.map((row) => row.brand), ["메가커피", "이디야"]);
  assert.deepEqual(result.edits, [
    { id: "small", changes: { sugarGPerServing: 4.5 } },
    { id: "large", changes: { calorieKcalPerServing: 0 },
      recalculate: { mlPerServing: 500, calorieKcalPerServing: 0 } },
    { id: "other", changes: { mlPerServing: 360 },
      recalculate: { mlPerServing: 360, calorieKcalPerServing: 125 } },
  ]);
});

test("bulk validation permits existing same-brand sizes but rejects duplicates and invalid edits", () => {
  const saved = [
    { id: "one", brand: "mega", mlPerServing: 300 },
    { id: "two", brand: "mega", mlPerServing: 450 },
  ];
  const drafts = saved.map(existingVariant);
  assert.deepEqual(prepareVariants(drafts, saved).errors, []);
  drafts[1].caffeineMgPerServing = "-1";
  drafts.push({ ...newVariant(2, "메가커피"), mlPerServing: "500" });
  const result = prepareVariants(drafts, saved);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /2번.*카페인/);
  assert.match(result.errors[1], /3번.*중복/);
});

test("sizes have independent nutrition, remain one search row and save the chosen size", () => {
  const small = { ...newVariant(0, "mega"), sizeLabel: " S ", mlPerServing: "300",
    caffeineMgPerServing: "100", calorieKcalPerServing: "140", sugarGPerServing: "10" };
  const large = { ...small, id: 1, sizeLabel: "라지", mlPerServing: "600",
    caffeineMgPerServing: "120", calorieKcalPerServing: "230", sugarGPerServing: "18" };
  const { variants, errors } = prepareVariants([small, large]);
  assert.deepEqual(errors, []);
  const recipes = variants.map((v, index) => ({ ...v, id: String(index), name: "라떼" }));
  const rows = groupDrinkResults(recipes, multiBrandNames(recipes));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].hideBrand, false);
  assert.equal(rows[0].choices.length, 2);
  const [first, second] = recipeSizes([...recipes].reverse(), recipes[0]);
  assert.equal(sizeDescription(first), "S · 300mL");
  assert.equal(sizeDescription(second), "라지 · 600mL");
  assert.ok(matchesDrink(second, "메가 라떼 라지"));
  const input = { ...second, drinkName: second.name, recipeBrand: second.brand,
    drinkId: second.id, date: new Date(), consumedAt: new Date() };
  const cup = buildEntryPayload({ ...input, unit: "cup", amount: 1 });
  assert.equal(cup.drinkId, "1");
  assert.equal(cup.sizeLabel, "라지");
  assert.deepEqual([cup.totalMl, cup.totalCaffeineMg, cup.totalSugarG, cup.totalCalorieKcal], [600, 120, 18, 230]);
  const half = buildEntryPayload({ ...input, unit: "ml", amount: 300 });
  assert.deepEqual([half.totalCaffeineMg, half.totalSugarG, half.totalCalorieKcal], [60, 9, 115]);
  assert.equal(buildEntryPayload({ ...input, unit: "cup", amount: 1, sizeLabel: "" }).sizeLabel, null);
});

test("size names are unique per brand and may be assigned to existing default recipes", () => {
  const saved = [{ id: "a", brand: "mega", mlPerServing: 355 },
    { id: "b", brand: "starbucks", mlPerServing: 355, sizeLabel: "Tall" }];
  const [a, b] = saved.map(existingVariant);
  a.sizeLabel = "Tall";
  const size = { ...newVariant(2, "메가커피"), sizeSourceId: 0, sizeLabel: "Grande", mlPerServing: "473" };
  const result = prepareVariants([a, size, b], saved);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.edits, [{ id: "a", changes: { sizeLabel: "Tall" } }]);
  assert.deepEqual(result.sources, [undefined, 0]);
  assert.ok(prepareVariants([a, { ...size, sizeLabel: " tall " }, b], saved).errors.length);
  assert.deepEqual(duplicateBrands([size], saved), []);
  assert.deepEqual(duplicateBrands([b], saved), ["스타벅스 Tall"]);
  b.sizeLabel = "";
  assert.deepEqual(prepareVariants([b], saved).edits[0].changes, { sizeLabel: null });
});

test("size choices stay within the same brand and drink and preserve the edited snapshot", () => {
  const picked = { ...latte, id: "a", sizeLabel: "M", mlPerServing: 400 };
  const choices = [ { ...picked, mlPerServing: 450 }, { ...picked, id: "b", sizeLabel: "S", mlPerServing: 300 },
    { ...picked, id: "c", brand: "starbucks" }, { ...picked, id: "d", name: "아이스 라떼" } ];
  assert.deepEqual(recipeSizes(choices, picked).map((r) => r.mlPerServing), [300, 400]);
  assert.deepEqual(recipeSizes(choices, picked, "starbucks").map((r) => r.id), ["c"]);
});

test("search offers one choice per brand, with size selected only in the record form", () => {
  const large = { ...latte, id: "large", sizeLabel: "L", mlPerServing: 600 };
  const small = { ...latte, id: "small", name: "카페라떼", brand: "메가커피", sizeLabel: "S", mlPerServing: 300 };
  const only = { ...other, id: "single", sizeLabel: "Tall", mlPerServing: 355 };
  const recipes = [large, small, only];
  const [row] = groupDrinkResults(recipes, multiBrandNames(recipes));
  const choices = distinctBrandChoices(row.choices);
  assert.equal(choices.length, 2);
  assert.equal(distinctBrandChoices([large, small]).length, 1);
  const { name, brand } = choices[0];
  const pending = resolveSizeSelection(recipes, { name, brand });
  assert.equal(pending.picked, null);
  assert.deepEqual(pending.sizes.map((s) => s.id), ["small", "large"]);
  assert.equal(resolveSizeSelection(recipes, pending.sizes[1]).picked, large);
  assert.equal(resolveSizeSelection(recipes, { name, brand: only.brand }).picked, only);
});

test("size selection keeps snapshots and never picks an arbitrary default for common drinks", () => {
  const saved = { id: "old", name: "라떼", brand: null, sizeLabel: "M", mlPerServing: 350 };
  const otherSize = { ...saved, id: "large", sizeLabel: "L", mlPerServing: 500 };
  const catalog = [{ ...saved, mlPerServing: 375 }, otherSize];
  assert.equal(resolveSizeSelection(catalog, { name: "라떼", brand: "" }).picked, null);
  assert.equal(resolveSizeSelection(catalog, saved).picked, saved);
  assert.deepEqual(resolveSizeSelection([otherSize], saved).sizes, [saved, otherSize]);
});

test("search orders distinct brands by Korean display name regardless of drink sort order", () => {
  const rows = ["compose", "스타벅스", "mega", "공차", "메가커피", null, "paik"]
    .map((brand) => ({ name: "라떼", brand }));
  for (const items of [rows, [...rows].reverse()]) {
    const labels = distinctBrandChoices(items).map((item) => brandLabel(item.brand) || "공통");
    assert.deepEqual(labels, ["공차", "공통", "메가커피", "빽다방", "스타벅스", "컴포즈커피"]);
  }
});

test("search and record pin 브랜드 없음 once while admin keeps Korean order", () => {
  const rows = ["mega", "브랜드 없음", "공차", "브랜드 없음", "starbucks"]
    .map((brand, i) => ({ name: "라떼", brand, sizeLabel: String(i) }));
  const expected = ["브랜드 없음", "공차", "메가커피", "스타벅스"];
  for (const items of [rows, [...rows].reverse()]) {
    assert.deepEqual(distinctBrandChoices(items).map(r => brandLabel(r.brand)), expected);
    for (const picked of [null, rows[0]]) {
      assert.deepEqual(brandOptions(items, picked).map(r => r.label), expected);
    }
  }
  assert.equal(sortByBrandLabel(rows)[0].brand, "공차");
});

test("expanded admin rows sort by Korean brand label without dropping sizes or reordering drinks", () => {
  const groups = groupDrinkResults([
    { id: "c", name: "라떼", brand: "compose" },
    { id: "water", name: "물", brand: null },
    { id: "m1", name: "라떼", brand: "메가커피", sizeLabel: "L" },
    { id: "s", name: "라떼", brand: "starbucks" },
    { id: "m2", name: "라떼", brand: "mega", sizeLabel: "S" },
  ], "allNames");
  const sorted = sortByBrandLabel(groups[0].choices);
  assert.deepEqual(sorted.map((row) => row.id), ["m1", "m2", "s", "c"]);
  assert.deepEqual(groups.map((group) => group.item.id), ["c", "water"]);
  assert.equal(groups[0].choices[0].id, "c");
});

test("editor sorts all brands while keeping the opened recipe and new size linked to their IDs", () => {
  const saved = [
    { id: "opened", brand: "compose", mlPerServing: 500 },
    { id: "other", brand: "mega", mlPerServing: 350 },
    { id: "common", brand: null, mlPerServing: 400 },
  ];
  const drafts = saved.map(existingVariant);
  drafts[1].sugarGPerServing = "7";
  drafts.push({ ...newVariant(3, "mega"), sizeLabel: "L", sizeSourceId: 1, mlPerServing: "650" });
  const sorted = sortEditDrafts(drafts, saved.length);
  assert.deepEqual(sorted.map((row) => row.id), [1, 3, 2, 0]);
  const result = prepareVariants(sorted, saved);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.variants.map((row) => row.brand), ["컴포즈커피", "메가커피"]);
  assert.deepEqual(result.sources, [undefined, 1]);
  assert.deepEqual(result.edits, [{ id: "other", changes: { sugarGPerServing: 7 } }]);
  sorted[0].mlPerServing = "-1";
  assert.match(prepareVariants(sorted, saved).errors[0], /^1번 메가커피/);
});

test("new brands keep insertion order through blur, size edits and validation until saved", () => {
  const first = { ...newVariant(0, "스타벅스"), mlPerServing: "350" };
  const second = { ...newVariant(1), mlPerServing: "500" };
  const ids = (rows: { id: number }[]) => rows.map(row => row.id);
  for (const brand of ["", "ㄱ", "공", "공차"]) {
    const rows = [first, { ...second, brand },
      { ...newVariant(2, brand), sizeSourceId: 1, sizeLabel: "S", mlPerServing: "300" },
      newVariant(3, "가나다")];
    for (const savedCount of [0, 1]) {
      const displayed = sortEditDrafts(rows, savedCount);
      assert.deepEqual(ids(displayed), [0, 2, 1, 3]);
      assert.equal(displayed[2].brand, brand);
      assert.ok(prepareVariants(displayed).errors.length);
      assert.deepEqual(ids(sortEditDrafts(rows, savedCount)), [0, 2, 1, 3]);
    }
    if (brand === "공차") {
      rows[3].mlPerServing = "400";
      const result = prepareVariants(sortEditDrafts(rows, 0));
      assert.deepEqual(result.errors, []);
      const reloaded = result.variants.map(existingVariant);
      assert.deepEqual(sortEditDrafts(reloaded, reloaded.length).map(row => row.brand),
        ["가나다", "공차", "공차", "스타벅스"]);
    }
  }
});

test("editor orders sizes numerically within each brand and moves rows only after editing", () => {
  const drafts = [
    { ...newVariant(0, "mega"), mlPerServing: "1000" },
    { ...newVariant(1, "starbucks"), mlPerServing: "200" },
    newVariant(2, "메가커피"),
    { ...newVariant(3, "메가커피"), mlPerServing: "355.5" },
    { ...newVariant(4, "mega"), mlPerServing: "355" },
  ];
  const ids = (rows: typeof drafts) => rows.map((row) => row.id);
  assert.deepEqual(ids(sortEditDrafts(drafts, drafts.length)), [4, 3, 0, 2, 1]);
  const focused = drafts[0];
  drafts[0] = { ...focused, mlPerServing: "250" };
  assert.deepEqual(ids(sortEditDrafts(drafts, drafts.length, focused)), [4, 3, 0, 2, 1]);
  assert.deepEqual(ids(sortEditDrafts(drafts, drafts.length)), [0, 4, 3, 2, 1]);
});

test("expanded menu groups keep brand order and sort sizes by volume with missing values last", () => {
  const rows = [
    { id: "tall", brand: "starbucks", mlPerServing: 355 },
    { id: "unknown", brand: "mega" },
    { id: "large", brand: "메가커피", mlPerServing: 1000 },
    { id: "small", brand: "mega", mlPerServing: 450 },
    { id: "short", brand: "스타벅스", mlPerServing: 237 },
  ];
  assert.deepEqual(sortByBrandAndVolume(rows).map((row) => row.id),
    ["small", "large", "unknown", "short", "tall"]);
  assert.equal(rows[0].id, "tall");
});

test("record size dropdown sorts by mL before and after selection with unknown sizes last", () => {
  const drink = { name: "라떼", brand: "mega" };
  const large = { ...drink, id: "large", mlPerServing: 1000 };
  const recipes = [
    { ...drink, id: "unknown", mlPerServing: undefined },
    large,
    { ...drink, id: "middle", mlPerServing: 473 },
    { ...drink, id: "small", mlPerServing: 355 },
  ];
  for (const choice of [drink, large]) {
    const result = resolveSizeSelection(recipes, choice);
    assert.deepEqual(result.sizes.map((item) => item.id), ["small", "middle", "large", "unknown"]);
    assert.equal(result.picked, choice === large ? large : null);
  }
});

test("unknown nutrients remain distinct from explicit zero after editing a record", () => {
  const input = {
    date: new Date(), consumedAt: new Date(), drinkName: latte.name,
    unit: "cup" as const, amount: 1, caffeineMgPerServing: 0, sugarGPerServing: null,
  };
  const record = buildEntryPayload(input);
  assert.equal(record.recipeSnapshot?.caffeineMgPerServing, 0);
  assert.equal(record.recipeSnapshot?.sugarGPerServing, null);
  assert.equal(record.recipeSnapshot?.calorieKcalPerServing, null);
  assert.equal(record.totalCalorieKcal, 0);
  assert.ok(hasIncompleteNutrition([record]));
  const zero = buildEntryPayload({ ...input, sugarGPerServing: 0, calorieKcalPerServing: 0 });
  assert.equal(hasIncompleteNutrition([zero]), false);
  const edited = buildEntryPayload({ ...input, ...record.recipeSnapshot, amount: 2 });
  assert.deepEqual(edited.recipeSnapshot, record.recipeSnapshot);
});

test("admin can clear a nutrient without backfilling historical entries with zero", () => {
  const saved = { id: "a", brand: "mega", mlPerServing: 300, calorieKcalPerServing: 100 };
  const draft = existingVariant(saved);
  draft.calorieKcalPerServing = " ";
  draft.sugarGPerServing = "0";
  const result = prepareVariants([draft], [saved]);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.edits, [
    { id: "a", changes: { calorieKcalPerServing: null, sugarGPerServing: 0 } },
  ]);
});

test("save hints describe the next required record field", () => {
  assert.match(saveBlockReason(false, false, 0, 1)!, /음료/);
  assert.match(saveBlockReason(true, false, 3, 0)!, /사이즈를 선택/);
  assert.match(saveBlockReason(true, false, 0, 1)!, /다시 선택/);
  for (const amount of [0, -1, NaN]) {
    assert.match(saveBlockReason(true, true, 1, amount)!, /마신 양/);
  }
  assert.equal(saveBlockReason(true, true, 2, 1), null);
});

test("edit confirmation tracks form changes and clears when restored", () => {
  const date = new Date(2026, 11, 14, 8, 30);
  const draft = {
    date, consumedAt: date, location: "집", memo: "", servings: "1", unit: "cup" as const,
    recipe: { id: "small", sizeLabel: "S", mlPerServing: 200 }, toppings: [],
  };
  const saved = recordEditKey(draft);
  for (const change of [
    { memo: "맛있다" }, { location: "카페" }, { servings: "2" }, { unit: "ml" as const },
    { date: new Date(2026, 11, 15) }, { consumedAt: new Date(2026, 11, 14, 8, 31) },
    { recipe: null }, { recipe: { ...draft.recipe, id: "large" } },
  ]) {
    assert.notEqual(recordEditKey({ ...draft, ...change }), saved);
  }
  const modified = { ...draft, memo: "메모" };
  assert.equal(recordEditKey({ ...modified, memo: "", recipe: { ...draft.recipe } }), saved);
});

test("search shows one brand choice for multiple sizes and preserves recipes for favorites", () => {
  const rows = [
    { ...latte, id: "l", sizeLabel: "L", mlPerServing: 500 },
    { ...latte, id: "s", name: "카페라떼", brand: "메가커피", sizeLabel: "S", mlPerServing: 300 },
  ];
  const groups = groupSearchResults(rows, multiBrandNames(rows));
  assert.equal(groups.length, 1);
  assert.equal(groups[0].hideBrand, false);
  assert.deepEqual(groups[0].choices.map(row => brandLabel(row.brand)), ["메가커피"]);
  assert.deepEqual(groups[0].variants, rows);
});

test("record amount input and stepper support fractional cups and whole millilitres", () => {
  assert.equal(amountInput(".5", "cup"), "0.5");
  assert.equal(amountInput("0,5", "cup"), "0.5");
  assert.equal(amountInput("1.", "cup"), "1.");
  assert.equal(amountInput("1.2.3", "cup"), null);
  assert.equal(amountInput("1.5", "ml"), null);
  assert.equal(amountInput("10000", "ml"), null);
  assert.equal(stepAmount(1, "cup", -1), 0.5);
  assert.equal(stepAmount(0.5, "cup", -1), 0.5);
  assert.equal(stepAmount(1, "cup", 1), 1.5);
  assert.equal(stepAmount(300, "ml", -1), 250);
  assert.equal(stepAmount(9990, "ml", 1), 9999);
  assert.match(saveBlockReason(true, true, 1, 0.0001, 355)!, /1mL/);
  assert.equal(saveBlockReason(true, true, 1, 0.5, 355), null);
});

test("half cup survives unit switches, history display and nutrition with a full topping", () => {
  assert.equal(convertAmount(0.5, "ml", 355), 178);
  assert.equal(convertAmount(178, "cup", 355), 0.5);
  assert.equal(convertAmount(convertAmount(120, "cup", 355), "ml", 355), 120);
  const entry = buildEntryPayload({
    date: new Date(), consumedAt: new Date(), drinkName: latte.name,
    amount: 0.5, unit: "cup", mlPerServing: 355,
    caffeineMgPerServing: 100, sugarGPerServing: 10, calorieKcalPerServing: 160,
    toppings: [{
      toppingId: "shot", name: "샷", brand: null, quantity: 1, servingLabel: "1회",
      calories: 5, caffeine: 30, sugar: 0, nutritionType: "official", iconKey: null, iconUrl: null,
    }],
  });
  assert.equal(entry.totalMl, 178);
  assert.equal(entry.totalCaffeineMg, 80);
  assert.equal(entry.totalSugarG, 5);
  assert.equal(entry.totalCalorieKcal, 85);
  assert.equal(cupLabel(entry.servings), "0.5잔");
  assert.equal(cupLabel(1 + entry.servings), "1.5잔");
  assert.equal(cupLabel(0.1 + 0.2), "0.3잔");
});

test("search counts distinct brands regardless of size labels or volume", () => {
  const rows = ["Venti", "Grande", "Tall", "Grande", "Trenta"].map((sizeLabel, index) => ({
    ...latte, id: String(index), sizeLabel, mlPerServing: [591, 473, 355, 473, 887][index],
  }));
  const drinks = [...rows, { ...other, mlPerServing: 355 }];
  const [result] = groupSearchResults(drinks, multiBrandNames(drinks));
  assert.equal(result.hideBrand, true);
  assert.deepEqual(result.choices.map(row => brandLabel(row.brand)), ["메가커피", "스타벅스"]);
  assert.equal(result.variants.length, drinks.length);
});

test("quick recording restores exact servings and toppings without copying personal details", () => {
  const date = new Date(2026, 5, 5, 8);
  const entry = buildEntryPayload({
    date, consumedAt: date, drinkId: "coffee", drinkName: "라떼", recipeBrand: "mega",
    unit: "cup", amount: 0.5, mlPerServing: 355, caffeineMgPerServing: 80,
    calorieKcalPerServing: 150, sugarGPerServing: null, sizeLabel: "Tall",
    memo: "private", brandLabel: "회사", toppings: [{
      toppingId: "shot", name: "샷", brand: null, quantity: 2, servingLabel: "1회",
      calories: 5, caffeine: 30, sugar: 0, nutritionType: "official", iconKey: null, iconUrl: null,
    }],
  });
  const drink = quickDrink(entry)!;
  assert.equal(quickDetails(drink), "0.5잔 · 샷 2회");
  assert.ok(!("memo" in drink) && !("brandLabel" in drink) && !("dateKey" in drink));
  const repeated = repeatPayload(JSON.parse(JSON.stringify(drink)),
    new Date(2026, 6, 7), new Date(2026, 6, 8, 13, 45));
  assert.equal(repeated.dateKey, "2026-07-07");
  assert.equal(repeated.consumedAt.toDate().getHours(), 13);
  assert.equal(repeated.consumedAt.toDate().getMinutes(), 45);
  assert.equal(repeated.memo, null);
  assert.equal(repeated.brandLabel, null);
  assert.equal(repeated.servings, 0.5);
  assert.equal(repeated.sizeLabel, "Tall");
  assert.deepEqual(repeated.toppings, entry.toppings);
  assert.deepEqual(repeated.recipeSnapshot, entry.recipeSnapshot);
  assert.equal(repeated.totalCaffeineMg, 100);
  assert.equal(repeated.totalCalorieKcal, 85);
  const legacy = quickDrink({ ...entry, recipeSnapshot: null })!;
  assert.equal(repeatPayload(legacy, date).totalCaffeineMg, 100);

  const plain = { ...entry, toppings: [] };
  const lists = quickLists([plain, entry, { ...entry, sizeLabel: "Grande" },
    { ...entry, servings: 2 }, { ...entry, recipeSnapshot: { ...entry.recipeSnapshot!, brand: "other" } },
    { ...entry, toppings: [{ ...entry.toppings![0], quantity: 1 }] }, entry]);
  assert.equal(lists.recent.length, 6);
  assert.equal(lists.recent[0].toppings.length, 0);
  assert.equal(lists.frequent[0].id, drink.id);
});

test("quick recording preserves millilitres and favorites survive a guest storage round trip", () => {
  const entry = buildEntryPayload({
    date: new Date(), consumedAt: new Date(), drinkName: "차", unit: "ml",
    amount: 125, mlPerServing: 500, sugarGPerServing: 20,
  });
  const favorite = quickDrink(entry)!;
  const repeated = repeatPayload(JSON.parse(JSON.stringify(favorite)), new Date());
  assert.equal(repeated.unit, "ml");
  assert.equal(repeated.totalMl, 125);
  assert.equal(repeated.totalSugarG, 5);
  assert.equal(quickDrink(repeated)?.id, favorite.id);
  assert.equal(quickLists([]).recent.length, 0);
});

test("home keeps every edit target, newest first, within a drink total", () => {
  const old = new Date(2026, 11, 15, 8, 30);
  const base = buildEntryPayload({
    date: old, consumedAt: old, drinkName: "라떼", recipeBrand: "mega", sizeLabel: "M",
    unit: "cup", amount: 0.5, mlPerServing: 300,
  });
  const entries = [
    { ...base, id: "morning" },
    { ...base, id: "afternoon", servings: 1, consumedAt: new Date(2026, 11, 15, 14, 5).toISOString() },
    { ...base, id: "large", sizeLabel: "L" },
    { ...base, id: "different", recipeSnapshot: { ...base.recipeSnapshot!, brand: "공차" } },
  ];
  const groups = groupDayDrinks(entries);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups.map(group => group.name), ["라떼 · M", "라떼 · L", "라떼 · M"]);
  assert.notEqual(groups[0].key, groups[2].key);
  assert.equal(groups[0].servingsText, "1.5잔");
  assert.deepEqual(groups[0].records, [
    { id: "afternoon", time: "14:05", detail: "1잔" },
    { id: "morning", time: "08:30", detail: "0.5잔" },
  ]);
  assert.deepEqual(groupDayDrinks([]), []);
});

test("goal percent shows overages and handles missing or zero goals", () => {
  assert.equal(goalPercent(355, 2000), 18);
  assert.equal(goalPercent(0, 50), 0);
  assert.equal(goalPercent(60, 50), 120);
  assert.equal(goalPercent(100, 0), null);
  assert.equal(goalPercent(0, NaN), null);
});

test("home reports only the missing nutrients, including toppings and explicit zeros", () => {
  const entry = buildEntryPayload({
    date: new Date(), consumedAt: new Date(), drinkName: "차", amount: 1, unit: "cup",
    caffeineMgPerServing: 0, calorieKcalPerServing: 0, sugarGPerServing: null,
    toppings: [{
      toppingId: "extra", name: "추가", brand: null, quantity: 1, servingLabel: "1회",
      calories: null, caffeine: 0, sugar: 5, nutritionType: "official", iconKey: null, iconUrl: null,
    }],
  });
  assert.deepEqual(missingNutrients([entry]), { caffeine: false, sugar: true, calorie: true });
  assert.deepEqual(missingNutrients([]), { caffeine: false, sugar: false, calorie: false });
});

test("calendar rows display the same local drink time for account and guest records", () => {
  const morning = new Date(2026, 11, 15, 9, 3);
  const guest = consumedTime(morning.toISOString());
  const cloud = consumedTime({ toDate: () => morning });
  assert.equal(guest, cloud);
  assert.equal(entryDetails("starbucks", "Tall", guest), "스타벅스 · Tall · 오전 9:03");
  assert.equal(entryDetails(null, null, consumedTime(new Date(2026, 11, 15, 0, 5))), "오전 12:05");
  assert.equal(entryDetails("브랜드 없음", null, consumedTime(new Date(2026, 11, 15, 12, 30))), "브랜드 없음 · 오후 12:30");
  assert.equal(entryDetails("mega", null, consumedTime("invalid")), "메가커피");
  assert.equal(entryDetails(undefined, undefined, consumedTime(undefined)), "");
});

test("calendar record creation uses a local date across month and year boundaries", () => {
  const last = new Date(2026, 11, 31, 23, 55);
  assert.equal(toDateKey(last), "2026-12-31");
  assert.equal(toDateKey(addMonths(last, 1)), "2027-01-01");
  assert.equal(toDateKey(addMonths(last, -1)), "2026-11-01");
});

test("admin normalizes unbranded records and detects legacy duplicates", () => {
  for (const brand of [null, " ", "공통", "브랜드 없음"]) {
    const draft = existingVariant({ brand, mlPerServing: 300 });
    assert.equal(draft.brand, "브랜드 없음");
    assert.deepEqual(duplicateBrands([draft], [{ brand }]), ["브랜드 없음"]);
  }
  assert.equal(prepareVariants([newVariant(0)]).variants[0].brand, "브랜드 없음");
});

test("adding a size keeps the brand and root without copying any nutrition", () => {
  const source = { ...newVariant(3, "mega"), sizeSourceId: 1, sizeLabel: "S",
    mlPerServing: "250", caffeineMgPerServing: "0", sugarGPerServing: "2.5", calorieKcalPerServing: "20" };
  assert.deepEqual(newSize(4, source), { ...newVariant(4, "mega"), sizeSourceId: 1 });
  assert.equal(newSize(5, newVariant(2)).sizeSourceId, 2);
});

test("search field copy preserves edits, deduplicates each field and excludes unrelated data", () => {
  const source = { name: "라떼", mlPerServing: 250, aliases: ["라테 ", "", "카페라테"],
    searchKeywords: ["우유", "우유"], tags: ["커피"] };
  const current = { aliases: ["라테"], tags: ["아이스"] };
  const merged = mergeSearchFields(current, source);
  assert.deepEqual(merged, { aliases: ["라테", "카페라테"], searchKeywords: ["우유"], tags: ["아이스", "커피"] });
  assert.deepEqual(mergeSearchFields(merged, source), merged);
  assert.deepEqual(mergeSearchFields(merged, {}), merged);
  assert.deepEqual(current.tags, ["아이스"]);
});

test("nutrition filter treats zero nutrients as complete and requires positive volume", () => {
  const water = { mlPerServing: 500, caffeineMgPerServing: 0, sugarGPerServing: 0, calorieKcalPerServing: 0 };
  assert.deepEqual(missingNutrition(water), []);
  assert.deepEqual(missingNutrition({ ...water, mlPerServing: 0, sugarGPerServing: null,
    caffeineMgPerServing: " " }), ["용량", "카페인", "당류"]);
});

test("renaming a sibling brand updates every size and keeps their IDs and nutrition", () => {
  const saved = [
    { id: "primary", brand: "mega", mlPerServing: 300 },
    { id: "small", brand: "공차", sizeLabel: "S", mlPerServing: 300 },
    { id: "large", brand: "gongcha", sizeLabel: "L", mlPerServing: 500 },
  ];
  const rows = saved.map(existingVariant);
  const next = renameBrand(rows, rows.slice(1), "이디야");
  const result = prepareVariants(sortEditDrafts(next, saved.length), saved);
  assert.deepEqual(result.edits, [
    { id: "small", changes: { brand: "이디야" } },
    { id: "large", changes: { brand: "이디야" } },
  ]);
  assert.deepEqual(result.removedIds, []);
  assert.equal(rows[1].brand, "공차");
  assert.equal(result.variants[0].brand, "메가커피");
});

test("removing the opened brand leaves sibling updates and new sizes independent", () => {
  const saved = [
    { id: "a", brand: "mega", sizeLabel: "S", mlPerServing: 300 },
    { id: "b", brand: "mega", sizeLabel: "M", mlPerServing: 400 },
    { id: "c", brand: "공차", mlPerServing: 350 },
  ];
  const remaining = existingVariant(saved[2], 2);
  remaining.sugarGPerServing = "5";
  const result = prepareVariants([remaining], saved);
  assert.deepEqual(result.removedIds, ["a", "b"]);
  assert.deepEqual(result.variants, []);
  assert.deepEqual(result.edits, [{ id: "c", changes: { sugarGPerServing: 5 } }]);
  const withSize = prepareVariants([remaining, { ...newSize(3, remaining), sizeLabel: "L" }], saved);
  assert.deepEqual(withSize.sources, [2]);
  assert.equal(withSize.variants[0].brand, "공차");
});

test("a search favorite matches a one-cup history favorite and retains its recipe", () => {
  const recipe = {
    id: "latte-S", name: "카페라떼", brand: "mega", sizeLabel: "S",
    mlPerServing: 350, caffeineMgPerServing: 80, sugarGPerServing: 0,
    calorieKcalPerServing: null, calendarIconKey: "coffee", ingredientIconUrl: "icon",
  };
  const favorite = recipeFavorite(recipe)!;
  assert.equal(favorite.amount, 1);
  assert.equal(favorite.unit, "cup");
  assert.deepEqual(favorite.toppings, []);
  assert.equal(favorite.totalMl, 350);
  assert.equal(favorite.totalCaffeineMg, 80);
  assert.equal(favorite.recipeSnapshot?.sugarGPerServing, 0);
  assert.equal(favorite.recipeSnapshot?.calorieKcalPerServing, null);
  assert.equal(favorite.calendarIconUrl, "icon");
  assert.equal(favorite.iconKey, "coffee");
  const entry = repeatPayload(favorite, new Date());
  assert.equal(quickDrink({ ...entry, recipeSnapshot: { ...entry.recipeSnapshot!, brand: "메가커피" } })?.id, favorite.id);
  assert.notEqual(quickDrink({ ...entry, servings: 2 })?.id, favorite.id);
  assert.notEqual(recipeFavorite({ ...recipe, id: "latte-L", sizeLabel: "L" })?.id, favorite.id);
  assert.equal(recipeFavorite({ ...recipe, name: " " }), null);
});

test("day icon choices use the day's custom ingredient URLs, keeping all drink names for search", () => {
  const url = "https://example.com/Tea.png?token=AB";
  const tea = { drinkName: "녹차", iconKey: "leaf", iconUrl: url, totalMl: 100 };
  const coffee = { drinkName: "커피", iconKey: "coffee", totalMl: 800 };
  const entries = [coffee, tea, tea, { ...tea, drinkName: "녹차 라떼" }];
  const key = dayIconKey("default", url);
  const selected = dayIcons(entries, key, String);
  assert.deepEqual(selected.customIcons, [{ url, names: ["녹차", "녹차 라떼"] }]);
  assert.equal(selected.iconUrl, url);
  assert.deepEqual(selected.localIcons, [{ key: "coffee", names: ["커피"] }]);
  assert.equal(dayIcons(entries, null, String).iconKey, "coffee");
  assert.equal(dayIcons([coffee], key, String).iconUrl, null);
  assert.equal(dayIcons([coffee], key, String).iconKey, "coffee");
  assert.equal(dayIcons([], key, String).iconKey, null);
});

test("local overrides, weighted automatic selection and different custom icons stay independent", () => {
  const entries = [
    { drinkName: "물", iconKey: "water", totalMl: 500, isWaterOnly: true },
    { drinkName: "차", iconKey: "leaf", iconUrl: "https://example.com/A", totalMl: 400 },
    { drinkName: "다른 차", iconKey: "leaf", iconUrl: "https://example.com/B", totalMl: 150 },
  ];
  assert.equal(dayIcons(entries, null, String).iconUrl, entries[1].iconUrl);
  assert.equal(dayIcons(entries, dayIconKey("leaf", entries[2].iconUrl), String).iconUrl, entries[2].iconUrl);
  const local = dayIcons(entries, dayIconKey("coffee"), String);
  assert.equal(local.iconKey, "coffee");
  assert.equal(local.iconUrl, null);
  assert.equal(local.customIcons.length, 2);
});

test("public ingredient icons can represent an empty day while admin can also reuse hidden icons", () => {
  const url = "https://example.org/Tea.png";
  const recipes = [
    { id: "a", name: "차", ingredientIconUrl: url, isPublic: true },
    { id: "b", name: "녹차", ingredientIconUrl: url, isPublic: true },
    { id: "c", name: "녹차", ingredientIconUrl: url, isPublic: true },
    { id: "d", name: "숨김", ingredientIconUrl: url + "2", isPublic: false },
    { id: "e", name: "삭제", ingredientIconUrl: url + "3", deletedAt: true },
    { id: "f", name: "기본", isPublic: true },
  ];
  const catalog = ingredientCatalog(recipes);
  assert.deepEqual(catalog.icons, [{ url, names: ["녹차", "차"] }]);
  assert.equal(catalog.byRecipe.get("c"), url);
  assert.equal(ingredientCatalog(recipes, true).icons.length, 2);
  const key = dayIconKey("default", url);
  const empty = dayIcons([], key, String, catalog.urls);
  assert.equal(empty.iconUrl, url);
  assert.ok(empty.iconKey);
  assert.deepEqual(empty.customIcons, []);
  assert.equal(dayIcons([], dayIconKey("default", url + "2"), String, catalog.urls).iconUrl, null);
  const drinks = [{ drinkName: "커피", iconKey: "coffee", totalMl: 300 }];
  assert.equal(dayIcons(drinks, key, String, catalog.urls).iconUrl, url);
  assert.equal(dayIcons(drinks, null, String, catalog.urls).iconKey, "coffee");
});

test("identical uploads share one cell, preserve selected URLs and search across both sections", () => {
  const rows = ["배 라벤더", "아이스 배", "배 모과", "구아바 밀크티", "구아바 아이스티", "사과"]
    .map((name, i) => ({ url: String(i), names: [name] }));
  const hashes = new Map(rows.map(({ url }, i) => [url, i < 3 ? "pear" : i < 5 ? "guava" : "apple"]));
  const { icons, aliases } = mergeIngredientIcons(rows, hashes);
  assert.equal(icons.length, 3);
  assert.equal(aliases.get("1"), aliases.get("2"));
  const day = [rows[1], rows[2]];
  const sections = iconSections(day, icons, aliases, "");
  assert.equal(sections.today.length, 1);
  assert.equal(sections.today[0].url, "1");
  assert.deepEqual(sections.rest.map(row => row.url), ["3", "5"]);
  assert.equal(iconSections(day, icons, aliases, "라벤더").today.length, 1);
  assert.equal(iconSections(day, icons, aliases, "아이스티").rest.length, 1);
  assert.equal(mergeIngredientIcons(rows, new Map()).icons.length, rows.length);
});

test("ingredient icons use original upload order across reuse, duplicates and day sections", () => {
  const old = "https://example.org/tea_1700000000000.png?alt=media";
  const recent = "https://example.org/apple_1800000000000.png";
  const copy = "https://example.org/copy_1900000000000.png";
  const catalog = ingredientCatalog([
    { id: "1", name: "가", ingredientIconUrl: recent, isPublic: true },
    { id: "2", name: "차", ingredientIconUrl: old, isPublic: true, createdAt: { toMillis: () => 2000000000000 } },
    { id: "3", name: "복사", ingredientIconUrl: copy, isPublic: true },
    { id: "4", name: "다", ingredientIconUrl: "legacy", isPublic: true, ingredientIconUpdatedAt: { toMillis: () => 1750000000000 } },
  ]);
  const { icons, aliases } = mergeIngredientIcons(catalog.icons, new Map([[old, "tea"], [copy, "tea"]]));
  assert.deepEqual(icons.map(icon => icon.url), [old, "legacy", recent]);
  const sections = iconSections([icons[2], icons[0]], icons, aliases, "");
  assert.deepEqual(sections.today.map(icon => icon.url), [old, recent]);
  assert.deepEqual(sections.rest.map(icon => icon.url), ["legacy"]);
});

test("admin uses live record counts, including zero, with legacy fallback", () => {
  assert.equal(recipeRecordCount({ popularityLiveCount: 0, popularityCount: 42 }), 0);
  assert.equal(recipeRecordCount({ popularityCount: 15, popularityScore: 3 }), 15);
  assert.equal(recipeRecordCount({ popularityScore: 7 }), 7);
  assert.equal(recipeRecordCount({}), 0);
  assert.equal(recipeRecordCount({ popularityLiveCount: -1 }), 0);
});

test("popular admin rows rank filtered totals and preserve brand and size order", () => {
  const rows = [
    { id: "tea", name: "차", brand: "공차", recordCount: 8 },
    { id: "l", name: "카페 라떼", brand: "스타벅스", mlPerServing: 500, recordCount: 4 },
    { id: "a", name: "카페라떼", brand: "메가커피", recordCount: 3 },
    { id: "s", name: "카페라떼", brand: "스타벅스", mlPerServing: 300, recordCount: 2 },
    { id: "water", name: "물", brand: "브랜드 없음", recordCount: 8 },
  ];
  const groups = adminRecipeGroups(rows, true);
  assert.deepEqual(groups.map(g => [g.item.id, g.recordCount]), [["l", 9], ["water", 8], ["tea", 8]]);
  assert.deepEqual(groups[0].choices.map(r => r.id), ["a", "s", "l"]);
  assert.equal(adminRecipeGroups(rows.filter(r => r.id !== "a"), true)[2].recordCount, 6);
  assert.equal(adminRecipeGroups(rows, false)[0].item.id, "tea");
});

test("copy picker groups sizes and brands, keeps brand search and merges distinct search fields", () => {
  const groups = groupSearchFieldSources([
    { id: "1", name: "카페 라떼", brand: "A", sizeLabel: "S", aliases: ["라테"] },
    { id: "2", name: "카페라떼", brand: "A", sizeLabel: "L", aliases: ["라테"], tags: ["커피"] },
    { id: "3", name: "카페라떼", brand: "공차", iconUrl: "latte.png", searchKeywords: ["우유"] },
    { id: "4", name: "물", tags: [] },
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].icon.iconUrl, "latte.png");
  assert.ok(groups[0].choices.some(row => matchesDrink(row, "공차")));
  assert.deepEqual(groups[0].fields, { aliases: ["라테"], tags: ["커피"], searchKeywords: ["우유"] });
});
