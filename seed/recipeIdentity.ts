import { brandKey } from "../src/lib/recipeBrand";

export function recipeFileName() {
  const file = process.env.RECIPE_FILE ?? "paik.json";
  if (!/^[^/\\]+\.json$/.test(file) || file === "serviceAccountKey.json") {
    throw new Error("RECIPE_FILE must be a brand JSON filename");
  }
  return file;
}

export function recipeDocumentId(recipe: { id: string; brand?: string | null }) {
  const brand = brandKey(recipe.brand);
  return brand ? `brand:${encodeURIComponent(brand)}:${recipe.id}` : recipe.id;
}

export function isExistingRecipe(
  recipe: { id: string; brand?: string | null },
  existing: Map<string, string | null>,
) {
  const id = recipeDocumentId(recipe);
  const brand = brandKey(recipe.brand);
  if (existing.has(id)) {
    if (brandKey(existing.get(id)) !== brand) {
      throw new Error(`Recipe ID belongs to another brand: ${id}`);
    }
    return true;
  }
  // Existing entries and popularity counters still refer to legacy IDs.
  return existing.has(recipe.id) && brandKey(existing.get(recipe.id)) === brand;
}
