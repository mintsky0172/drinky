import { drinkLabel } from "@/src/lib/recipeBrand";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import React from "react";
import { COLORS } from "@/src/constants/colors";
import { TYPOGRAPHY } from "@/src/constants/typography";
import { DRINK_ICONS, DrinkIconKey } from "@/src/constants/icons";
import DrinkIcon from "../common/DrinkIcon";

type Item = {
  id: string;
  name: string;
  brand?: string | null;
  sizeLabel?: string | null;
  drinkIconKey?: string;
  iconUrl?: string | null;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  frequent: Item[];
  recent: Item[];
  onPick: (item: Item) => void;
};

const DrinkQuickPickModal = ({
  visible,
  onClose,
  frequent,
  recent,
  onPick,
}: Props) => {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} />

      <View style={styles.panel}>
        <FlatList
          data={recent}
          keyExtractor={(i) => JSON.stringify([i.id, i.brand, i.sizeLabel])}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View>
              <Text style={styles.sectionTitle}>자주 마신 음료</Text>
              <FlatList
                data={frequent}
                keyExtractor={(i) => JSON.stringify([i.id, i.brand, i.sizeLabel])}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipListContent}
                renderItem={({ item }) => (
                  <Pressable style={styles.chip} onPress={() => onPick(item)}>
                    <Text style={styles.chipText}>{drinkLabel(item.name, item.brand, item.sizeLabel)}</Text>
                  </Pressable>
                )}
              />

              <View style={styles.sectionGap} />

              <Text style={styles.sectionTitle}>최근 검색</Text>
            </View>
          }
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>아직 불러올 음료가 없어요.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => onPick(item)}>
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
                numberOfLines={2}
                ellipsizeMode="tail"
                lineBreakStrategyIOS="hangul-word"
              >
                {drinkLabel(item.name, item.brand, item.sizeLabel)}
              </Text>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
};

export default DrinkQuickPickModal;

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.ui.overlayBrown40,
  },
  panel: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 130,
    bottom: 40,
    borderRadius: 18,
    padding: 15,
    backgroundColor: COLORS.base.creamPaper,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
  },
  list: {
    flex: 1,
    minHeight: 0,
  },
  listContent: {
    paddingBottom: 12,
  },
  sectionTitle: {
    ...TYPOGRAPHY.preset.h3,
    color: COLORS.semantic.textPrimary,
    marginBottom: 10,
  },
  sectionGap: {
    height: 16,
  },
  chipListContent: {
    gap: 10,
    paddingRight: 8,
  },
  chip: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 999,
    backgroundColor: COLORS.base.warmBeige,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    alignItems: "center",
    justifyContent: "center",
  },
  chipText: { ...TYPOGRAPHY.preset.body, color: COLORS.semantic.textPrimary },
  row: {
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: "center",
    gap: 10,
  },
  rowText: {
    ...TYPOGRAPHY.preset.body,
    color: COLORS.semantic.textPrimary,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  sep: { height: 1, backgroundColor: COLORS.ui.border },
  emptyWrap: {
    paddingVertical: 16,
  },
  emptyText: {
    ...TYPOGRAPHY.preset.body,
    color: COLORS.semantic.textSecondary,
  },
});
