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

export function drinkLabel(name: string, brand?: string | null) {
  const label = brandLabel(brand);
  return label ? `${label} · ${name}` : name;
}

export function matchesDrink(
  item: { name: string; brand?: string | null; normalizedName?: string;
    aliases?: string[]; searchKeywords?: string[] },
  query: string,
) {
  const text = [item.brand, brandLabel(item.brand), item.name, item.normalizedName,
    ...(item.aliases ?? []), ...(item.searchKeywords ?? [])].join(" ").toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

type BrandRecipe = { name: string; brand?: string | null };

export function brandOptions(recipes: BrandRecipe[], picked: BrandRecipe | null) {
  const options = new Map<string, string>();
  for (const recipe of picked ? [...recipes, picked] : recipes) {
    const key = brandKey(recipe.brand);
    if (!options.has(key)) options.set(key, brandLabel(recipe.brand) || "공통");
  }
  return Array.from(options, ([key, label]) => ({ key, label })).sort(
    (a, b) => a.label.localeCompare(b.label, "ko"),
  );
}

export function recipesForBrand<T extends BrandRecipe>(
  recipes: T[],
  key: string,
  picked: BrandRecipe | null,
) {
  const available = recipes.filter((recipe) => brandKey(recipe.brand) === key);
  if (!picked) return { available, match: null };

  // Avoid guessing between different sizes or temperature variants.
  const name = drinkNameKey(picked.name);
  const matches = available.filter((recipe) => drinkNameKey(recipe.name) === name);
  return { available, match: matches.length === 1 ? matches[0] : null };
}

function drinkNameKey(name: string) {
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
  multiple: Set<string>,
) {
  const rows = new Map<string, { key: string; item: T; choices: T[]; hideBrand: boolean }>();
  for (const item of sortedMatches) {
    const name = drinkNameKey(item.name);
    const hideBrand = multiple.has(name);
    const key = hideBrand ? `name:${name}` : `id:${item.id}`;
    const row = rows.get(key);
    if (row) row.choices.push(item);
    else rows.set(key, { key, item, choices: [item], hideBrand });
  }
  return Array.from(rows.values());
}
