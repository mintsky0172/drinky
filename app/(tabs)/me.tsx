import { disableSubmissionPush } from "@/src/features/admin/submissionPush";
import { openLegalDocument } from "@/src/lib/legal";
import AppText from "@/src/components/ui/AppText";
import { COLORS } from "@/src/constants/colors";
import { setGuestMode } from "@/src/features/auth/session";
import { listEntries } from "@/src/features/entries/entriesApi";
import { getGuestGoals } from "@/src/features/entries/repositories/guestGoalsRepository";
import { getUserRole } from "@/src/lib/admin/adminApi";
import { auth, db } from "@/src/lib/firebase";
import { DEFAULT_GOALS, type UserGoals } from "@/src/lib/user";
import { useAuth } from "@/src/providers/AuthProvider";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { deleteAccount } from "@/src/features/auth/deleteAccount";
import { signOut } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  query,
} from "firebase/firestore";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Alert,
  Pressable,
  StyleSheet,
  Image,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

function Me() {
  const { user, initializing } = useAuth();

  const [deleting, setDeleting] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [nickname, setNickname] = useState("닉네임");
  const [email, setEmail] = useState("");
  const [goals, setGoals] = useState<UserGoals>(DEFAULT_GOALS);
  const [streakDays, setStreakDays] = useState(0);

  useEffect(() => {
    if (initializing) return;
    if (!user) {
      setIsAdmin(false);
      return;
    }

    const run = async () => {
      const role = await getUserRole(user.uid);
      setIsAdmin(role === "admin");
    };

    run();
  }, [user, initializing]);

  useFocusEffect(
    useCallback(() => {
      if (initializing || user) return;

      let cancelled = false;

      const run = async () => {
        const [entries, guestGoals] = await Promise.all([
          listEntries(),
          getGuestGoals(),
        ]);
        if (cancelled) return;

        const dateKeys = Array.from(
          new Set(
            entries
              .map((entry: any) => entry?.dateKey as string | undefined)
              .filter((dateKey): dateKey is string => Boolean(dateKey)),
          ),
        ).sort();

        setNickname("게스트");
        setEmail("");
        setGoals(guestGoals);
        setStreakDays(calculateCurrentStreak(dateKeys));
      };

      void run();

      return () => {
        cancelled = true;
      };
    }, [initializing, user]),
  );

  useEffect(() => {
    if (initializing || !user) return;

    const userRef = doc(db, "users", user.uid);
    const unsubscribeUser = onSnapshot(userRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();

        setNickname(data.nickname ?? "닉네임");
        setEmail(user.email ?? "");

        const nextGoals: UserGoals = {
          waterMl: data.goals?.waterMl ?? DEFAULT_GOALS.waterMl,
          caffeineMg: data.goals?.caffeineMg ?? DEFAULT_GOALS.caffeineMg,
          sugarG: data.goals?.sugarG ?? DEFAULT_GOALS.sugarG,
          calorieKcal: data.goals?.calorieKcal ?? DEFAULT_GOALS.calorieKcal,
        };
        setGoals(nextGoals);
      } else {
        setNickname("닉네임");
        setEmail(user.email ?? "");
        setGoals(DEFAULT_GOALS);
      }
    });

    const entriesRef = collection(db, "users", user.uid, "entries");
    const unsubscribeEntries = onSnapshot(query(entriesRef), (snap) => {
      const dateKeys = Array.from(
        new Set(
          snap.docs
            .map((d) => (d.data() as any).dateKey as string | undefined)
            .filter((dateKey): dateKey is string => Boolean(dateKey)),
        ),
      ).sort();

      setStreakDays(calculateCurrentStreak(dateKeys));
    });

    return () => {
      unsubscribeUser();
      unsubscribeEntries();
    };
  }, [user, initializing]);

  const profileHint = useMemo(() => {
    if (streakDays >= 30) return "대단해요! 기록이 습관이 된 단계에요.";
    if (streakDays >= 7) return "멋져요! 기록 루틴이 잘 이어지고 있어요.";
    if (streakDays >= 1) return "차근차근 기록을 쌓는 중이에요.";
    return "오늘도 Drinky와 함께 음료 기록을 시작해 볼까요?";
  }, [streakDays]);

  const router = useRouter();

  const signOutWithPush = async () => {
    try {
      if (user) await disableSubmissionPush(user.uid);
    } catch {
      Alert.alert("알림을 해제하지 못했어요", "로그아웃 후에도 이 기기로 제보·문의 알림이 올 수 있어요.", [
        { text: "취소", style: "cancel" },
        { text: "로그아웃", onPress: async () => {
          await signOut(auth);
          await setGuestMode();
          router.replace("/");
        } },
      ]);
      return false;
    }
    await signOut(auth);
    return true;
  };

  const onLogout = async () => {
    if (!await signOutWithPush()) return;
    await setGuestMode();
    router.replace("/");
  };

  const onDeleteAccount = async () => {
    const user = auth.currentUser;
    if (!user) return;

    Alert.alert(
      "계정 탈퇴",
      "프로필과 음료 기록, 오늘의 한 줄, 계정으로 작성한 제보와 문의가 모두 삭제돼요. 탈퇴 후에는 복구할 수 없어요.",
      [
        { text: "취소", style: "cancel" },
        {
          text: "탈퇴",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteAccount(user);
              await setGuestMode().catch(() => {});
              router.replace("/login");
              Alert.alert("탈퇴 완료", "계정이 삭제됐어요. 서버에 남은 기록은 순차적으로 삭제돼요.");
            } catch (error) {
              const code = (error as { code?: string }).code;
              if (code === "ERR_REQUEST_CANCELED") return;
              if (code === "auth/requires-recent-login") {
                Alert.alert("본인 확인이 필요해요", "기록은 그대로 유지돼요. 같은 계정으로 다시 로그인한 뒤 탈퇴해 주세요.", [
                  { text: "취소", style: "cancel" },
                  { text: "다시 로그인", onPress: async () => {
                    if (!await signOutWithPush()) return;
                    router.replace("/login");
                  } },
                ]);
              } else {
                Alert.alert("탈퇴를 완료하지 못했어요", code === "auth/user-mismatch"
                  ? "현재 로그인한 계정과 같은 Apple 계정을 선택해 주세요."
                  : "네트워크 연결과 로그인 상태를 확인하고 다시 시도해 주세요.");
              }
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <AppText preset="h1">마이페이지</AppText>

          {isAdmin ? (
            <Pressable
              style={styles.admin}
              onPress={() => router.push("/admin")}
            >
              <Image
                source={require("@/assets/icons/etc/tool.png")}
                style={styles.adminIcon}
              />
              <AppText preset="body">관리자 페이지</AppText>
            </Pressable>
          ) : null}
        </View>

        {/* 프로필 카드 */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <AppText preset="h2">프로필</AppText>
            <View style={styles.streakBadge}>
              <AppText preset="caption" style={styles.streakBadgeText}>
                연속 기록 {streakDays}일
              </AppText>
            </View>
          </View>

          <View style={styles.profileRow}>
            <View style={styles.profileImageWrap}>
              <Ionicons
                name="person"
                size={48}
                color={COLORS.semantic.textSecondary}
              />
            </View>

            <View style={styles.profileInfo}>
              <AppText preset="h3">{nickname}</AppText>
              <AppText preset="body">{email || "이메일 없음"}</AppText>

              <AppText preset="caption" style={styles.profileHint}>
                {profileHint}
              </AppText>
            </View>
          </View>
        </View>

        {!user ? (
          <View style={styles.guestNoticeCard}>
            <AppText preset="caption" style={styles.guestNoticeEyebrow}>
              GUEST MODE
            </AppText>
            <AppText preset="body" style={styles.guestNoticeText}>
              비회원 기록은 이 기기에만 저장돼요. 앱을 삭제하거나 기기를
              바꾸면 기록, 목표, 오늘의 한 줄이 사라질 수 있어요.
            </AppText>
            <Pressable
              style={styles.guestNoticeButton}
              onPress={() => router.push("/login")}
            >
              <AppText preset="caption" style={styles.guestNoticeButtonText}>
                로그인하고 안전하게 저장하기
              </AppText>
            </Pressable>
          </View>
        ) : null}

        {/* 하루 목표 설정 */}
        <View style={styles.sectionCard}>
          <View style={styles.editButtonRow}>
            <View style={styles.sectionHeaderTitleWrap}>
              <AppText preset="h2">목표 설정</AppText>
            </View>

            <Pressable
              style={styles.editButton}
              onPress={() => router.push("/me/goals")}
            >
              <Ionicons
                name="create-outline"
                size={14}
                color={COLORS.semantic.textSecondary}
              />
              <AppText preset="caption" style={styles.editButtonText}>
                수정
              </AppText>
            </Pressable>
          </View>

          <View style={styles.goalRow}>
            <View style={[styles.goalCard, styles.goalCardBlue]}>
              <AppText preset="h3">수분</AppText>
              <GoalValue value={goals.waterMl} unit="mL" />
            </View>

            <View style={[styles.goalCard, styles.goalCardWarm]}>
              <AppText preset="h3">카페인</AppText>
              <GoalValue value={goals.caffeineMg} unit="mg" />
            </View>
          </View>

          <View style={styles.goalRow}>
            <View style={[styles.goalCard, styles.goalCardPink]}>
              <AppText preset="h3">당류</AppText>
              <GoalValue value={goals.sugarG} unit="g" />
            </View>
            <View style={[styles.goalCard, styles.goalCardPeach]}>
              <AppText preset="h3">열량</AppText>
              <GoalValue value={goals.calorieKcal} unit="kcal" />
            </View>
          </View>
        </View>

        {/* 데이터 & 기능 */}
        <View style={styles.sectionCard}>
          <AppText preset="h2" style={styles.sectionTitle}>
            데이터 / 기능
          </AppText>

          <Pressable style={styles.menuRow}>
            <View style={styles.menuLeft}>
              <Image
                source={require("@/assets/icons/etc/idea.png")}
                style={styles.menuIcon}
              />
              <AppText
                preset="h3"
                style={styles.menuText}
                onPress={() => router.push("/report/new")}
              >
                새로운 음료 / 단종 음료 제보하기
              </AppText>
            </View>
          </Pressable>

          <View style={styles.menuDivider} />

          <Pressable style={styles.menuRow}>
            <View style={styles.menuLeft}>
              <Image
                source={require("@/assets/icons/etc/question.png")}
                style={styles.menuIcon}
              />
              <AppText
                preset="h3"
                style={styles.menuText}
                onPress={() => router.push("/inquiry/new")}
              >
                문의하기
              </AppText>
            </View>
          </Pressable>

          <View style={styles.menuDivider} />

          <Pressable
            style={styles.menuRow}
            accessibilityRole="button"
            onPress={() => router.push("/me/submissions")}
          >
            <View style={styles.menuLeft}>
              <Image source={require("@/assets/icons/etc/mail.png")} style={styles.menuIcon} />
              <AppText preset="h3" style={styles.menuText}>내 제보·문의 내역</AppText>
            </View>
          </Pressable>
        </View>

        <View style={styles.sectionCard}>
          <AppText preset="h2" style={styles.sectionTitle}>약관 및 정책</AppText>
          {(["개인정보처리방침", "이용약관"] as const).map((title, index) => (
            <React.Fragment key={title}>
              {index > 0 && <View style={styles.menuDivider} />}
              <Pressable
                style={styles.menuRow}
                accessibilityRole="link"
                onPress={() => openLegalDocument(title)}
              >
                <AppText preset="h3" style={styles.menuText}>{title}</AppText>
                <Ionicons name="open-outline" size={18} color={COLORS.semantic.textPrimary} />
              </Pressable>
            </React.Fragment>
          ))}
        </View>

        {/* 계정 */}
        <View style={styles.sectionCard}>
          <AppText preset="h2" style={styles.sectionTitle}>
            계정
          </AppText>

          {!user ? (
            <Pressable style={styles.menuRow} onPress={() => router.push("/login")}>
              <View style={styles.menuLeft}>
                <Image
                  source={require("@/assets/icons/etc/logout.png")}
                  style={styles.menuIcon}
                />
                <AppText preset="h3" style={styles.menuText}>
                  로그인
                </AppText>
              </View>
            </Pressable>
          ) : (
            <>
              <Pressable style={styles.menuRow} disabled={deleting} onPress={onLogout}>
                <View style={styles.menuLeft}>
                  <Image
                    source={require("@/assets/icons/etc/logout.png")}
                    style={styles.menuIcon}
                  />
                  <AppText preset="h3" style={styles.menuText}>
                    로그아웃
                  </AppText>
                </View>
              </Pressable>

              <View style={styles.menuDivider} />

              <Pressable style={styles.menuRow} disabled={deleting} onPress={onDeleteAccount}>
                <View style={styles.menuLeft}>
                  <Image
                    source={require("@/assets/icons/etc/exit.png")}
                    style={styles.menuIcon}
                  />
                  <AppText preset="h3" style={styles.menuText}>
                    {deleting ? "탈퇴 처리 중…" : "계정 탈퇴"}
                  </AppText>
                </View>
              </Pressable>
            </>
          )}
        </View>

        <AppText preset="caption" style={{ textAlign: "center" }}>
          본 앱은 특정 브랜드와 공식적으로 제휴되어 있지 않습니다. {"\n"} 메뉴
          정보는 참고용입니다.
        </AppText>
        <AppText preset="caption" style={{ textAlign: "center" }}>
          © Somin Lee, 2026
        </AppText>
      </ScrollView>
    </SafeAreaView>
  );
}

export default Me;

function GoalValue({
  value,
  unit,
}: {
  value: number;
  unit: "mL" | "mg" | "g" | "kcal";
}) {
  const [shouldBreak, setShouldBreak] = useState(false);
  const formattedValue = value.toLocaleString();
  const canBreak = Math.abs(value) > 999;
  const displayText = canBreak && shouldBreak
    ? `${formattedValue}\n${unit}`
    : `${formattedValue}${unit}`;

  return (
    <AppText
      preset="h3"
      style={styles.goalsValue}
      onTextLayout={(event) => {
        if (canBreak && !shouldBreak && event.nativeEvent.lines.length > 1) {
          setShouldBreak(true);
        }
      }}
    >
      {displayText}
    </AppText>
  );
}

function toLocalDateKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function calculateCurrentStreak(dateKeys: string[]) {
  if (dateKeys.length === 0) return 0;

  const keySet = new Set(dateKeys);

  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const yesterday = addDays(today, -1);
  const yesterdayKey = toLocalDateKey(yesterday);

  // 오늘도, 어제도 기록이 없으면 streak 끊김
  if (!keySet.has(todayKey) && !keySet.has(yesterdayKey)) return 0;

  // 오늘 기록 있으면 오늘부터, 없으면 어제부터 시작
  let cursor = keySet.has(todayKey) ? today : yesterday;
  let streak = 0;

  while (true) {
    const key = toLocalDateKey(cursor);
    if (!keySet.has(key)) break;

    streak++;
    cursor = addDays(cursor, -1);
  }

  return streak;
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "transparent",
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 70,
    paddingBottom: 6,
    gap: 14,
    backgroundColor: "transparent",
  },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  admin: {
    flexDirection: "row",
  },
  adminIcon: {
    width: 24,
    height: 24,
  },
  sectionCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.semantic.surface,
    padding: 16,
  },
  guestNoticeCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.base.white,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
  },
  guestNoticeEyebrow: {
    color: COLORS.semantic.textSecondary,
    letterSpacing: 0.6,
  },
  guestNoticeText: {
    color: COLORS.semantic.textPrimary,
    lineHeight: 22,
  },
  guestNoticeButton: {
    width: '100%',
    alignSelf: "flex-start",
    borderRadius: 999,
    backgroundColor: COLORS.base.warmBeige,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  guestNoticeButtonText: {
    color: COLORS.semantic.textPrimary,
    textAlign: "center",
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  profileImageWrap: {
    width: 88,
    height: 88,
    borderRadius: 999,
    backgroundColor: COLORS.base.warmBeige,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
  },
  profileHint: {
    marginTop: 6,
    color: COLORS.semantic.textSecondary,
    opacity: 0.8,
  },
  streakBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: COLORS.semantic.primary,
  },
  streakBadgeText: {
    color: COLORS.base.creamPaper,
  },
  editButtonRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionHeaderTitleWrap: {
    justifyContent: "center",
  },
  editButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.semantic.surface,
  },
  editButtonText: {
    color: COLORS.semantic.textSecondary,
  },
  goalRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
    alignItems: "stretch",
  },
  goalCard: {
    flex: 1,
    minHeight: 80,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  goalCardBlue: {
    backgroundColor: "#EEF6FF",
  },
  goalCardWarm: {
    backgroundColor: COLORS.base.warmBeige,
  },
  goalCardPink: {
    backgroundColor: "#FFF1F3",
  },
  goalCardPeach: {
    backgroundColor: "#FFF3E6",
  },
  goalLabel: {
    marginBottom: 8,
  },
  goalsValue: {
    textAlign: "center",
  },
  menuRow: {
    minHeight: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  menuLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  menuIcon: {
    width: 22,
    height: 22,
    resizeMode: "contain",
  },
  menuText: {
    flexShrink: 1,
  },
  menuDivider: {
    height: 1,
    backgroundColor: COLORS.ui.border,
    marginVertical: 8,
    opacity: 0.8,
  },
});
