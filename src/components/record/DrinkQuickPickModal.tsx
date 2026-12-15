import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { drinkLabel } from "@/src/lib/recipeBrand";
import { COLORS } from "@/src/constants/colors";
import { TYPOGRAPHY } from "@/src/constants/typography";
import { DrinkIconKey, IngredientIconKey } from "@/src/constants/icons";
import { QuickDrink, quickDetails } from "@/src/features/entries/quickDrinks";
import { useQuickDrinks } from "@/src/features/entries/useQuickDrinks";
import DrinkIcon from "../common/DrinkIcon";
import IngredientIcon from "../common/IngredientIcon";

type Item = {
  id: string;
  name: string;
  brand?: string | null;
  sizeLabel?: string | null;
  drinkIconKey?: string;
  iconUrl?: string | null;
  iconKey?: string;
  calendarIconUrl?: string | null;
};

type Props<T extends Item> = {
  visible: boolean;
  onClose: () => void;
  frequent: T[];
  recent: T[];
  onPick: (item: T) => void;
  favorites?: T[];
  toggleFavorite?: (item: T) => void;
  details?: (item: T) => string;
  title?: string;
  loading?: boolean;
  failed?: boolean;
};

type PickerProps = Pick<Props<QuickDrink>, "onClose" | "onPick" | "title">;

// Mount only while open so ordinary home visits don't fetch the user's history.
export function QuickDrinkPicker(props: PickerProps) {
  const drinks = useQuickDrinks();
  return <DrinkQuickPickModal visible {...props} {...drinks} details={quickDetails} />;
}

export default function DrinkQuickPickModal<T extends Item>({
  visible, onClose, frequent, recent, onPick, favorites = [], toggleFavorite,
  details, title = "빠르게 불러오기", loading, failed,
}: Props<T>) {
  const saved = new Set(favorites.map(item => item.id));
  const renderDrink = (item: T, compact: boolean) => {
    const selected = saved.has(item.id);
    const label = drinkLabel(item.name, item.brand, item.sizeLabel);
    const detail = details?.(item);
    return (
      <View key={item.id} style={compact ? styles.chip : styles.row}>
        <Pressable accessibilityRole="button" style={styles.pick} onPress={() => onPick(item)}>
          {!compact && (item.iconKey ? (
            <IngredientIcon iconKey={item.iconKey as IngredientIconKey} iconUrl={item.calendarIconUrl} />
          ) : (
            <DrinkIcon iconKey={item.drinkIconKey as DrinkIconKey} iconUrl={item.iconUrl} />
          ))}
          <View style={styles.description}>
            <Text style={styles.name} numberOfLines={2}>{label}</Text>
            {!!detail && <Text style={styles.detail} numberOfLines={compact ? 1 : 2}>{detail}</Text>}
          </View>
        </Pressable>
        {toggleFavorite && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label} ${detail ?? ""} 즐겨찾기 ${selected ? "해제" : "추가"}`}
            accessibilityState={{ selected }}
            style={styles.action}
            onPress={() => toggleFavorite(item)}
          >
            <Ionicons name={selected ? "star" : "star-outline"} size={21}
              color={selected ? COLORS.primary.caramel : COLORS.semantic.textMuted} />
          </Pressable>
        )}
      </View>
    );
  };
  const strip = (heading: string, items: T[]) => items.length > 0 && (
    <View style={styles.section}>
      <Text style={styles.heading}>{heading}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {items.map(item => renderDrink(item, true))}
      </ScrollView>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} />
      <View style={styles.panel}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={onClose} style={styles.action}>
            <Ionicons name="close" size={22} color={COLORS.semantic.textPrimary} />
          </Pressable>
        </View>
        {failed || loading ? (
          <Text style={styles.detail}>{failed ? "목록을 불러오지 못했어요. 다시 열어 주세요." : "음료를 불러오는 중이에요."}</Text>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false}>
            {strip("즐겨찾기", favorites)}
            {!favorites.length && !!recent.length && toggleFavorite && (
              <Text style={styles.hint}>별을 눌러 자주 마시는 조합을 즐겨찾기에 추가해 보세요.</Text>
            )}
            {strip("자주 마신 음료", frequent)}
            <Text style={styles.heading}>최근 마신 음료</Text>
            {recent.map(item => renderDrink(item, false))}
            {!recent.length && <Text style={styles.detail}>음료를 기록하면 여기에 표시돼요.</Text>}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.ui.overlayBrown40 },
  panel: {
    position: "absolute", left: 16, right: 16, top: "13%", bottom: "8%",
    borderRadius: 18, padding: 16, backgroundColor: COLORS.base.creamPaper,
    borderWidth: 1, borderColor: COLORS.ui.border,
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  title: { ...TYPOGRAPHY.preset.h2, color: COLORS.semantic.textPrimary, flexShrink: 1 },
  heading: { ...TYPOGRAPHY.preset.h3, color: COLORS.semantic.textPrimary, marginBottom: 8 },
  section: { marginBottom: 18 },
  strip: { gap: 8 },
  chip: {
    flexDirection: "row", alignItems: "center", width: 218, paddingLeft: 12,
    borderRadius: 14, backgroundColor: COLORS.semantic.surface, borderWidth: 1, borderColor: COLORS.ui.border,
  },
  row: {
    flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: COLORS.ui.divider,
  },
  pick: { flex: 1, flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 11, minHeight: 44 },
  description: { flex: 1, gap: 3 },
  name: { ...TYPOGRAPHY.preset.body, color: COLORS.semantic.textPrimary },
  detail: { ...TYPOGRAPHY.preset.caption, color: COLORS.semantic.textSecondary },
  hint: { ...TYPOGRAPHY.preset.caption, color: COLORS.semantic.textSecondary, marginBottom: 14 },
  action: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
