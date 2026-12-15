import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import React from "react";
import TextField from "../ui/TextField";
import { COLORS } from "@/src/constants/colors";
import { TYPOGRAPHY } from "@/src/constants/typography";

type Props = {
  icon: React.ReactNode;
  oneLine: string;
  saveStatus: "idle" | "saving" | "saved" | "failed";
  onPressIcon: () => void;
  onChangeOneLine: (text: string) => void;
  onSubmitOneLine?: () => void;
};

const TodayMemoCard = ({
  icon,
  oneLine,
  saveStatus,
  onPressIcon,
  onChangeOneLine,
  onSubmitOneLine,
}: Props) => {
  return (
    <>
      <View style={styles.heading}>
        <Text style={styles.label}>오늘의 한 줄</Text>
        {saveStatus === "failed" ? (
          <Pressable accessibilityRole="button" hitSlop={10} onPress={onSubmitOneLine}>
            <Text style={styles.saveStatus}>저장 실패 · 다시 시도</Text>
          </Pressable>
        ) : saveStatus !== "idle" && (
          <Text accessibilityLiveRegion="polite" style={styles.saveStatus}>
            {saveStatus === "saving" ? "저장 중…" : "저장됨 ✓"}
          </Text>
        )}
      </View>
      <View style={styles.card}>
        <View style={styles.container}>
          <Pressable onPress={onPressIcon} style={styles.iconWrap} hitSlop={10}>
            <View style={styles.iconCircle}>{icon}</View>
            <Text style={styles.iconHint}>대표</Text>
          </Pressable>

          <View style={styles.right}>
            <View style={styles.inputWrap}>
              {!oneLine ? (
                <Text pointerEvents="none" style={styles.placeholder}>
                  어떤 하루였나요?
                </Text>
              ) : null}
              <TextField
                value={oneLine}
                onChangeText={onChangeOneLine}
                placeholder=""
                style={styles.input}
                multiline
                maxLength={100}
                returnKeyType="done"
                onSubmitEditing={onSubmitOneLine}
                onBlur={onSubmitOneLine}
              />
            </View>
          </View>
        </View>
      </View>
    </>
  );
};

export default TodayMemoCard;

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10
  },
  iconWrap: { alignItems: "center", width: 72 },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.semantic.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    alignItems: "center",
    justifyContent: "center",
  },
  iconHint: {
    marginTop: 6,
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textMuted,
  },
  right: { flex: 1 },
  inputWrap: {
    position: "relative",
  },
  label: {
    ...TYPOGRAPHY.preset.h3,
    color: COLORS.semantic.textPrimary,
  },
  saveStatus: { ...TYPOGRAPHY.preset.caption, color: COLORS.semantic.textSecondary },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginTop: 18,
    marginBottom: 10,
  },
  input: {
    ...TYPOGRAPHY.preset.body,
    color: COLORS.semantic.textPrimary,
    paddingTop: Platform.OS === "android" ? 10 : 4,
    paddingBottom: 12,
    minHeight: 80,
  },
  placeholder: {
    position: "absolute",
    top: Platform.OS === "android" ? 10 : 4,
    left: 22,
    right: 22,
    zIndex: 1,
    ...TYPOGRAPHY.preset.body,
    color: COLORS.semantic.textMuted,
  },
});
