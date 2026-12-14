import { brandKey, brandLabel, sizeKey, sortByBrandLabel, sortByVolume } from "../../lib/recipeBrand";

export const nutritionFields = [
  ["mlPerServing", "1회 제공량(mL)"],
  ["caffeineMgPerServing", "카페인(mg)"],
  ["sugarGPerServing", "당류(g)"],
  ["calorieKcalPerServing", "칼로리(kcal)"],
] as const;

export function newVariant(id: number, brand = "") {
  return {
    id,
    brand: brandLabel(brand),
    sizeLabel: "",
    mlPerServing: "",
    caffeineMgPerServing: "",
    sugarGPerServing: "",
    calorieKcalPerServing: "",
  };
}

export type VariantDraft = ReturnType<typeof newVariant> & { sizeSourceId?: number };

export function sortByBrandAndVolume<T extends {
  brand?: string | null;
  mlPerServing?: number | string | null;
}>(
  rows: readonly T[],
  getVolume = (row: T) => row.mlPerServing,
) {
  // Stable brand sorting preserves the volume order within each brand.
  return sortByBrandLabel(sortByVolume(rows, getVolume));
}

export function sortEditDrafts(
  drafts: VariantDraft[],
  editing?: Pick<VariantDraft, "id" | "mlPerServing"> | null,
) {
  return [
    ...sortByBrandAndVolume(
      drafts.filter((row) => row.brand.trim()),
      // Keep the focused row in place until the user finishes typing.
      (row) => editing?.id === row.id ? editing.mlPerServing : row.mlPerServing,
    ),
    ...drafts.filter((row) => !row.brand.trim()),
  ];
}

type VariantIdentity = { brand?: string | null; sizeLabel?: string | null };

export function variantKey(recipe: VariantIdentity) {
  return JSON.stringify([brandKey(recipe.brand), sizeKey(recipe.sizeLabel)]);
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
    const brand = raw === "공통" ? "" : brandLabel(raw);
    const sizeLabel = draft.sizeLabel.trim();
    const key = variantKey({ brand, sizeLabel });
    const unchanged = !!saved && variantKey(saved) === key;
    const prefix = `${index + 1}번 ${brand || "공통"}`;
    if (!raw && drafts.length > 1) {
      errors.push(`${index + 1}번 브랜드를 입력하거나 공통을 선택해 주세요.`);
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
  const draft = newVariant(id, brandLabel(recipe.brand) || "공통");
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
    .map((recipe) => [brandLabel(recipe.brand) || "공통", recipe.sizeLabel].filter(Boolean).join(" "));
}

type NutritionField = (typeof nutritionFields)[number][0];
type SavedVariant = Partial<Record<NutritionField, number | null>> & {
  id: string;
  brand?: string | null;
  sizeLabel?: string | null;
};

export type NutritionEdit = {
  id: string;
  changes: Partial<Record<NutritionField, number | null>> & { sizeLabel?: string | null };
  recalculate?: { mlPerServing: number; calorieKcalPerServing: number };
};
