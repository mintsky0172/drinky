import { useIngredientCatalog } from "@/src/features/entries/useIngredientCatalog";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import React, { useRef, useState } from "react";
import { useNavigation, usePreventRemove } from "@react-navigation/native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/src/providers/AuthProvider";
import { DuplicateRecipeError, saveRecipes, type Recipe } from "@/src/lib/admin/adminApi";
import {
  adminBrand,
  existingVariant,
  missingNutrition,
  mergeSearchFields,
  uniqueValues,
  newSize,
  NO_BRAND,
  newVariant,
  nutritionFields,
  prepareVariants,
  renameBrand,
  duplicateBrands,
  sortEditDrafts,
  type VariantDraft,
} from "@/src/features/admin/recipeVariants";
import SearchFieldPicker from "./SearchFieldPicker";
import Toast from "react-native-toast-message";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/src/constants/colors";
import AppText from "@/src/components/ui/AppText";
import IconSelectField from "@/src/components/common/IconSelectField";
import Input from "@/src/components/ui/Input";
import IconPickerModal from "@/src/components/home/IconPickerModal";
import DrinkIcon from "@/src/components/common/DrinkIcon";
import IngredientIcon from "@/src/components/common/IngredientIcon";
import ToggleRow from "@/src/components/common/ToggleRow";
import {
  DRINK_ICONS,
  INGREDIENT_ICONS,
  type DrinkIconKey,
  type IngredientIconKey,
} from "@/src/constants/icons";
import BrandField, { BRAND_OPTIONS } from "@/src/components/common/BrandField";
import * as ImagePicker from "expo-image-picker";

const brandOptions = [NO_BRAND, ...BRAND_OPTIONS];

const CATEGORY_OPTIONS = [
  { value: "other", label: "기타" },
  { value: "latte", label: "라떼" },
  { value: "water", label: "물" },
  { value: "shake", label: "쉐이크" },
  { value: "smoothie", label: "스무디" },
  { value: "ade", label: "에이드" },
  { value: "milk", label: "우유" },
  { value: "juice", label: "주스" },
  { value: "tea", label: "차" },
  { value: "coffee", label: "커피" },
  { value: "carbonated", label: "탄산" },
  { value: "frappe", label: "프라페" },
] as const;

async function pickIconImage() {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    // 시스템 크롭 화면은 PNG의 투명 영역을 흰색으로 평면화할 수 있어요.
    // 원본을 그대로 받아야 알파 채널이 보존됩니다.
    allowsEditing: false,
    aspect: [1, 1],
    quality: 1,
  });

  if (result.canceled) return null;

  return result.assets[0].uri;
}

const RecipeFormScreen = ({ originals = [] }: { originals?: Recipe[] }) => {
  const original = originals[0];
  const [editingBrand, setEditingBrand] = useState<{ group: VariantDraft[]; value: string } | null>(null);
  const [sizeFocus, setSizeFocus] = useState<number | null>(null);
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{
    reportId?: string;
    prefillBrand?: string;
    prefillName?: string;
  }>();
  const reportId = Array.isArray(params.reportId)
    ? params.reportId[0]
    : params.reportId;

  const [saving, setSaving] = useState(false);

  const [name, setName] = useState(original?.name ?? params.prefillName ?? "");
  const nextId = useRef(Math.max(1, originals.length));
  const [drafts, setDrafts] = useState<VariantDraft[]>(() => original
    ? originals.map(existingVariant)
    : [newVariant(0, params.prefillBrand)],
  );
  const [editingVolume, setEditingVolume] = useState<VariantDraft | null>(null);
  const displayDrafts = sortEditDrafts(drafts, originals.length, editingVolume);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const groupKey = (row: VariantDraft) => {
    const root = row.sizeSourceId ?? row.id;
    return originals[root] ? adminBrand(row.brand).toLowerCase() : `draft:${root}`;
  };
  const groups = new Map<string, VariantDraft[]>();
  for (const draft of displayDrafts) {
    const key = groupKey(draft);
    const group = groups.get(key);
    if (group) group.push(draft);
    else groups.set(key, [draft]);
  }
  const primaryNumber = displayDrafts.findIndex((row) => row.id === 0) + 1;
  const addedCount = drafts.filter(row => !originals[row.id]).length;
  const showSettings = !original || primaryNumber > 0 || drafts.some(row =>
    !originals[row.id] && !originals[row.sizeSourceId ?? row.id]);
  const changeBrand = (group: VariantDraft[], value: string) => {
    const others = drafts.filter(row => !group.some(member => member.id === row.id));
    if (duplicateBrands(renameBrand(group, group, value), others).length) {
      Alert.alert("같은 사이즈가 있어요", "이미 등록된 브랜드와 사이즈가 겹쳐요. 사이즈명을 먼저 변경해 주세요.");
      return;
    }
    setCollapsed(keys => keys.filter(key => key !== adminBrand(value).toLowerCase()));
    setDrafts(rows => renameBrand(rows, group, value));
    setEditingBrand(null);
  };
  const removeBrand = (group: VariantDraft[]) => {
    const last = group.length === drafts.length;
    const brand = adminBrand(group[0].brand);
    Alert.alert(last ? "브랜드 이름을 지울까요?" : `${brand} 브랜드를 삭제할까요?`,
      last
        ? `마지막 브랜드예요. 사이즈 ${group.length}개의 영양정보를 유지하고 ‘브랜드 없음’으로 변경해요.`
        : `저장하면 이 음료에서 ${brand} 사이즈 ${group.length}개가 모두 사라져요. 기존 음료 기록은 유지돼요.`,
      [
        { text: "취소", style: "cancel" },
        { text: last ? "브랜드 없음으로 변경" : "삭제", style: "destructive", onPress: () => {
          if (last) changeBrand(group, NO_BRAND);
          else setDrafts(rows => rows.filter(row => !group.some(member => member.id === row.id)));
        } },
      ]);
  };
  const updateDraft = (id: number, patch: Partial<VariantDraft>) => {
    setDrafts((rows) => rows.map((row) => {
      if (row.id === id) return { ...row, ...patch };
      if (row.sizeSourceId === id && patch.brand !== undefined) {
        return { ...row, brand: patch.brand };
      }
      return row;
    }));
  };
  const addSize = (source: VariantDraft) => {
    const row = newSize(nextId.current++, source);
    const brand = row.brand;
    setCollapsed(keys => keys.filter(key => key !== groupKey(source)));
    setSizeFocus(row.id);
    setDrafts((rows) => {
      const next = rows.map((item) => item.id === source.id ? { ...item, brand } : item);
      next.splice(rows.findIndex((item) => item.id === source.id) + 1, 0, row);
      return next;
    });
  };
  const [category, setCategory] = useState<string>(original?.category ?? "other");
  const [drinkIconKey, setDrinkIconKey] = useState(original?.drinkIconKey ?? "");
  const [pendingDrinkIconUri, setPendingDrinkIconUri] = useState<string | null>(
    null,
  );
  const catalog = useIngredientCatalog(true);
  const [ingredientIconUrl, setIngredientIconUrl] = useState(original?.ingredientIconUrl ?? "");
  const [calendarIconKey, setCalendarIconKey] = useState(original?.calendarIconKey ?? "");
  const [pendingIngredientIconUri, setPendingIngredientIconUri] = useState<
    string | null
  >(null);
  const [isWaterOnly, setIsWaterOnly] = useState(original?.isWaterOnly ?? false);
  const [isPublic, setIsPublic] = useState(original?.isPublic ?? true);

  const [aliases, setAliases] = useState<string[]>(original?.aliases ?? []);
  const [searchKeywords, setSearchKeywords] = useState<string[]>(original?.searchKeywords ?? []);
  const [tags, setTags] = useState<string[]>(original?.tags ?? []);
  const [iconPickerTarget, setIconPickerTarget] = useState<
    "drink" | "ingredient" | null
  >(null);

  const [pickingSearchFields, setPickingSearchFields] = useState(false);
  const [aliasDraft, setAliasDraft] = useState("");
  const [keywordDraft, setKeywordDraft] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const keywords = {
    aliases: aliasDraft.trim() ? uniqueValues([...aliases, ...splitCommaText(aliasDraft)]) : aliases,
    searchKeywords: keywordDraft.trim() ? uniqueValues([...searchKeywords, ...splitCommaText(keywordDraft)]) : searchKeywords,
    tags: tagDraft.trim() ? uniqueValues([...tags, ...splitCommaText(tagDraft)]) : tags,
  };
  const formKey = JSON.stringify({
    name, drafts, category, drinkIconKey, calendarIconKey, pendingDrinkIconUri,
    ingredientIconUrl, pendingIngredientIconUri, isWaterOnly, isPublic, keywords,
  });
  const initialForm = useRef(formKey);
  const saved = useRef(false);
  const navigation = useNavigation();
  usePreventRemove(saving || initialForm.current !== formKey, ({ data }) => {
    if (saved.current) {
      navigation.dispatch(data.action);
      return;
    }
    if (saving) return;
    Alert.alert("저장하지 않고 나갈까요?", "작성한 변경 사항이 사라져요.", [
      { text: "계속 작성", style: "cancel" },
      { text: "나가기", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const [attempted, setAttempted] = useState(false);
  const { variants, sources, edits, removedIds, errors: validationErrors, warnings: validationWarnings } =
    prepareVariants(displayDrafts, originals);
  if (showSettings && !name.trim()) validationErrors.push("음료명을 입력해 주세요.");
  if (showSettings && !drinkIconKey && !pendingDrinkIconUri && !original?.iconUrl) {
    validationErrors.push("음료 아이콘 또는 커스텀 아이콘을 선택해 주세요.");
  }
  if (showSettings && !calendarIconKey && !pendingIngredientIconUri && !ingredientIconUrl) {
    validationErrors.push("재료 아이콘 또는 커스텀 아이콘을 선택해 주세요.");
  }
  if (showSettings && isWaterOnly && category !== "water") {
    validationWarnings.push("수분 섭취로 인정되는데 카테고리가 물이 아니에요.");
  }
  const canSave = !validationErrors.length && !saving;

  const saveLabel = original
    ? addedCount > 0
      ? `저장하고 레시피 ${addedCount}개 추가`
      : "저장하기"
    : `레시피 ${drafts.length}개 추가하기`;

  const handleSave = async () => {
    setAttempted(true);
    if (!user || saving) return;
    if (!canSave) {
      setCollapsed([]);
      Toast.show({ type: "error", text1: validationErrors[0] });
      return;
    }
    try {
      setSaving(true);
      const shared = {
        name: name.trim(),
        category,
        drinkIconKey: drinkIconKey.trim(),
        calendarIconKey: calendarIconKey.trim(),
        ...(original?.iconUrl && { iconUrl: original.iconUrl }),
        ...(ingredientIconUrl && { ingredientIconUrl }),
        isWaterOnly,
        isPublic,
        normalizedName: name.replace(/\s/g, ""),
        ...keywords,
      };
      const recalculated = await saveRecipes(
        variants.map((variant, index) => {
          // A new size for a sibling must retain that brand's visibility and icons.
          const sourceId = sources[index];
          const source = sourceId !== undefined && sourceId > 0 ? originals[sourceId] : undefined;
          if (!source) return { ...shared, ...variant };
          return {
            name: source.name ?? shared.name,
            normalizedName: source.normalizedName ?? shared.normalizedName,
            category: source.category ?? shared.category,
            drinkIconKey: source.drinkIconKey ?? "",
            calendarIconKey: source.calendarIconKey ?? "",
            ...(source.iconUrl && { iconUrl: source.iconUrl }),
            ...(source.ingredientIconUrl && { ingredientIconUrl: source.ingredientIconUrl }),
            isPublic: source.isPublic !== false,
            isWaterOnly: Boolean(source.isWaterOnly),
            aliases: source.aliases ?? [],
            searchKeywords: source.searchKeywords ?? [],
            tags: source.tags ?? [],
            ...variant,
          };
        }),
        user.uid,
        {
          original: primaryNumber ? original : undefined,
          removedIds,
          edits,
          independentIcons: sources.map((id) => !!id && !!originals[id]),
          drinkUri: showSettings ? pendingDrinkIconUri : null,
          ingredientUri: showSettings ? pendingIngredientIconUri : null,
          reportId,
        },
      );
      Toast.show({
        type: recalculated === null ? "error" : "success",
        text1: recalculated === null
          ? "레시피는 저장했지만 이전 기록의 칼로리를 갱신하지 못했어요"
          : original
            ? addedCount > 0
              ? `변경 내용을 저장하고 레시피 ${addedCount}개를 추가했어요`
              : "변경 내용을 저장했어요"
            : `레시피 ${variants.length}개를 추가했어요`,
        ...(recalculated && { text2: `이전 기록 ${recalculated}건의 칼로리를 갱신했어요.` }),
      });
      saved.current = true;
      router.back();
    } catch (error) {
      Toast.show({
        type: "error",
        text1: error instanceof DuplicateRecipeError
          ? error.message
          : "저장에 실패했어요. 다시 시도해 주세요.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePickDrinkCustomIcon = async () => {
    const uri = await pickIconImage();
    if (!uri) return;
    setPendingDrinkIconUri(uri);
  };

  const handlePickIngredientCustomIcon = async () => {
    const uri = await pickIconImage();
    if (!uri) return;
    setPendingIngredientIconUri(uri);
  };

  const nutritionCard = (
    <View style={styles.sectionCard}>
      <AppText preset="h2" style={styles.sectionTitle}>
        브랜드·사이즈별 영양 정보 {original ? `· ${drafts.length}개` : ""}
      </AppText>
      <AppText preset="caption" style={styles.inputLabel}>
        {original
          ? "숨김 레시피도 함께 표시해요. 값이 없는 칸은 그대로 두거나 0을 직접 입력하세요."
          : "브랜드가 없으면 ‘브랜드 없음’을 선택하세요. 모르는 영양성분은 비워 두고 실제로 0인 경우에만 0을 입력하세요."}
      </AppText>
      <AppText preset="caption" style={styles.inputLabel}>
        사이즈명을 비우면 기본으로 표시돼요. 사이즈마다 한 잔의 용량과 영양값을 입력하세요.
      </AppText>
      {displayDrafts.map((draft, index) => {
        const key = groupKey(draft);
        const group = groups.get(key)!;
        const expanded = !collapsed.includes(key);
        const first = group[0] === draft;
        const missing = first ? group.filter(row => missingNutrition(row).length).length : 0;
        return (
          <React.Fragment key={draft.id}>
            {first && (
              <Pressable
                style={styles.brandHeader}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => {
                  setSizeFocus(null);
                  setCollapsed(keys => expanded ? [...keys, key] : keys.filter(k => k !== key));
                }}
              >
                <AppText preset="h3" numberOfLines={1} style={styles.variantTitle}>
                  {draft.brand.trim() || "브랜드 선택"}
                </AppText>
                <AppText preset="caption">
                  {group.length}개{missing ? ` · 누락 ${missing}개` : ""}
                </AppText>
                <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={16} color={COLORS.semantic.textPrimary} />
              </Pressable>
            )}
            {expanded && (
              <View style={styles.variant}>
                {first && group.some(row => originals[row.id]) && (
                  <View style={styles.brandActions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={saving}
                      hitSlop={6}
                      onPress={() => setEditingBrand({ group, value: draft.brand })}
                    >
                      <AppText preset="body">브랜드 변경</AppText>
                    </Pressable>
                    {(group.length < drafts.length || adminBrand(draft.brand) !== NO_BRAND) && (
                      <Pressable accessibilityRole="button" disabled={saving} hitSlop={6} onPress={() => removeBrand(group)}>
                        <AppText preset="body" style={styles.removeText}>브랜드 삭제</AppText>
                      </Pressable>
                    )}
                  </View>
                )}
                <View style={styles.headerRow}>
                  <AppText preset="body" numberOfLines={1} style={styles.variantTitle}>
                    {index + 1}. {draft.sizeLabel.trim() || "기본"}
                    {originals[draft.sizeSourceId ?? draft.id]?.isPublic === false ? " · 숨김" : ""}
                  </AppText>
                  {drafts.length > 1 && !originals[draft.id] && (
                    <Pressable
                      disabled={saving}
                      accessibilityLabel={`${index + 1}번 레시피 삭제`}
                      hitSlop={8}
                      onPress={() => setDrafts((rows) => rows
                        .filter((row) => row.id !== draft.id)
                        .map((row) => row.sizeSourceId === draft.id ? { ...row, sizeSourceId: undefined } : row)
                      )}
                    >
                      <AppText preset="body" style={styles.removeText}>삭제</AppText>
                    </Pressable>
                  )}
                </View>
                {draft.sizeSourceId === undefined && !originals[draft.id] && (
                  <BrandField
                    options={brandOptions}
                    value={draft.brand}
                    onChangeText={(brand) => updateDraft(draft.id, { brand })}
                  />
                )}
                <View style={styles.sizeRow}>
                  <TextInput
                    style={[styles.input, styles.sizeInput]}
                    placeholder="사이즈명 (예: M, 그란데)"
                    placeholderTextColor={COLORS.semantic.textMuted}
                    value={draft.sizeLabel}
                    accessibilityLabel={`${index + 1}번 ${draft.brand} 사이즈명`}
                    onChangeText={(sizeLabel) => updateDraft(draft.id, { sizeLabel })}
                    autoFocus={sizeFocus === draft.id}
                    editable={!saving}
                  />
                </View>
                <View style={styles.nutritionGrid}>
                  {nutritionFields.map(([field, label]) => (
                    <View key={field} style={styles.nutritionCell}>
                      <AppText preset="caption" style={styles.inputLabel} numberOfLines={1} adjustsFontSizeToFit>
                        {field === "mlPerServing" ? "용량(mL)" : label}
                      </AppText>
                      <TextInput
                        style={[styles.input, styles.nutritionInput]}
                        accessibilityLabel={`${index + 1}번 ${draft.brand} ${label}`}
                        value={draft[field]}
                        placeholder="—"
                        placeholderTextColor={COLORS.semantic.textMuted}
                        onFocus={field === "mlPerServing" ? () => setEditingVolume(draft) : undefined}
                        onBlur={field === "mlPerServing" ? () => setEditingVolume(null) : undefined}
                        onChangeText={(value) => updateDraft(draft.id, { [field]: value })}
                        keyboardType="decimal-pad"
                        editable={!saving}
                      />
                    </View>
                  ))}
                </View>
                <View style={styles.sizeActions}>
                  <Pressable
                    style={styles.addSize}
                    accessibilityRole="button"
                    accessibilityLabel={`${draft.brand || NO_BRAND} 사이즈 추가`}
                    disabled={saving}
                    onPress={() => addSize(draft)}
                  >
                    <Ionicons name="add" size={16} color={COLORS.semantic.textPrimary} />
                    <AppText preset="body">사이즈 추가</AppText>
                  </Pressable>
                </View>
              </View>
            )}
          </React.Fragment>
        );
      })}
      <Pressable
        style={styles.addBrand}
        disabled={saving}
        onPress={() => {
          const draft = newVariant(nextId.current++);
          setDrafts((rows) => [...rows, draft]);
        }}
      >
        <Ionicons name="add" size={18} color={COLORS.semantic.textPrimary} />
        <AppText preset="body">브랜드 추가</AppText>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.headerRow}>
            <Pressable onPress={() => router.back()} hitSlop={8}>
              <Ionicons
                name="chevron-back"
                size={22}
                color={COLORS.semantic.textPrimary}
              />
            </Pressable>

            <AppText preset="h1" numberOfLines={1} style={{ flexShrink: 1 }}>
              {original ? `${original.name} 수정` : "새 레시피 추가"}
            </AppText>

            {original ? (
              <Pressable onPress={handleSave} disabled={saving} hitSlop={10} accessibilityRole="button">
                <AppText preset="h3" color={COLORS.primary.caramel}>
                  {saving ? "저장 중" : "저장"}
                </AppText>
              </Pressable>
            ) : <View style={{ width: 22 }} />}
          </View>

          {original && nutritionCard}
          {removedIds.length > 0 && (
            <AppText preset="body" style={styles.removeText}>
              저장 시 레시피 {removedIds.length}개 삭제 예정
            </AppText>
          )}
          {showSettings && (
            <>
            <View style={styles.sectionCard}>
              <AppText preset="h2" style={styles.sectionTitle}>
                기본 정보
              </AppText>
              {original && (
                <AppText preset="caption" style={styles.inputLabel}>
                  {primaryNumber
                    ? `아래 설정은 ${primaryNumber}번 레시피와 그 브랜드의 새 사이즈, 새 브랜드에 적용돼요.`
                    : "아래 설정은 새 브랜드에 적용돼요."}
                </AppText>
              )}

              <Input label="음료명" value={name} onChangeText={setName} />
              <IconSelectField
                label="음료 아이콘"
                value={drinkIconKey}
                placeholder="음료 아이콘을 선택해 주세요"
                icon={
                  <DrinkIcon
                    iconKey={resolveOptionalDrinkIconKey(drinkIconKey)}
                    iconUrl={pendingDrinkIconUri ?? original?.iconUrl}
                    size={28}
                  />
                }
                onPress={() => setIconPickerTarget("drink")}
              />
              <UploadIconField
                label="커스텀 음료 아이콘"
                status={
                  pendingDrinkIconUri
                    ? "새 이미지가 선택됐어요. 저장하면 업로드돼요."
                    : original?.iconUrl
                      ? "등록된 이미지를 새 브랜드에도 사용해요."
                      : "기본 로컬 아이콘 대신 사용할 이미지를 업로드할 수 있어요."
                }
                onPress={handlePickDrinkCustomIcon}
              />
              <IconSelectField
                label="재료 아이콘"
                value={pendingIngredientIconUri || ingredientIconUrl ? "커스텀 재료 아이콘" : calendarIconKey}
                placeholder="재료 아이콘을 선택해 주세요"
                icon={
                  <IngredientIcon
                    iconKey={resolveIngredientIconKey(calendarIconKey)}
                    iconUrl={pendingIngredientIconUri ?? ingredientIconUrl}
                    size={28}
                  />
                }
                onPress={() => setIconPickerTarget("ingredient")}
              />
              <UploadIconField
                label="커스텀 재료 아이콘"
                status={
                  pendingIngredientIconUri
                    ? "새 이미지가 선택됐어요. 저장하면 업로드돼요."
                    : ingredientIconUrl
                      ? "등록된 이미지를 새 브랜드에도 사용해요."
                      : "기본 로컬 아이콘 대신 사용할 이미지를 업로드할 수 있어요."
                }
                onPress={handlePickIngredientCustomIcon}
              />
            </View>

            <View style={styles.sectionCard}>
              <AppText preset="h2" style={styles.sectionTitle}>
                카테고리
              </AppText>

              <View style={styles.chipWrap}>
                {CATEGORY_OPTIONS.map((option) => {
                  const selected = category === option.value;

                  return (
                    <Pressable
                      key={option.value}
                      style={[styles.chip, selected && styles.chipActive]}
                      onPress={() => setCategory(option.value)}
                    >
                      <AppText
                        preset="body"
                        style={[
                          styles.chipText,
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {option.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {!original && nutritionCard}

            <View style={styles.sectionCard}>
              <AppText preset="h2" style={styles.sectionTitle}>
                기타 설정
              </AppText>

              <ToggleRow
                label="수분 섭취로 계산"
                value={isWaterOnly}
                onValueChange={setIsWaterOnly}
              />
              <ToggleRow
                label="공개 상태"
                value={isPublic}
                onValueChange={setIsPublic}
              />
            </View>

            <View style={styles.sectionCard}>
              <AppText preset="h2" style={styles.sectionTitle}>
                검색용 필드
              </AppText>

              <Pressable
                style={[styles.addBrand, styles.inputGroup]}
                accessibilityRole="button"
                disabled={saving}
                onPress={() => setPickingSearchFields(true)}
              >
                <Ionicons name="copy-outline" size={16} color={COLORS.semantic.textPrimary} />
                <AppText preset="body">다른 음료의 검색용 필드 복사</AppText>
              </Pressable>
              {pickingSearchFields && (
                <SearchFieldPicker
                  onClose={() => setPickingSearchFields(false)}
                  onSelect={source => {
                    const merged = mergeSearchFields(keywords, source);
                    setAliases(merged.aliases);
                    setSearchKeywords(merged.searchKeywords);
                    setTags(merged.tags);
                    setAliasDraft("");
                    setKeywordDraft("");
                    setTagDraft("");
                    setPickingSearchFields(false);
                  }}
                />
              )}

              <ChipInput
                label="동의어"
                draft={aliasDraft}
                setDraft={setAliasDraft}
                values={aliases}
                onChangeValues={setAliases}
                placeholder="입력 후 엔터 또는 쉼표"
              />
              <ChipInput
                label="검색 키워드"
                draft={keywordDraft}
                setDraft={setKeywordDraft}
                values={searchKeywords}
                onChangeValues={setSearchKeywords}
                placeholder="입력 후 엔터 또는 쉼표"
              />
              <ChipInput
                label="태그"
                draft={tagDraft}
                setDraft={setTagDraft}
                values={tags}
                onChangeValues={setTags}
                placeholder="입력 후 엔터 또는 쉼표"
              />
            </View>

            </>
          )}
          {attempted && validationErrors.length > 0 ? (
            <View style={styles.validationBoxError}>
              <AppText preset="caption" style={styles.validationBoxTitleError}>
                저장 전에 확인해 주세요
              </AppText>

              {validationErrors.map((message) => (
                <AppText
                  key={message}
                  preset="body"
                  style={styles.validationBoxText}
                >
                  • {message}
                </AppText>
              ))}
            </View>
          ) : null}

          {validationWarnings.length > 0 ? (
            <View style={styles.validationBoxWarning}>
              <AppText
                preset="caption"
                style={styles.validationBoxTitleWarning}
              >
                참고하면 좋은 항목
              </AppText>

              {validationWarnings.map((message) => (
                <AppText
                  key={message}
                  preset="body"
                  style={styles.validationBoxText}
                >
                  • {message}
                </AppText>
              ))}
            </View>
          ) : null}

          <Pressable
            style={[
              styles.saveButton,
              !canSave && styles.saveButtonInactive,
              saving && styles.saveButtonDisabled,
            ]}
            onPress={handleSave}
            disabled={saving}
          >
            <AppText preset="h2">{saving ? "저장 중..." : saveLabel}</AppText>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      {iconPickerTarget === "drink" ? (
        <IconPickerModal
          visible
          type="drink"
          sortOrder="latest"
          selectedKey={resolveDrinkIconKey(drinkIconKey)}
          onSelect={(key) => {
            setDrinkIconKey(key);
            setIconPickerTarget(null);
          }}
          onClose={() => setIconPickerTarget(null)}
          onResetToDefault={() => {
            setDrinkIconKey("");
            setIconPickerTarget(null);
          }}
          title="음료 아이콘 선택"
          subtitle="이 음료를 가장 잘 나타내는 아이콘을 골라 주세요."
        />
      ) : iconPickerTarget === "ingredient" ? (
        <IconPickerModal
          visible
          type="ingredient"
          selectedKey={resolveIngredientIconKey(calendarIconKey)}
          selectedUrl={pendingIngredientIconUri ?? ingredientIconUrl}
          catalogIcons={catalog.icons}
          iconAliases={catalog.aliases}
          catalogFailed={catalog.failed}
          onSelect={(key, url) => {
            setPendingIngredientIconUri(null);
            setIngredientIconUrl(url ?? "");
            setCalendarIconKey(key);
            setIconPickerTarget(null);
          }}
          onClose={() => setIconPickerTarget(null)}
          onResetToDefault={() => {
            setPendingIngredientIconUri(null);
            setIngredientIconUrl("");
            setCalendarIconKey("");
            setIconPickerTarget(null);
          }}
          title="재료 아이콘 선택"
          subtitle="달력과 홈에서 보여줄 대표 아이콘을 골라 주세요."
        />
      ) : null}
      {editingBrand && (
        <Modal transparent animationType="fade" visible onRequestClose={() => setEditingBrand(null)}>
          <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : "height"}>
            <ScrollView contentContainerStyle={styles.dialog} keyboardShouldPersistTaps="handled">
              <View style={styles.sectionCard}>
                <AppText preset="h2" style={styles.sectionTitle}>브랜드 변경</AppText>
                <AppText preset="caption" style={styles.inputLabel}>
                  {editingBrand.group[0].brand}의 사이즈 {editingBrand.group.length}개에 모두 적용돼요.
                </AppText>
                <BrandField
                  options={brandOptions}
                  value={editingBrand.value}
                  onChangeText={value => setEditingBrand({ ...editingBrand, value })}
                />
                <View style={styles.brandActions}>
                  <Pressable hitSlop={8} onPress={() => setEditingBrand(null)}>
                    <AppText preset="body">취소</AppText>
                  </Pressable>
                  <Pressable
                    hitSlop={8}
                    disabled={!editingBrand.value.trim()}
                    style={{ opacity: editingBrand.value.trim() ? 1 : 0.4 }}
                    onPress={() => changeBrand(editingBrand.group, editingBrand.value)}
                  >
                    <AppText preset="h3">적용</AppText>
                  </Pressable>
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>
      )}
    </SafeAreaView>
  );
};

export default RecipeFormScreen;

function splitCommaText(text: string) {
  return text
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function ChipInput({
  draft,
  setDraft,
  label,
  values,
  onChangeValues,
  placeholder,
}: {
  label: string;
  draft: string;
  setDraft: (value: string) => void;
  values: string[];
  onChangeValues: (values: string[]) => void;
  placeholder?: string;
}) {

  const commitDraft = () => {
    const next = uniqueValues([...values, ...splitCommaText(draft)]);
    if (next.length !== values.length) {
      onChangeValues(next);
    }
    setDraft("");
  };

  const handleChangeText = (text: string) => {
    if (text.includes(",") || text.includes("\n")) {
      const parts = splitCommaText(text.replace(/\n/g, ","));
      if (parts.length > 0) {
        onChangeValues(uniqueValues([...values, ...parts]));
      }
      setDraft("");
      return;
    }
    setDraft(text);
  };

  return (
    <View style={styles.inputGroup}>
      <AppText preset="caption" style={styles.inputLabel}>
        {label}
      </AppText>

      <View style={styles.chipInputWrap}>
        {values.length > 0 ? (
          <View style={styles.valueChipWrap}>
            {values.map((value) => (
              <View key={value} style={styles.valueChip}>
                <AppText preset="caption" style={styles.valueChipText}>
                  {value}
                </AppText>
                <Pressable
                  hitSlop={8}
                  onPress={() =>
                    onChangeValues(values.filter((item) => item !== value))
                  }
                >
                  <Ionicons
                    name="close"
                    size={14}
                    color={COLORS.semantic.textSecondary}
                  />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        <TextInput
          value={draft}
          onChangeText={handleChangeText}
          onBlur={commitDraft}
          onSubmitEditing={commitDraft}
          blurOnSubmit={false}
          placeholder={placeholder}
          placeholderTextColor={COLORS.semantic.textSecondary}
          style={styles.input}
          returnKeyType="done"
        />
      </View>
    </View>
  );
}

function UploadIconField({
  label,
  status,
  onPress,
}: {
  label: string;
  status: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.inputGroup}>
      <AppText preset="caption" style={styles.inputLabel}>
        {label}
      </AppText>

      <Pressable style={styles.iconUploadField} onPress={onPress}>
        <View style={styles.iconUploadTextWrap}>
          <AppText preset="body" style={styles.iconUploadTitle}>
            이미지 선택
          </AppText>
          <AppText preset="caption" style={styles.iconUploadHint}>
            {status}
          </AppText>
        </View>
        <Ionicons
          name="image-outline"
          size={18}
          color={COLORS.semantic.textSecondary}
        />
      </Pressable>
    </View>
  );
}

function resolveDrinkIconKey(key?: string): DrinkIconKey {
  return key && key in DRINK_ICONS ? (key as DrinkIconKey) : "ice_americano";
}

function resolveOptionalDrinkIconKey(key?: string): DrinkIconKey | null {
  return key && key in DRINK_ICONS ? (key as DrinkIconKey) : null;
}

function resolveIngredientIconKey(key?: string): IngredientIconKey {
  return key && key in INGREDIENT_ICONS
    ? (key as IngredientIconKey)
    : "default";
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 64,
    paddingBottom: 28,
    gap: 14,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  headerRow: {
    height: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.base.white,
    padding: 16,
  },
  brandHeader: {
    flexDirection: "row", alignItems: "center", gap: 8, minHeight: 46,
    borderTopWidth: 1, borderTopColor: COLORS.ui.border, marginTop: 10,
  },
  sizeActions: {
    flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 8,
  },
  variant: {
    borderTopWidth: 1,
    borderTopColor: COLORS.ui.border,
    marginTop: 8,
    paddingTop: 6,
  },
  sizeRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  sizeInput: { flex: 1, minWidth: 0 },
  addSize: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 4 },
  nutritionGrid: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 10,
  },
  nutritionCell: { flex: 1, minWidth: 0 },
  nutritionInput: { textAlign: "center", paddingHorizontal: 2, borderRadius: 10 },
  variantTitle: { flex: 1, marginRight: 12 },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  dialog: { flexGrow: 1, justifyContent: "center", padding: 24 },
  brandActions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 24, minHeight: 44 },
  removeText: { color: "#B24A4A" },
  addBrand: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    gap: 4,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  inputGroup: {
    marginBottom: 12,
  },
  inputLabel: {
    marginBottom: 6,
    color: COLORS.semantic.textSecondary,
  },
  input: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.semantic.surface,
    paddingHorizontal: 12,
    color: COLORS.semantic.textPrimary,
    fontFamily: "Iseoyun",
  },
  chipInputWrap: {
    gap: 8,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  valueChipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  valueChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.base.warmBeige,
    alignSelf: "flex-start",
  },
  valueChipText: {
    color: COLORS.semantic.textSecondary,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.base.warmBeige,
  },
  chipActive: {
    backgroundColor: COLORS.semantic.primary,
  },
  chipText: {
    color: COLORS.semantic.textSecondary,
  },
  chipTextActive: {
    color: COLORS.base.creamPaper,
  },
  iconUploadField: {
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.semantic.surface,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconUploadTextWrap: {
    flex: 1,
    gap: 2,
  },
  iconUploadTitle: {
    color: COLORS.semantic.textPrimary,
  },
  iconUploadHint: {
    color: COLORS.semantic.textSecondary,
  },
  saveButton: {
    height: 50,
    borderRadius: 16,
    backgroundColor: COLORS.base.warmBeige,
    alignItems: "center",
    justifyContent: "center",
  },
  saveButtonInactive: {
    opacity: 0.7,
  },
  saveButtonDisabled: {
    opacity: 0.45,
  },
  validationBoxError: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E7B6B6",
    backgroundColor: "#FFF4F4",
    padding: 12,
    gap: 4,
  },
  validationBoxWarning: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E6D4A8",
    backgroundColor: "#FFF9EC",
    padding: 12,
    gap: 4,
  },
  validationBoxTitleError: {
    color: "#B24A4A",
    marginBottom: 2,
  },
  validationBoxTitleWarning: {
    color: "#8A6A1F",
    marginBottom: 2,
  },
  validationBoxText: {
    color: COLORS.semantic.textSecondary,
  },
});
