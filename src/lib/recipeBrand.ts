const labels = new Map([
  ["starbucks", "스타벅스"],
  ["mega", "메가커피"],
  ["compose", "컴포즈커피"],
  ["paik", "빽다방"],
  ["gongcha", "공차"],
  ["oozy", "우지커피"],
  ["twosome", "투썸플레이스"],
  ["ediya", "이디야"],
]);

export function brandLabel(raw?: string | null) {
  const value = raw?.trim() ?? "";
  return labels.get(value.toLowerCase()) ?? value;
}

export function brandKey(raw?: string | null) {
  const label = brandLabel(raw);
  for (const [key, value] of labels) {
    if (value === label) return key;
  }
  return label.toLowerCase();
}

export function drinkLabel(name: string, brand?: string | null, size?: string | null) {
  const label = brandLabel(brand);
  return [label, name, size?.trim()].filter(Boolean).join(" · ");
}

export function matchesDrink(
  item: { name: string; brand?: string | null; sizeLabel?: string | null; normalizedName?: string;
    aliases?: string[]; searchKeywords?: string[] },
  query: string,
) {
  const text = [item.brand, brandLabel(item.brand), item.name, item.sizeLabel, item.normalizedName,
    ...(item.aliases ?? []), ...(item.searchKeywords ?? [])].join(" ").toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

type BrandRecipe = { name: string; brand?: string | null; sizeLabel?: string | null; mlPerServing?: number };

export function sizeKey(size?: string | null) {
  const key = size?.replace(/\s+/g, "").toLowerCase();
  return key === "기본" ? "" : key || "";
}

export function sizeDescription(recipe: Pick<BrandRecipe, "sizeLabel" | "mlPerServing">) {
  const label = recipe.sizeLabel?.trim() || "기본";
  return recipe.mlPerServing ? `${label} · ${recipe.mlPerServing}mL` : label;
}

export function sortByVolume<T extends { mlPerServing?: number | string | null }>(
  rows: readonly T[],
  getVolume = (row: T) => row.mlPerServing,
) {
  const volume = (row: T) => {
    const ml = Number(getVolume(row));
    return Number.isFinite(ml) && ml > 0 ? ml : Infinity;
  };
  return [...rows].sort((a, b) => volume(a) - volume(b));
}

export function recipeSizes<T extends BrandRecipe & { id: string }>(
  recipes: T[], picked: T, brand = brandKey(picked.brand),
) {
  const name = drinkNameKey(picked.name);
  const sizes = recipes.filter((item) =>
    brandKey(item.brand) === brand && drinkNameKey(item.name) === name && item.id !== picked.id,
  );
  // An edited entry may refer to a hidden recipe or an older nutrition snapshot.
  if (brand === brandKey(picked.brand)) sizes.push(picked);
  return sortByVolume(sizes);
}

function compareBrandChoices(a: string, b: string) {
  if (a === b) return 0;
  if (a === "브랜드 없음") return -1;
  if (b === "브랜드 없음") return 1;
  return a.localeCompare(b, "ko");
}

export function brandOptions(recipes: BrandRecipe[], picked: BrandRecipe | null) {
  const options = new Map<string, string>();
  const selectedName = picked ? drinkNameKey(picked.name) : null;
  for (const recipe of recipes) {
    if (selectedName !== null && drinkNameKey(recipe.name) !== selectedName) continue;
    const key = brandKey(recipe.brand);
    if (!options.has(key)) options.set(key, brandLabel(recipe.brand) || "공통");
  }
  return Array.from(options, ([key, label]) => ({ key, label })).sort(
    (a, b) => compareBrandChoices(a.label, b.label),
  );
}

export function recipesForBrand<T extends BrandRecipe>(
  recipes: T[],
  key: string,
  picked: BrandRecipe | null,
) {
  const available = recipes.filter((recipe) => brandKey(recipe.brand) === key);
  if (!picked) return { available, matches: [], match: null };

  // Avoid guessing between different sizes or temperature variants.
  const name = drinkNameKey(picked.name);
  const matches = available.filter((recipe) => drinkNameKey(recipe.name) === name);
  return { available, matches, match: matches.length === 1 ? matches[0] : null };
}

export function drinkNameKey(name: string) {
  return name.replace(/\s+/g, "").toLowerCase();
}

// Decide label visibility from the whole catalog, even during a brand search.
export function multiBrandNames(items: BrandRecipe[]) {
  const first = new Map<string, string>();
  const multiple = new Set<string>();
  for (const item of items) {
    const name = drinkNameKey(item.name);
    const brand = brandKey(item.brand);
    if (!first.has(name)) first.set(name, brand);
    else if (first.get(name) !== brand) multiple.add(name);
  }
  return multiple;
}

export function groupDrinkResults<T extends BrandRecipe & { id: string }>(
  sortedMatches: T[],
  groupNames: ReadonlySet<string> | "allNames",
) {
  const rows = new Map<string, { key: string; item: T; choices: T[]; hideBrand: boolean }>();
  for (const item of sortedMatches) {
    const name = drinkNameKey(item.name);
    const hideBrand = groupNames === "allNames" || groupNames.has(name);
    const key = `name:${name}`;
    const row = rows.get(key);
    if (row) row.choices.push(item);
    else rows.set(key, { key, item, choices: [item], hideBrand });
  }
  return Array.from(rows.values());
}

// Build once from the catalog so a size-specific query still shows all available sizes.
export function searchSizeLabels(items: (BrandRecipe & { id: string })[]) {
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const key = JSON.stringify([drinkNameKey(item.name), brandKey(item.brand)]);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }

  const labels = new Map<string, string>();
  for (const group of groups.values()) {
    const sizes = sortByVolume(group).map(item =>
      item.sizeLabel?.trim() || (item.mlPerServing ? `${item.mlPerServing}mL` : ""),
    );
    const unique = [...new Set(sizes.filter(Boolean))];
    const firstTwo = unique.slice(0, 2).join(" · ");
    const text = unique.length > 2 ? `${firstTwo} 외 ${unique.length - 2}개` : firstTwo;
    if (text) for (const item of group) labels.set(item.id, text);
  }
  return labels;
}

// Keep all recipes for favorites, but only one search choice per brand.
export function groupSearchResults<T extends BrandRecipe & { id: string }>(
  sorted: T[], multiple: ReadonlySet<string>,
) {
  return groupDrinkResults(sorted, multiple).map((group) => ({
    ...group,
    variants: group.choices,
    choices: distinctBrandChoices(group.choices),
  }));
}

// Search displays one option per brand. The record form resolves the size separately.
export function distinctBrandChoices<T extends BrandRecipe>(matches: T[]) {
  const brands = new Map<string, T>();
  for (const recipe of matches) {
    const key = brandKey(recipe.brand);
    if (!brands.has(key)) brands.set(key, recipe);
  }
  return Array.from(brands.values()).sort((a, b) =>
    compareBrandChoices(brandLabel(a.brand) || "공통", brandLabel(b.brand) || "공통"),
  );
}

export function sortByBrandLabel<T extends Pick<BrandRecipe, "brand">>(recipes: readonly T[]) {
  return [...recipes].sort((a, b) =>
    (brandLabel(a.brand) || "공통").localeCompare(brandLabel(b.brand) || "공통", "ko"),
  );
}

export type DrinkChoice = Pick<BrandRecipe, "name" | "brand">;

export function resolveSizeSelection<T extends BrandRecipe & { id: string }>(
  recipes: T[],
  choice: DrinkChoice | T | null,
): { sizes: T[]; picked: T | null } {
  if (!choice) return { sizes: [], picked: null };
  if ("id" in choice) {
    return { sizes: recipeSizes(recipes, choice), picked: choice };
  }
  const { matches } = recipesForBrand(recipes, brandKey(choice.brand), choice);
  const sizes = sortByVolume(matches);
  return { sizes, picked: sizes.length === 1 ? sizes[0] : null };
}
