import { Ionicons } from "@expo/vector-icons";
import { useRef, type RefObject } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Swipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { COLORS } from "../../constants/colors";
import type { DrinkIconKey } from "../../constants/icons";
import DrinkIcon from "../common/DrinkIcon";
import AppText from "../ui/AppText";

type Props = {
  name: string;
  details: string;
  amount: string;
  toppings: string;
  iconKey: DrinkIconKey;
  iconUrl?: string | null;
  disabled: boolean;
  openRow: RefObject<SwipeableMethods | null>;
  onEdit: () => void;
  onDelete: () => void;
};

export default function CalendarDrinkRow({
  name,
  details,
  amount,
  toppings,
  iconKey,
  iconUrl,
  disabled,
  openRow,
  onEdit,
  onDelete,
}: Props) {
  const row = useRef<SwipeableMethods>(null);
  const confirmDelete = () => {
    row.current?.close();
    onDelete();
  };

  return (
    <Swipeable
      ref={row}
      containerStyle={styles.swipeContainer}
      enabled={!disabled}
      rightThreshold={36}
      overshootRight={false}
      onSwipeableWillOpen={() => {
        if (openRow.current !== row.current) openRow.current?.close();
        openRow.current = row.current;
      }}
      onSwipeableWillClose={() => {
        if (openRow.current === row.current) openRow.current = null;
      }}
      renderRightActions={() => (
        <Pressable
          style={styles.remove}
          accessibilityRole="button"
          accessibilityLabel={name + " 기록 삭제"}
          disabled={disabled}
          onPress={confirmDelete}
        >
          <Ionicons name="trash-outline" size={18} color={COLORS.base.white} />
          <AppText preset="caption" color={COLORS.base.white}>
            삭제
          </AppText>
        </Pressable>
      )}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityHint="기록 수정 화면을 열어요."
        accessibilityActions={[{ name: "delete", label: "기록 삭제" }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (!disabled && nativeEvent.actionName === "delete") confirmDelete();
        }}
        disabled={disabled}
        onPress={() => {
          openRow.current?.close();
          onEdit();
        }}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <DrinkIcon iconKey={iconKey} iconUrl={iconUrl} size={32} />
        <View style={styles.info}>
          <AppText>{name}</AppText>
          {!!details && (
            <AppText preset="caption" color={COLORS.semantic.textSecondary}>
              {details}
            </AppText>
          )}
          {!!toppings && (
            <AppText preset="caption" color={COLORS.semantic.textSecondary}>
              토핑 · {toppings}
            </AppText>
          )}
        </View>
        <AppText preset="body" style={styles.amount}>
          {amount}
        </AppText>
        <Ionicons
          name="chevron-forward"
          size={14}
          color={COLORS.semantic.textSecondary}
        />
      </Pressable>
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  swipeContainer: { backgroundColor: COLORS.base.creamPaper },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    minHeight: 64,
    backgroundColor: COLORS.base.creamPaper,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  pressed: { backgroundColor: COLORS.semantic.background },
  info: { flex: 1, gap: 3 },
  amount: { fontSize: 14, lineHeight: 20 },
  remove: {
    width: 72,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: "#AD493B",
    borderRadius: 12,
  },
});
