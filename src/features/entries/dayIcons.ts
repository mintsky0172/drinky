export type DayIconEntry<K extends string> = {
  iconKey: K;
  iconUrl?: string | null;
  drinkName: string;
  drinkId?: string | null;
  totalMl?: number;
  isWaterOnly?: boolean;
};

export type CustomDayIcon = { url: string; names: string[] };

// Preserve existing local keys and keep case-sensitive image URLs intact.
export function dayIconKey(key: string, url?: string | null) {
  return url ? `url:${url}` : key;
}

export function dayIcons<K extends string>(
  entries: DayIconEntry<K>[],
  override: string | null | undefined,
  normalize: (raw: string) => K,
  publicUrls?: ReadonlySet<string>,
) {
  const scores = new Map<string, { iconKey: K; iconUrl: string | null; score: number }>();
  const custom = new Map<string, CustomDayIcon>();
  const localNames = new Map<K, Set<string>>();
  for (const entry of entries) {
    const iconUrl = entry.iconUrl?.trim() || null;
    const key = dayIconKey(entry.iconKey, iconUrl);
    const score = Number(entry.totalMl ?? 0) * (entry.isWaterOnly ? 0.7 : 1);
    scores.set(key, { iconKey: entry.iconKey, iconUrl, score: (scores.get(key)?.score ?? 0) + score });
    if (iconUrl) {
      const option = custom.get(iconUrl) ?? { url: iconUrl, names: [] as string[] };
      if (!option.names.includes(entry.drinkName)) option.names.push(entry.drinkName);
      custom.set(iconUrl, option);
    } else {
      const names = localNames.get(entry.iconKey) ?? new Set<string>();
      names.add(entry.drinkName);
      localNames.set(entry.iconKey, names);
    }
  }

  const dayChoices = {
    customIcons: [...custom.values()],
    localIcons: Array.from(localNames, ([key, names]) => ({ key, names: [...names] })),
  };
  // Only render a saved URL from the public catalog or this day's recorded icons.
  const url = override?.startsWith("url:") ? override.slice(4) : null;
  if (url && publicUrls?.has(url) && !custom.has(url)) {
    return { iconKey: normalize("default"), iconUrl: url, ...dayChoices };
  }
  const local = override && !override.startsWith("url:") ? normalize(override) : null;
  let chosen = override && !local ? scores.get(override) : undefined;
  if (!chosen && !local) {
    for (const icon of scores.values()) {
      if (!chosen || icon.score > chosen.score) chosen = icon;
    }
  }
  return {
    iconKey: local ?? chosen?.iconKey ?? null,
    iconUrl: chosen?.iconUrl ?? null,
    ...dayChoices,
  };
}
