import type { CustomDayIcon } from "./dayIcons";

type IconRecipe = {
  id: string;
  name?: string;
  ingredientIconUrl?: string | null;
  ingredientIconUpdatedAt?: { toMillis(): number };
  createdAt?: { toMillis(): number };
  isPublic?: boolean;
  deletedAt?: unknown;
};

export function ingredientCatalog(recipes: IconRecipe[], includeHidden = false) {
  const registered = new Map<string, number>();
  const byRecipe = new Map<string, string>();
  const byUrl = new Map<string, CustomDayIcon>();
  for (const recipe of recipes) {
    if (recipe.deletedAt || (!includeHidden && recipe.isPublic !== true)) continue;
    const url = recipe.ingredientIconUrl?.trim();
    if (!url) continue;
    byRecipe.set(recipe.id, url);
    // Reusing an upload on another recipe must not move it to the bottom.
    const stamp = url.split("?")[0].match(/_(\d{13})\.png$/i)?.[1];
    const time = stamp ? Number(stamp) : recipe.ingredientIconUpdatedAt?.toMillis?.() ?? recipe.createdAt?.toMillis?.();
    if (time != null) registered.set(url, Math.min(registered.get(url) ?? Infinity, time));
    const icon = byUrl.get(url) ?? { url, names: [] as string[] };
    const name = recipe.name?.trim();
    if (name && !icon.names.includes(name)) icon.names.push(name);
    byUrl.set(url, icon);
  }
  const icons = [...byUrl.values()];
  for (const icon of icons) icon.names.sort((a, b) => a.localeCompare(b, "ko"));
  // Merge after sorting so identical uploads retain their earliest registration.
  icons.sort((a, b) => (registered.get(a.url) ?? 0) - (registered.get(b.url) ?? 0)
    || (a.names[0] ?? "").localeCompare(b.names[0] ?? "", "ko"));
  return { icons, byRecipe, urls: new Set(byUrl.keys()) };
}

// Keep original URLs for stored overrides, even when a different copy represents the group.
export function mergeIngredientIcons(icons: CustomDayIcon[], fingerprints: ReadonlyMap<string, string>) {
  const groups = new Map<string, CustomDayIcon>();
  const aliases = new Map<string, string>();
  for (const { url, names } of icons) {
    const identity = fingerprints.get(url) || url;
    const group = groups.get(identity) ?? { url, names: [] as string[] };
    group.names = [...new Set([...group.names, ...names])];
    groups.set(identity, group);
    aliases.set(url, group.url);
  }
  return { icons: [...groups.values()], aliases };
}

export function iconSections(
  day: CustomDayIcon[], catalog: CustomDayIcon[], aliases: ReadonlyMap<string, string>, search: string,
) {
  const today = new Map<string, CustomDayIcon>();
  for (const icon of day) {
    const key = aliases.get(icon.url) ?? icon.url;
    const row = today.get(key) ?? { url: icon.url, names: [] as string[] };
    row.names = [...new Set([...row.names, ...icon.names])];
    today.set(key, row);
  }
  const orderedDay: CustomDayIcon[] = [];
  const rest: CustomDayIcon[] = [];
  for (const icon of catalog) {
    const row = today.get(icon.url);
    if (row) {
      row.names = [...new Set([...row.names, ...icon.names])];
      orderedDay.push(row);
      today.delete(icon.url);
    } else rest.push(icon);
  }
  const matches = (icon: CustomDayIcon) => !search || icon.names.some(name =>
    name.toLowerCase().includes(search));
  return { today: [...today.values(), ...orderedDay].filter(matches), rest: rest.filter(matches) };
}
