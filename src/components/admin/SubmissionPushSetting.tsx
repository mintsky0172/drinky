import { useEffect, useState } from "react";
import { Alert, AppState, Linking, StyleSheet, Switch, View } from "react-native";
import AppText from "@/src/components/ui/AppText";
import { COLORS } from "@/src/constants/colors";
import {
  disableSubmissionPush, enableSubmissionPush, notifications, PushSetupError, savedPushToken,
} from "@/src/features/admin/submissionPush";

export default function SubmissionPushSetting({ uid }: { uid: string }) {
  const [busy, setBusy] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const read = async () => {
      setEnabled(Boolean(await savedPushToken(uid)));
      const permission = await notifications?.getPermissionsAsync();
      setBlocked(permission?.status === "denied");
    };
    void read().catch(() => {}).finally(() => setBusy(false));
    const listener = AppState.addEventListener("change", state => {
      if (state === "active" && notifications) {
        void notifications.getPermissionsAsync()
          .then(permission => setBlocked(permission.status === "denied"))
          .catch(() => {});
      }
    });
    return () => listener.remove();
  }, [uid]);

  const toggle = async (next: boolean) => {
    if (!notifications || busy) return;
    setBusy(true);
    try {
      if (next) {
        const permission = await notifications.requestPermissionsAsync({
          ios: { allowAlert: true, allowSound: true, allowBadge: false },
        });
        if (!permission.granted) {
          setBlocked(true);
          Alert.alert("알림 권한이 필요해요", "설정에서 drinky 알림을 허용해 주세요.", [
            { text: "취소", style: "cancel" },
            { text: "설정 열기", onPress: () => void Linking.openSettings() },
          ]);
          return;
        }
        setBlocked(false);
        await enableSubmissionPush(uid);
      } else {
        await disableSubmissionPush(uid);
      }
      setEnabled(next);
    } catch (error) {
      Alert.alert("알림 설정을 저장하지 못했어요", error instanceof PushSetupError
        ? error.message : "기기의 알림 권한과 저장 공간을 확인해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.row}>
      <View style={styles.label}>
        <AppText preset="h3">제보·문의 알림</AppText>
        <AppText preset="caption" color={COLORS.semantic.textSecondary}>
          {blocked ? "기기 설정에서 알림이 꺼져 있어요." : "새 제보나 문의가 오면 이 기기로 알려드려요."}
        </AppText>
      </View>
      <Switch accessibilityLabel="제보·문의 알림" value={enabled && !blocked}
        disabled={busy} onValueChange={toggle} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
  label: { flex: 1, gap: 4 },
});
