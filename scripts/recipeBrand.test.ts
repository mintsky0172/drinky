import assert from "node:assert/strict";
import { test } from "node:test";
import { isExistingRecipe, recipeDocumentId } from "../seed/recipeIdentity";
import {
  brandLabel, brandOptions, distinctBrandChoices, drinkLabel, groupDrinkResults, matchesDrink,
  multiBrandNames, recipesForBrand, recipeSizes, resolveSizeSelection, sizeDescription, sortByBrandLabel,
} from "../src/lib/recipeBrand";
import { duplicateBrands, existingVariant, newVariant, prepareVariants, sortByBrandAndVolume, sortEditDrafts } from "../src/features/admin/recipeVariants";
import { calculateToppingNutrition } from "../src/features/toppings/caculateToppingNutrition";
import { recordEditKey, saveBlockReason } from "../src/features/entries/recordForm";
import { hasIncompleteNutrition } from "../src/features/entries/hasIncompleteNutrition";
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
  assert.equal(generic.variants[1].brand, "");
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
  const sorted = sortEditDrafts(drafts);
  assert.deepEqual(sorted.map((row) => row.id), [2, 1, 3, 0]);
  const result = prepareVariants(sorted, saved);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.variants.map((row) => row.brand), ["컴포즈커피", "메가커피"]);
  assert.deepEqual(result.sources, [undefined, 1]);
  assert.deepEqual(result.edits, [{ id: "other", changes: { sugarGPerServing: 7 } }]);
  sorted[0].mlPerServing = "-1";
  assert.match(prepareVariants(sorted, saved).errors[0], /^1번 공통/);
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
  assert.deepEqual(ids(sortEditDrafts(drafts)), [4, 3, 0, 2, 1]);
  const focused = drafts[0];
  drafts[0] = { ...focused, mlPerServing: "250" };
  assert.deepEqual(ids(sortEditDrafts(drafts, focused)), [4, 3, 0, 2, 1]);
  assert.deepEqual(ids(sortEditDrafts(drafts)), [0, 4, 3, 2, 1]);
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
