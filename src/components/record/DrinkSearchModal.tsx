import { brandKey, brandLabel, distinctBrandChoices, groupDrinkResults, matchesDrink, multiBrandNames, searchSizeLabels, sizeDescription, sortByVolume } from "@/src/lib/recipeBrand";
import {
  Alert,
  Image,
  Keyboard,
  Modal,
  ScrollView,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import React, { useEffect, useMemo, useState } from "react";
import { recipeFavorite, type FavoriteRecipe } from "@/src/features/entries/quickDrinks";
import { useDrinkFavorites } from "@/src/features/entries/useQuickDrinks";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/src/constants/colors";
import { TYPOGRAPHY } from "@/src/constants/typography";
import TextField from "@/src/components/ui/TextField";
import DrinkIcon from "@/src/components/common/DrinkIcon";
import { DRINK_ICONS, DrinkIconKey } from "@/src/constants/icons";
import { FlashList, type ListRenderItemInfo } from "@shopify/flash-list";

export type SearchableDrinkItem = FavoriteRecipe & {
  category?: string;
  normalizedName?: string;
  aliases?: string[];
  searchKeywords?: string[];
  drinkIconKey?: string;
  iconUrl?: string | null;
  createdAtMs?: number;
  popularityScore?: number;
  mlPerServing?: number;
};

type Props = {
  allowFavorites?: boolean;
  title?: string;
  brandFilter?: string | null;
  visible: boolean;
  query: string;
  items: SearchableDrinkItem[];
  onChangeQuery: (text: string) => void;
  onPick: (item: SearchableDrinkItem) => void;
  onClose: () => void;
  onReport?: (name: string) => void;
};

const CATEGORY_LABELS: Record<string, string> = {
  coffee: "커피",
  latte: "라떼",
  tea: "차",
  ade: "에이드",
  smoothie: "스무디",
  juice: "주스",
  milk: "우유",
  carbonated: "탄산",
  water: "물",
  other: "기타",
  shake: "쉐이크",
  frappe: "프라페",
};

type SortMode = "name" | "latest" | "popular";
const SORT_OPTIONS: { key: SortMode; label: string }[] = [
  { key: "name", label: "가나다순" },
  { key: "latest", label: "최신등록순" },
  { key: "popular", label: "인기순" },
];

const DrinkSearchModal = ({
  allowFavorites = false,
  title = "음료 검색",
  brandFilter = null,
  visible,
  query,
  items,
  onChangeQuery,
  onPick,
  onClose,
  onReport,
}: Props) => {
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [sortMode, setSortMode] = useState<SortMode>("name");
  const [sortSelectOpen, setSortSelectOpen] = useState(false);

  const [favoriteKey, setFavoriteKey] = useState<string | null>(null);
  const { favorites, toggleFavorite, loading, failed } = useDrinkFavorites(visible && allowFavorites);
  const savedRecipes = useMemo(() => new Map(favorites
    .filter(drink => drink.drinkId && drink.amount === 1 && drink.unit === "cup" && !drink.toppings?.length)
    .map(drink => [drink.drinkId, drink])), [favorites]);
  const toggleRecipe = (recipe: SearchableDrinkItem) => {
    if (failed || loading) {
      Alert.alert(failed ? "즐겨찾기를 불러오지 못했어요" : "즐겨찾기를 불러오는 중이에요", "잠시 후 다시 시도해 주세요.");
      return;
    }
    const drink = savedRecipes.get(recipe.id) ?? recipeFavorite(recipe);
    if (drink) void toggleFavorite(drink);
  };
  const [choiceKey, setChoiceKey] = useState<string | null>(null);
  const sizeLabels = useMemo(() => searchSizeLabels(items), [items]);
  const multiple = useMemo(() => multiBrandNames(items), [items]);
  const available = useMemo(
    () => brandFilter === null
      ? items
      : items.filter((item) => brandKey(item.brand) === brandFilter),
    [items, brandFilter],
  );

  const categoryLabel = (category: string) => {
    if (category === "all") return "전체";
    return CATEGORY_LABELS[category] ?? category;
  };

  const categories = useMemo(() => {
    const raw = Array.from(
      new Set(available.map((item) => item.category).filter(Boolean)),
    ) as string[];
    const sorted = raw.sort((a, b) =>
      categoryLabel(a).localeCompare(categoryLabel(b), "ko"),
    );
    return ["all", ...sorted];
  }, [available]);

  useEffect(() => {
    setFavoriteKey(null);
    setChoiceKey(null);
    if (!visible) return;
    setSelectedCategory("all");
    setSortMode("name");
  }, [visible]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    const compareBySort = (a: SearchableDrinkItem, b: SearchableDrinkItem) => {
      if (sortMode === "latest") {
        const diff = Number(b.createdAtMs ?? 0) - Number(a.createdAtMs ?? 0);
        if (diff !== 0) return diff;
      } else if (sortMode === "popular") {
        const diff =
          Number(b.popularityScore ?? 0) - Number(a.popularityScore ?? 0);
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name, "ko");
    };

    const sorted = available
      .filter((item) => {
        const inCategory =
          selectedCategory === "all" || item.category === selectedCategory;
        if (!inCategory) return false;
        if (!q) return true;

        return matchesDrink(item, q);
      })
      .sort(compareBySort);
    return groupDrinkResults(sorted, multiple).map((group) => ({
      ...group,
      variants: group.choices,
      choices: distinctBrandChoices(group.choices),
    }));
  }, [available, multiple, query, selectedCategory, sortMode]);

  const chosenKey = favoriteKey ?? choiceKey;
  const choosing = chosenKey ? filtered.find(row => row.key === chosenKey) : undefined;
  const close = () => {
    if (favoriteKey) setFavoriteKey(null);
    else if (choiceKey) setChoiceKey(null);
    else onClose();
  };

  const renderItem = ({
    item: { item, choices, variants, key, hideBrand },
    index,
  }: ListRenderItemInfo<(typeof filtered)[number]>) => {
    const selected = variants.some(recipe => savedRecipes.has(recipe.id));
    const favoriteLabel = variants.length > 1 ? "즐겨찾기 선택" : selected ? "즐겨찾기 해제" : "즐겨찾기 추가";
    const favorite = () => {
      Keyboard.dismiss();
      if (variants.length === 1) return toggleRecipe(item);
      setFavoriteKey(key);
    };
    const content = (
      <Pressable
        style={[styles.row, styles.drinkButton]}
        accessibilityRole="button"
        accessibilityHint={choices.length > 1 ? "브랜드 선택 목록을 열어요." : undefined}
        onPress={() => {
          if (choices.length === 1) return onPick(item);
          Keyboard.dismiss();
          setChoiceKey(key);
        }}
      >
        <DrinkIcon
          iconKey={
            item.drinkIconKey && item.drinkIconKey in DRINK_ICONS
              ? (item.drinkIconKey as DrinkIconKey)
              : undefined
          }
          iconUrl={item.iconUrl}
          size={32}
        />
        <Text
          style={styles.rowText}
          numberOfLines={hideBrand ? 1 : 2}
          ellipsizeMode="tail"
          lineBreakStrategyIOS="hangul-word"
        >
          {item.name}
        </Text>
        {choices.length > 1 ? (
          <View style={styles.brandCount}>
            <Text style={styles.brandCountText}>브랜드 {choices.length}개</Text>
            <Ionicons name="chevron-forward" size={15} color={COLORS.semantic.textSecondary} />
          </View>
        ) : !hideBrand && item.brand?.trim() ? (
          <View style={styles.brandDetails}>
            <Text style={styles.rowBrand} numberOfLines={1}>
              {brandLabel(item.brand)}
            </Text>
            {sizeLabels.has(item.id) && (
              <Text style={styles.rowSize} numberOfLines={1} ellipsizeMode="tail">
                {sizeLabels.get(item.id)}
              </Text>
            )}
          </View>
        ) : null}
      </Pressable>
    );
    return (
      <View>
        <View style={styles.resultRow}>
          {content}
          {allowFavorites && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name} ${favoriteLabel}`}
              accessibilityState={{ selected }}
              style={styles.favoriteButton}
              onPress={favorite}
            >
              <FavoriteStar selected={selected} />
            </Pressable>
          )}
        </View>
        {index < filtered.length - 1 ? <View style={styles.sep} /> : null}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      <Pressable style={styles.overlay} onPress={close} />

      <View style={styles.panel}>
        <View style={styles.topBar}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <View style={styles.topBarRight}>
            <Text style={styles.lengthText}>
              {query.trim().length > 0
                ? `검색 결과 ${filtered.length}개`
                : selectedCategory !== "all"
                  ? `카테고리 결과 ${filtered.length}개`
                  : `총 ${filtered.length}개`}
            </Text>
            <Pressable
              style={styles.sortSelect}
              onPress={() => setSortSelectOpen(true)}
            >
              <Text style={styles.sortSelectText}>
                {SORT_OPTIONS.find((o) => o.key === sortMode)?.label ??
                  "가나다순"}
              </Text>
              <Ionicons
                name="chevron-down"
                size={14}
                color={COLORS.semantic.textSecondary}
              />
            </Pressable>
          </View>
        </View>

        <View style={styles.searchInputWrap}>
          {!query && !choosing ? (
            <Text pointerEvents="none" style={styles.searchPlaceholder}>
              음료명 또는 브랜드 검색
            </Text>
          ) : null}
          <TextField
            value={query}
            onChangeText={onChangeQuery}
            placeholder=""
            autoFocus
            leftIcon={
              <Ionicons
                name="search"
                size={18}
                color={COLORS.semantic.textSecondary}
              />
            }
            accessibilityLabel="음료명 또는 브랜드 검색"
            rightIcon={query.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="검색어 지우기"
                onPress={() => onChangeQuery("")}
                hitSlop={8}
                style={styles.clearButton}
              >
                <Ionicons name="close-circle" size={20} color={COLORS.semantic.textSecondary} />
              </Pressable>
            ) : undefined}
            containerStyle={styles.searchInputContainer}
            style={styles.searchInputText}
          />
        </View>

        <View style={{ height: 6 }} />

        <View style={styles.listSection}>
          <FlashList
            data={filtered}
            extraData={savedRecipes}
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
            keyExtractor={(row) => row.key}
            renderItem={renderItem}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <>
                <FlashList
                  data={categories}
                  extraData={selectedCategory}
                  keyExtractor={(item) => item}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.categoryRow}
                  keyboardShouldPersistTaps="handled"
                  ItemSeparatorComponent={CategoryChipSeparator}
                  renderItem={({ item: category }) => {
                    const selected = selectedCategory === category;
                    return (
                      <Pressable
                        style={[
                          styles.categoryChip,
                          selected && styles.categoryChipActive,
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setSelectedCategory(category)}
                      >
                        <Text
                          style={[
                            styles.categoryChipText,
                            selected && styles.categoryChipTextActive,
                          ]}
                        >
                          {categoryLabel(category)}
                        </Text>
                      </Pressable>
                    );
                  }}
                />

                <View style={{ height: 4 }} />
              </>
            }
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyText}>검색 결과가 없어요</Text>
                {selectedCategory !== "all" && (
                  <Pressable
                    accessibilityRole="button"
                    style={styles.resetCategory}
                    onPress={() => setSelectedCategory("all")}
                  >
                    <Text style={styles.brandCountText}>전체 카테고리에서 검색하기</Text>
                  </Pressable>
                )}
                {onReport && (
                  <>
                    <Text style={styles.reportHint}>찾는 음료가 없나요?</Text>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.reportButton}
                      onPress={() => {
                        Keyboard.dismiss();
                        onReport(query.trim());
                      }}
                    >
                      <Ionicons name="add-circle-outline" size={18} color={COLORS.semantic.textPrimary} />
                      <Text style={styles.reportLabel}>음료 제보하기</Text>
                    </Pressable>
                  </>
                )}
              </View>
            }
          />
        </View>
      </View>

      {choosing && (
        <View style={styles.choiceOverlay} accessibilityViewIsModal>
          <Pressable style={styles.overlay} onPress={close} />
          <View style={styles.choiceCard}>
            <View style={styles.topBar}>
              <Text style={styles.title} numberOfLines={1}>
                {choosing.item.name} · {favoriteKey ? "즐겨찾기" : "브랜드 선택"}
              </Text>
              <Pressable accessibilityLabel="닫기" hitSlop={10} onPress={close}>
                <Ionicons name="close" size={20} color={COLORS.semantic.textPrimary} />
              </Pressable>
            </View>
            <ScrollView>
              {favoriteKey ? choosing.choices.flatMap(brand =>
                sortByVolume(choosing.variants.filter(row => brandKey(row.brand) === brandKey(brand.brand))).map(recipe => {
                  const selected = savedRecipes.has(recipe.id);
                  return (
                    <Pressable
                      key={recipe.id}
                      style={styles.row}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => toggleRecipe(recipe)}
                    >
                      <Text style={styles.rowText}>
                        {brandLabel(recipe.brand) || "브랜드 없음"} · {sizeDescription(recipe)}
                      </Text>
                      <FavoriteStar selected={selected} />
                    </Pressable>
                  );
                })
              ) : choosing.choices.map((choice) => (
                <Pressable
                  key={choice.id}
                  style={styles.row}
                  onPress={() => {
                    setChoiceKey(null);
                    onPick(choice);
                  }}
                >
                  <Text style={styles.rowText}>{brandLabel(choice.brand) || "공통"}</Text>
                  {sizeLabels.has(choice.id) && (
                    <Text style={[styles.rowSize, styles.choiceSize]} numberOfLines={1} ellipsizeMode="tail">
                      {sizeLabels.get(choice.id)}
                    </Text>
                  )}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      )}

      <Modal
        transparent
        visible={sortSelectOpen}
        animationType="fade"
        onRequestClose={() => setSortSelectOpen(false)}
      >
        <Pressable
          style={styles.selectOverlay}
          onPress={() => setSortSelectOpen(false)}
        />
        <View style={styles.selectCard}>
          {SORT_OPTIONS.map((option) => {
            const selected = option.key === sortMode;
            return (
              <Pressable
                key={option.key}
                style={[styles.selectRow, selected && styles.selectRowActive]}
                onPress={() => {
                  setSortMode(option.key);
                  setSortSelectOpen(false);
                }}
              >
                <Text
                  style={[
                    styles.selectRowText,
                    selected && styles.selectRowTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Modal>
    </Modal>
  );
};

export default DrinkSearchModal;

function FavoriteStar({ selected }: { selected: boolean }) {
  return (
    <Image
      accessible={false}
      source={selected
        ? require("../../../assets/icons/etc/star.png")
        : require("../../../assets/icons/etc/empty_star.png")}
      style={[styles.star, !selected && styles.emptyStar]}
    />
  );
}

function CategoryChipSeparator() {
  return <View style={styles.categoryChipSeparator} />;
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.ui.overlayBrown40,
  },
  panel: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 90,
    bottom: 24,
    borderRadius: 18,
    padding: 15,
    backgroundColor: COLORS.base.creamPaper,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
  },
  title: {
    flexShrink: 1,
    ...TYPOGRAPHY.preset.h3,
    color: COLORS.semantic.textPrimary,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  topBarRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  lengthText: {
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textSecondary,
  },
  sortSelect: {
    height: 28,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.semantic.surface,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  sortSelectText: {
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textSecondary,
  },
  searchInputWrap: {
    position: "relative",
  },
  searchPlaceholder: {
    position: "absolute",
    top: 10,
    left: 42,
    right: 12,
    zIndex: 1,
    ...TYPOGRAPHY.preset.body,
    color: COLORS.semantic.textMuted,
  },
  clearButton: { height: 44, width: 32, alignItems: "center", justifyContent: "center" },
  searchInputContainer: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.semantic.surface,
    borderRadius: 14,
  },
  searchInputText: {
    ...TYPOGRAPHY.preset.body,
    color: COLORS.semantic.textPrimary,
    lineHeight: 18,
  },
  categoryRow: {
    paddingTop: 4,
    paddingBottom: 6,
    paddingRight: 8,
    paddingLeft: 0,
  },
  categoryChipSeparator: {
    width: 8,
  },
  listSection: {
    flex: 1,
    alignSelf: "stretch",
    width: "100%",
  },
  list: {
    flex: 1,
    alignSelf: "stretch",
    width: "100%",
  },
  listContent: {
    alignItems: "stretch",
    paddingTop: 0,
    paddingBottom: 8,
    justifyContent: "flex-start",
  },
  categoryChip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.semantic.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryChipActive: {
    backgroundColor: COLORS.semantic.textPrimary,
    borderColor: COLORS.semantic.textPrimary,
  },
  categoryChipText: {
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textSecondary,
  },
  categoryChipTextActive: {
    color: COLORS.base.creamPaper,
  },
  choiceOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  choiceCard: {
    maxHeight: "65%",
    borderRadius: 18,
    padding: 18,
    backgroundColor: COLORS.base.creamPaper,
  },
  selectOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "transparent",
  },
  selectCard: {
    position: "absolute",
    right: 24,
    top: 138,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.base.creamPaper,
    overflow: "hidden",
  },
  selectRow: {
    minWidth: 120,
    paddingHorizontal: 12,
    height: 38,
    justifyContent: "center",
  },
  selectRowActive: {
    backgroundColor: COLORS.base.warmBeige,
  },
  selectRowText: {
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textSecondary,
  },
  selectRowTextActive: {
    color: COLORS.semantic.textPrimary,
  },
  resultRow: { flexDirection: "row", alignItems: "center" },
  drinkButton: { flex: 1, minWidth: 0 },
  favoriteButton: {
    width: 44, height: 44, alignItems: "center", justifyContent: "center",
  },
  // The 64px assets include transparent padding around the star.
  star: { width: 27, height: 27 },
  emptyStar: { opacity: 0.35 },
  row: {
    backgroundColor: COLORS.base.creamPaper,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 10,
    paddingVertical: 12,
  },
  rowText: {
    ...TYPOGRAPHY.preset.body,
    color: COLORS.semantic.textPrimary,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  brandCount: { flexDirection: "row", alignItems: "center", gap: 4 },
  brandCountText: { ...TYPOGRAPHY.preset.caption, color: COLORS.semantic.textSecondary },
  brandDetails: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    maxWidth: "52%",
    gap: 6,
  },
  rowBrand: {
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textPrimary,
    opacity: 0.6,
    textAlign: "right",
    flexShrink: 1,
  },
  rowSize: {
    ...TYPOGRAPHY.preset.caption,
    fontSize: 11,
    lineHeight: 15,
    color: COLORS.semantic.textPrimary,
    opacity: 0.45,
    textAlign: "right",
    flexShrink: 1,
    minWidth: 44,
  },
  choiceSize: { maxWidth: "55%" },
  sep: {
    height: 1,
    backgroundColor: COLORS.ui.border,
  },
  resetCategory: { minHeight: 44, justifyContent: "center" },
  reportHint: { ...TYPOGRAPHY.preset.body, color: COLORS.semantic.textPrimary, marginTop: 16 },
  reportButton: {
    marginTop: 10,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: COLORS.base.warmBeige,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  reportLabel: { ...TYPOGRAPHY.preset.body, color: COLORS.semantic.textPrimary },
  emptyWrap: {
    paddingVertical: 24,
    alignItems: "center",
  },
  emptyText: {
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textSecondary,
  },
});
