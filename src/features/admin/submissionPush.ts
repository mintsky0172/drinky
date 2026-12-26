import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import type { NotificationResponse } from "expo-notifications";
import { usePathname, useRouter } from "expo-router";
import { getFunctions, httpsCallable } from "firebase/functions";
import { useEffect } from "react";
import { Platform } from "react-native";
import { getUserRole } from "@/src/lib/admin/adminApi";
import { auth } from "@/src/lib/firebase";
import { useAuth } from "@/src/providers/AuthProvider";

// Older development builds can still open the rest of the app without this native module.
export const notifications: typeof import("expo-notifications") | null =
  Platform.OS === "ios" && requireOptionalNativeModule("ExpoNotificationsEmitter")
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ? require("expo-notifications") : null;

notifications?.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

const storageKey = (uid: string) => "adminSubmissionPush:" + uid;
export const savedPushToken = (uid: string) => AsyncStorage.getItem(storageKey(uid));

export class PushSetupError extends Error {}

async function pushStep<T>(label: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "functions/permission-denied") throw new PushSetupError("관리자 계정에서만 알림을 켤 수 있어요.");
    if (code === "functions/unauthenticated") throw new PushSetupError("다시 로그인한 뒤 알림을 켜 주세요.");
    if (code === "functions/invalid-argument") throw new PushSetupError("기기 등록 정보를 확인할 수 없어요.");
    // Token requests and device registration are safe to repeat once.
    await new Promise(resolve => setTimeout(resolve, 1200));
    try {
      return await run();
    } catch {
      throw new PushSetupError(label + " 단계에서 실패했어요. 잠시 후 다시 시도해 주세요.");
    }
  }
}

async function register(uid: string, token: string, enabled: boolean) {
  await pushStep(enabled ? "서버에 기기 등록" : "서버에서 기기 해제", async () => {
    if (auth.currentUser?.uid !== uid) throw new Error("Account changed");
    const update = httpsCallable(getFunctions(auth.app, "asia-northeast3"), "setAdminSubmissionPush", { timeout: 15000 });
    await update({ token, enabled });
  });
}

// Keep startup refresh, manual changes and logout in order on this installation.
let pending = Promise.resolve();
function queueChange(change: () => Promise<void>) {
  const result = pending.then(change);
  pending = result.catch(() => {});
  return result;
}

export function enableSubmissionPush(uid: string, refresh = false) {
  return queueChange(async () => {
    if (!notifications) throw new PushSetupError("알림을 지원하는 최신 빌드가 필요해요.");
    const previous = await savedPushToken(uid);
    if (refresh && (!previous || !(await notifications.getPermissionsAsync()).granted)) return;
    const devicePushToken = await pushStep("Apple 푸시 연결", () => notifications.getDevicePushTokenAsync());
    const { data: token } = await pushStep("Expo 알림 등록", () =>
      notifications.getExpoPushTokenAsync({ devicePushToken }));
    if (previous && previous !== token) await register(uid, previous, false);
    await register(uid, token, true);
    await AsyncStorage.setItem(storageKey(uid), token);
  });
}

export function disableSubmissionPush(uid: string) {
  return queueChange(async () => {
    const token = await savedPushToken(uid);
    if (!token) return;
    await register(uid, token, false);
    await AsyncStorage.removeItem(storageKey(uid));
    await notifications?.dismissAllNotificationsAsync().catch(() => {});
  });
}

export function useSubmissionPush() {
  const { user, initializing } = useAuth();
  const router = useRouter();
  const atSplash = usePathname() === "/";

  useEffect(() => {
    if (!notifications || !user) return;
    // Only refresh previously opted-in installations. Never prompt on launch.
    void enableSubmissionPush(user.uid, true).catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!notifications || initializing || atSplash) return;
    const open = (response: NotificationResponse) => {
      const { kind, id } = response.notification.request.content.data;
      if (kind !== "report" && kind !== "inquiry") return;
      notifications.clearLastNotificationResponse();
      if (!user || typeof id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(id)) return;
      void getUserRole(user.uid).then(role => {
        if (role !== "admin" || auth.currentUser?.uid !== user.uid) return;
        router.push(kind === "report" ? `/admin/report/${id}` : `/admin/inquiry/${id}`);
      }).catch(() => {});
    };
    const listener = notifications.addNotificationResponseReceivedListener(open);
    const last = notifications.getLastNotificationResponse();
    if (last) open(last);
    return () => listener.remove();
  }, [user, initializing, atSplash, router]);
}
