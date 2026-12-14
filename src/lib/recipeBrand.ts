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
