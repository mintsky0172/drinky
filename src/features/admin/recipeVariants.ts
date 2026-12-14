import { brandKey, brandLabel } from "../../lib/recipeBrand";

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
    mlPerServing: "",
    caffeineMgPerServing: "",
    sugarGPerServing: "",
    calorieKcalPerServing: "",
  };
}

export type VariantDraft = ReturnType<typeof newVariant>;

export function prepareVariants(drafts: VariantDraft[]) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  const variants = drafts.map((draft, index) => {
    const raw = draft.brand.trim();
    const brand = raw === "공통" ? "" : brandLabel(raw);
    const key = brandKey(brand);
    const prefix = `${index + 1}번 ${brand || "공통"}`;
    if (!raw && drafts.length > 1) {
      errors.push(`${index + 1}번 브랜드를 입력하거나 공통을 선택해 주세요.`);
    } else if (seen.has(key)) {
      errors.push(`${prefix} 브랜드가 중복됐어요.`);
    }
    seen.add(key);

    const values = {
      brand,
      mlPerServing: Number(draft.mlPerServing),
      caffeineMgPerServing: Number(draft.caffeineMgPerServing),
      sugarGPerServing: Number(draft.sugarGPerServing),
      calorieKcalPerServing: Number(draft.calorieKcalPerServing),
    };
    for (const [field, label] of nutritionFields) {
      const value = values[field];
      if (!Number.isFinite(value) || value < 0 || (field === "mlPerServing" && !value)) {
        const range = field === "mlPerServing" ? "0보다 큰" : "0 이상의";
        errors.push(`${prefix} · ${label}에 ${range} 숫자를 입력해 주세요.`);
      }
    }
    if (values.mlPerServing > 2000) warnings.push(`${prefix} · 제공량이 2000mL를 넘어요.`);
    if (values.caffeineMgPerServing > 500) warnings.push(`${prefix} · 카페인이 500mg을 넘어요.`);
    if (values.sugarGPerServing > 150) warnings.push(`${prefix} · 당류가 150g을 넘어요.`);
    return values;
  });
  return { variants, errors, warnings };
}

export function existingVariant(recipe: {
  brand?: string | null;
  mlPerServing?: number;
  caffeineMgPerServing?: number;
  sugarGPerServing?: number;
  calorieKcalPerServing?: number;
}): VariantDraft {
  const draft = newVariant(0, brandLabel(recipe.brand) || "공통");
  for (const [field] of nutritionFields) {
    draft[field] = String(recipe[field] ?? "");
  }
  return draft;
}

export function duplicateBrands(
  additions: { brand?: string | null }[],
  existing: { brand?: string | null }[],
) {
  const taken = new Set(existing.map((recipe) => brandKey(recipe.brand)));
  return additions
    .filter((recipe) => taken.has(brandKey(recipe.brand)))
    .map((recipe) => brandLabel(recipe.brand) || "공통");
}
