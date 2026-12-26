import { useEffect, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { collection, onSnapshot } from "firebase/firestore";
import DrinkIcon from "@/src/components/common/DrinkIcon";
import type { DrinkIconKey } from "@/src/constants/icons";
import AppText from "@/src/components/ui/AppText";
import { COLORS } from "@/src/constants/colors";
import { adminBrand, groupSearchFieldSources, type SearchFields } from "@/src/features/admin/recipeVariants";
import { db } from "@/src/lib/firebase";
import { matchesDrink } from "@/src/lib/recipeBrand";

type Source = SearchFields & {
  drinkIconKey?: DrinkIconKey;
  iconUrl?: string | null;
  id: string;
  name: string;
  brand: string;
  sizeLabel?: string;
};

export default function SearchFieldPicker({ onSelect, onClose }: {
  onSelect: (source: SearchFields) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [sources, setSources] = useState<ReturnType<typeof groupSearchFieldSources<Source>> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => onSnapshot(collection(db, "recipes"), snapshot => {
    const rows: Source[] = [];
    for (const doc of snapshot.docs) {
      const data = doc.data();
      if (data.deletedAt || !data.name) continue;
      rows.push({
        id: doc.id, name: data.name, brand: adminBrand(data.brand),
        sizeLabel: data.sizeLabel || (data.mlPerServing ? data.mlPerServing + "mL" : ""),
        drinkIconKey: data.drinkIconKey, iconUrl: data.iconUrl,
        aliases: data.aliases, searchKeywords: data.searchKeywords, tags: data.tags,
      });
    }
    rows.sort((a, b) => a.name.localeCompare(b.name, "ko") || a.brand.localeCompare(b.brand, "ko"));
    setSources(groupSearchFieldSources(rows));
  }, () => setFailed(true)), []);

  const results = sources?.filter(group => group.choices.some(row => matchesDrink(row, query))) ?? [];
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View style={styles.card}>
          <View style={styles.header}>
            <AppText preset="h2">검색용 필드 복사</AppText>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={onClose}>
              <AppText preset="body">닫기</AppText>
            </Pressable>
          </View>
          <AppText preset="caption" color={COLORS.semantic.textSecondary}>
            음료를 선택하면 입력한 내용에 중복 없이 추가돼요.
          </AppText>
          <TextInput
            style={styles.input}
            accessibilityLabel="음료명 또는 브랜드 검색"
            placeholder="음료명 또는 브랜드 검색"
            placeholderTextColor={COLORS.semantic.textMuted}
            value={query}
            onChangeText={setQuery}
            clearButtonMode="while-editing"
          />
          <FlatList
            data={results}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={<AppText preset="body">
              {failed ? "음료를 불러오지 못했어요. 닫고 다시 시도해 주세요."
                : !sources ? "불러오는 중…" : !sources.length ? "검색용 필드가 등록된 음료가 없어요." : "검색 결과가 없어요."}
            </AppText>}
            renderItem={({ item }) => (
              <Pressable style={styles.row} accessibilityRole="button" onPress={() => onSelect(item.fields)}>
                <DrinkIcon iconKey={item.icon.drinkIconKey} iconUrl={item.icon.iconUrl} size={28} />
                <AppText preset="body" style={styles.name}>{item.name}</AppText>
              </Pressable>
            )}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "center", padding: 16, backgroundColor: "rgba(0,0,0,0.35)" },
  card: { height: "85%", borderRadius: 22, padding: 16, gap: 12, backgroundColor: COLORS.semantic.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  input: { minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: COLORS.ui.border,
    paddingHorizontal: 12, fontFamily: "Iseoyun", color: COLORS.semantic.textPrimary },
  name: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 14, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.ui.border },
});
