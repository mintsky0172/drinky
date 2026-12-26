import { brandKey, brandLabel, groupDrinkResults, sizeKey, sortByBrandLabel, sortByVolume } from "../../lib/recipeBrand";

export const nutritionFields = [
  ["mlPerServing", "1회 제공량(mL)"],
  ["caffeineMgPerServing", "카페인(mg)"],
  ["sugarGPerServing", "당류(g)"],
  ["calorieKcalPerServing", "칼로리(kcal)"],
] as const;

export const NO_BRAND = "브랜드 없음";

export function adminBrand(value?: string | null) {
  const label = brandLabel(value);
  return !label || label === "공통" ? NO_BRAND : label;
}

export function missingNutrition(row: Partial<Record<NutritionField, number | string | null>>) {
  return nutritionFields.filter(([field]) => {
    const value = row[field];
    return value == null || !String(value).trim() || !Number.isFinite(Number(value))
      || Number(value) < 0 || (field === "mlPerServing" && Number(value) === 0);
  }).map(([field, label]) => field === "mlPerServing" ? "용량" : label.split("(")[0]);
}

export function newVariant(id: number, brand = "") {
  return {
    id,
    brand: brand.trim() ? adminBrand(brand) : "",
    sizeLabel: "",
    mlPerServing: "",
    caffeineMgPerServing: "",
    sugarGPerServing: "",
    calorieKcalPerServing: "",
  };
}

export type VariantDraft = ReturnType<typeof newVariant> & { sizeSourceId?: number };

export function newSize(id: number, source: VariantDraft): VariantDraft {
  return { ...newVariant(id, adminBrand(source.brand)), sizeSourceId: source.sizeSourceId ?? source.id };
}

export type SearchFields = { aliases?: string[]; searchKeywords?: string[]; tags?: string[] };

export function uniqueValues(values: string[]) {
  return Array.from(new Set(values.map(value => value.trim()).filter(Boolean)));
}

export function mergeSearchFields(current: SearchFields, source: SearchFields) {
  const merge = (key: keyof SearchFields) =>
    uniqueValues([...(current[key] ?? []), ...(source[key] ?? [])]);
  return { aliases: merge("aliases"), searchKeywords: merge("searchKeywords"), tags: merge("tags") };
}

export function groupSearchFieldSources<T extends SearchFields & {
  id: string;
  name: string;
  iconUrl?: string | null;
  drinkIconKey?: string;
}>(rows: T[]) {
  return groupDrinkResults(rows, "allNames").map(({ key, item, choices }) => {
    const fields = choices.reduce<SearchFields>(mergeSearchFields, {});
    const icon = choices.find(row => row.iconUrl || (row.drinkIconKey && row.drinkIconKey !== "default")) ?? item;
    return { key, name: item.name, icon, choices, fields };
  }).filter(({ fields }) => fields.aliases?.length || fields.searchKeywords?.length || fields.tags?.length);
}

export function sortByBrandAndVolume<T extends {
  brand?: string | null;
  mlPerServing?: number | string | null;
}>(
  rows: readonly T[],
) {
  // Stable brand sorting preserves the volume order within each brand.
  return sortByBrandLabel(sortByVolume(rows));
}

export function recipeRecordCount(data: {
  popularityLiveCount?: number;
  popularityCount?: number;
  popularityScore?: number;
}) {
  const count = Number(data.popularityLiveCount ?? data.popularityCount ?? data.popularityScore ?? 0);
  return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

export function adminRecipeGroups<T extends {
  id: string;
  name: string;
  recordCount: number;
  brand?: string | null;
  mlPerServing?: number;
}>(rows: T[], popular: boolean) {
  const groups = groupDrinkResults(rows, "allNames").map(group => ({
    ...group,
    choices: group.choices.length > 1 ? sortByBrandAndVolume(group.choices) : group.choices,
    recordCount: group.choices.reduce((total, recipe) => total + recipe.recordCount, 0),
  }));
  if (popular) {
    groups.sort((a, b) => b.recordCount - a.recordCount || a.item.name.localeCompare(b.item.name, "ko"));
  }
  return groups;
}

export function sortEditDrafts(
  drafts: VariantDraft[],
  originalCount: number,
  editing?: Pick<VariantDraft, "id" | "mlPerServing"> | null,
) {
  // Existing IDs index originals. New brands keep their insertion order until reload.
  const saved: VariantDraft[] = [];
  const added = new Map<number, VariantDraft[]>();
  for (const row of drafts) {
    const root = row.sizeSourceId ?? row.id;
    if (root < originalCount) {
      saved.push(row);
    } else {
      const group = added.get(root);
      if (group) group.push(row);
      else added.set(root, [row]);
    }
  }
  const byVolume = (rows: VariantDraft[]) => sortByVolume(rows, row =>
    editing?.id === row.id ? editing.mlPerServing : row.mlPerServing);
  return [...sortByBrandLabel(byVolume(saved)), ...Array.from(added.values()).flatMap(byVolume)];
}

type VariantIdentity = { brand?: string | null; sizeLabel?: string | null };

export function variantKey(recipe: VariantIdentity) {
  return JSON.stringify([brandKey(adminBrand(recipe.brand)), sizeKey(recipe.sizeLabel)]);
}

export function renameBrand(rows: VariantDraft[], group: VariantDraft[], name: string) {
  const ids = new Set(group.map(row => row.id));
  const brand = adminBrand(name);
  return rows.map(row => ids.has(row.id) ? { ...row, brand } : row);
}

export function prepareVariants(drafts: VariantDraft[], originals: SavedVariant[] = []) {
  const edits: NutritionEdit[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  // Pre-existing recipes may have multiple sizes from one brand.
  const seen = new Map<string, boolean>();
  const variants = drafts.map((draft, index) => {
    const saved = originals[draft.id];
    const raw = draft.brand.trim();
    const brand = adminBrand(raw);
    const sizeLabel = draft.sizeLabel.trim();
    const key = variantKey({ brand, sizeLabel });
    const unchanged = !!saved && variantKey(saved) === key;
    const prefix = `${index + 1}번 ${brand}`;
    if (!raw && drafts.length > 1) {
      errors.push(`${index + 1}번 브랜드를 입력하거나 ‘브랜드 없음’을 선택해 주세요.`);
    } else if (seen.has(key) && !(unchanged && seen.get(key))) {
      errors.push(`${prefix} 사이즈가 중복됐어요. 같은 브랜드는 사이즈명을 다르게 입력해 주세요.`);
    }
    seen.set(key, unchanged);

    const nutrient = (text: string) => text.trim() ? Number(text) : null;
    const values = {
      brand,
      ...(sizeLabel ? { sizeLabel } : {}),
      mlPerServing: Number(draft.mlPerServing),
      caffeineMgPerServing: nutrient(draft.caffeineMgPerServing),
      sugarGPerServing: nutrient(draft.sugarGPerServing),
      calorieKcalPerServing: nutrient(draft.calorieKcalPerServing),
    };
    const changes: NutritionEdit["changes"] = {};
    if (saved && adminBrand(saved.brand) !== brand) changes.brand = brand;
    if (saved && (saved.sizeLabel?.trim() ?? "") !== sizeLabel) {
      changes.sizeLabel = sizeLabel || null;
    }
    for (const [field, label] of nutritionFields) {
      if (saved && !draft[field].trim() && saved[field] == null) continue;
      const value = values[field];
      if (saved && saved[field] !== value) changes[field] = value;
      if (value === null) continue;
      if (!Number.isFinite(value) || value < 0 || (field === "mlPerServing" && !value)) {
        const range = field === "mlPerServing" ? "0보다 큰" : "0 이상의";
        errors.push(`${prefix} · ${label}에 ${range} 숫자를 입력해 주세요.`);
      }
    }
    if (saved && Object.keys(changes).length) {
      const edit: NutritionEdit = { id: saved.id, changes };
      if (values.calorieKcalPerServing != null && values.mlPerServing > 0 &&
          (changes.mlPerServing !== undefined || changes.calorieKcalPerServing !== undefined)) {
        const { mlPerServing, calorieKcalPerServing } = values;
        edit.recalculate = { mlPerServing, calorieKcalPerServing };
      }
      edits.push(edit);
    }
    if (values.mlPerServing > 2000) warnings.push(`${prefix} · 제공량이 2000mL를 넘어요.`);
    if ((values.caffeineMgPerServing ?? 0) > 500) warnings.push(`${prefix} · 카페인이 500mg을 넘어요.`);
    if ((values.sugarGPerServing ?? 0) > 150) warnings.push(`${prefix} · 당류가 150g을 넘어요.`);
    return values;
  });
  // The API expects the opened recipe first, independent of its display position.
  const order = drafts.map((_, index) => index).filter((index) => !originals[drafts[index].id]);
  const primary = drafts.findIndex((row) => row.id === 0);
  if (originals.length && primary >= 0) order.unshift(primary);
  return {
    removedIds: originals.filter((_, id) => !drafts.some(row => row.id === id)).map(row => row.id),
    variants: order.map((index) => variants[index]),
    sources: order.map((index) => drafts[index].sizeSourceId),
    edits, errors, warnings,
  };
}

export function existingVariant(recipe: {
  brand?: string | null;
  sizeLabel?: string | null;
  mlPerServing?: number;
  caffeineMgPerServing?: number | null;
  sugarGPerServing?: number | null;
  calorieKcalPerServing?: number | null;
}, id = 0): VariantDraft {
  const draft = newVariant(id, adminBrand(recipe.brand));
  draft.sizeLabel = recipe.sizeLabel ?? "";
  for (const [field] of nutritionFields) {
    draft[field] = String(recipe[field] ?? "");
  }
  return draft;
}

export function duplicateBrands(
  additions: VariantIdentity[],
  existing: VariantIdentity[],
) {
  const taken = new Set(existing.map(variantKey));
  return additions
    .filter((recipe) => taken.has(variantKey(recipe)))
    .map((recipe) => [adminBrand(recipe.brand), recipe.sizeLabel].filter(Boolean).join(" "));
}

type NutritionField = (typeof nutritionFields)[number][0];
type SavedVariant = Partial<Record<NutritionField, number | null>> & {
  id: string;
  brand?: string | null;
  sizeLabel?: string | null;
};

export type NutritionEdit = {
  id: string;
  changes: Partial<Record<NutritionField, number | null>> & { sizeLabel?: string | null; brand?: string };
  recalculate?: { mlPerServing: number; calorieKcalPerServing: number };
};
