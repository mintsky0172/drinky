import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/colors";
import { TYPOGRAPHY } from "../../constants/typography";
import type { groupDayDrinks } from "../../features/entries/homeOverview";

type Props = {
  drinks: ReturnType<typeof groupDayDrinks>;
  onCreate: () => void;
  today: boolean;
};

export default function DayDrinkList({ drinks, onCreate, today }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const router = useRouter();
  const edit = (entryId: string) => router.push({ pathname: "/record/edit", params: { entryId } });
  return (
    <View style={styles.card}>
      {!drinks.length && (
        <Pressable accessibilityRole="button" onPress={onCreate} style={styles.empty}>
          <Text style={styles.name}>{today ? "오늘은 어떤 음료를 마셨나요?" : "이날은 아직 기록이 없어요."}</Text>
          <View style={styles.create}>
            <Ionicons name="add-circle-outline" size={18} color={COLORS.semantic.textSecondary} />
            <Text style={styles.createLabel}>{today ? "첫 음료 기록하기" : "이날의 음료 기록하기"}</Text>
          </View>
        </Pressable>
      )}
      {drinks.map(({ key, name, records, servingsText }, index) => {
        const multiple = records.length > 1;
        const open = multiple && expanded === key;
        return (
          <View key={key} style={index > 0 && styles.separator}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={multiple ? { expanded: open } : undefined}
              accessibilityHint={multiple ? "수정할 기록을 선택할 수 있어요." : "기록 수정 화면을 열어요."}
              style={styles.row}
              onPress={() => multiple ? setExpanded(open ? null : key) : edit(records[0].id)}
            >
              <Text style={[styles.name, styles.grow]}>{name}</Text>
              <Text style={styles.meta}>{multiple ? `${records.length}회 · ` : ""}{servingsText}</Text>
              <Ionicons name={multiple ? open ? "chevron-up" : "chevron-down" : "chevron-forward"}
                size={15} color={COLORS.semantic.textSecondary} />
            </Pressable>
            {open && records.map(record => (
              <Pressable key={record.id} accessibilityRole="button" accessibilityHint="기록을 수정해요."
                style={[styles.row, styles.child]} onPress={() => edit(record.id)}>
                <Text style={styles.createLabel}>{record.time}</Text>
                <Text style={[styles.meta, styles.grow]}>{record.detail}</Text>
                <Ionicons name="create-outline" size={16} color={COLORS.semantic.textSecondary} />
              </Pressable>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 20, paddingHorizontal: 14, paddingVertical: 4, borderRadius: 14,
    borderWidth: 1, borderColor: COLORS.ui.border, backgroundColor: COLORS.semantic.surface,
  },
  empty: { alignItems: "center", gap: 8, paddingVertical: 12 },
  create: { flexDirection: "row", gap: 5, alignItems: "center" },
  createLabel: { ...TYPOGRAPHY.preset.bodySmall, color: COLORS.semantic.textSecondary },
  name: { ...TYPOGRAPHY.preset.body, color: COLORS.semantic.textPrimary },
  grow: { flex: 1 },
  meta: { ...TYPOGRAPHY.preset.caption, color: COLORS.semantic.textSecondary },
  row: { flexDirection: "row", alignItems: "center", minHeight: 44, paddingVertical: 7, gap: 8 },
  separator: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.ui.divider },
  child: { backgroundColor: COLORS.base.creamPaper, paddingHorizontal: 8, borderRadius: 10 },
});
