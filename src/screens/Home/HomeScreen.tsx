import DayDrinkList from "@/src/components/home/DayDrinkList";
import { goalPercent, groupDayDrinks } from "@/src/features/entries/homeOverview";
import {
  Alert,
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  View,
  ScrollView,
  Image,
  Modal,
  Platform,
} from "react-native";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import ConfettiCannon from "react-native-confetti-cannon";
import * as StoreReview from "expo-store-review";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { COLORS } from "@/src/constants/colors";
import { TYPOGRAPHY } from "@/src/constants/typography";
import AppButton from "@/src/components/ui/AppButton";
import TodayMemoCard from "@/src/components/home/TodayMemoCard";
import { INGREDIENT_ICONS, IngredientIconKey } from "@/src/constants/icons";
import Toast from "react-native-toast-message";
import IconPickerModal from "@/src/components/home/IconPickerModal";
import {
  collection,
  doc,
  query,
  serverTimestamp,
  setDoc,
  where,
  onSnapshot,
} from "firebase/firestore";
import { db } from "@/src/lib/firebase";
import { addDays, toDateKey, toKoreanDateLabel } from "@/src/lib/dateKey";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useAuth } from "@/src/providers/AuthProvider";
import IngredientIcon from "@/src/components/common/IngredientIcon";
import AppText from "@/src/components/ui/AppText";
import { QuickDrinkPicker } from "@/src/components/record/DrinkQuickPickModal";
import { quickDetails, quickTitle, repeatPayload, type QuickDrink } from "@/src/features/entries/quickDrinks";
import { saveEntry, listEntriesByDateKey } from "@/src/features/entries/entriesApi";
import {
  getGuestDailySummary,
  saveGuestDailySummary,
} from "@/src/features/entries/repositories/guestDailySummariesRepository";
import { getGuestGoals } from "@/src/features/entries/repositories/guestGoalsRepository";
import { DEFAULT_GOALS, type UserGoals } from "@/src/lib/user";
import { missingNutrients } from "@/src/features/entries/hasIncompleteNutrition";

type SummaryCard = {
  label: "수분💧" | "카페인☕️" | "당류🍭" | "열량🔥";
  value: string;
  percent: number | null;
  amount: number;
  status: VariantLevelLabel;
  variant: "water" | "caffeine" | "sugar" | "calorie";
};

type SummaryTotals = {
  waterMl: number;
  caffeineMg: number;
  sugarG: number;
  calorieKcal: number;
};

const REVIEW_PROMPT_LAST_SHOWN_KEY = "reviewPrompt:lastShownDate";
const REVIEW_PROMPT_RANDOM_THRESHOLD = 0.25;

const balancedMessages = [
  "균형 잡힌 하루에요!",
  "오늘 컨디션 좋아 보여요.",
  "딱 좋게 잘 마셨어요.",
  "부담 없이 깔끔한 하루였어요.",
];

const NUTRITION_TOOLTIP_TEXT =
  "수분은 순수 물 및 일부 차 종류로만 계산되며, 카페인과 당, 열량은 기록한 음료의 일반적인 레시피 기준으로 합산돼요. 목표 수치는 마이페이지에서 바꿀 수 있어요.\n\n* 수분과 달리 카페인, 당, 열량은 부족해도 괜찮아요.\n* 수분 섭취로 인정되는 차 : 보리차, 루이보스 차, 히비스커스 차, 비트차, 현미차, 옥수수차";

type VariantLevelLabel = "조금 적음" | "적절" | "조금 많음";

function scoreForIcon(entry: { isWaterOnly?: boolean; totalMl?: number }) {
  const base = Number(entry.totalMl ?? 0);
  const weight = entry.isWaterOnly ? 0.7 : 1;
  return base * weight;
}

function normalizeIngredientIconKey(raw: unknown): IngredientIconKey {
  if (typeof raw !== "string") return "default";
  const key = raw.trim().toLowerCase();

  const aliasMap: Record<string, IngredientIconKey> = {
    bean: "coffee",
    beans: "coffee",
    coffee_bean: "coffee",
    matcha: "leaf",
    tea_leaf: "leaf",
  };

  const mapped = aliasMap[key] ?? key;
  return mapped in INGREDIENT_ICONS ? (mapped as IngredientIconKey) : "default";
}

function inferIngredientIconFromEntry(entry: {
  iconKey?: unknown;
  calendarIconKey?: unknown;
  drinkName?: unknown;
  isWaterOnly?: unknown;
}): IngredientIconKey {
  const normalized = normalizeIngredientIconKey(
    entry.iconKey ?? entry.calendarIconKey,
  );
  if (normalized !== "default") return normalized;

  if (Boolean(entry.isWaterOnly)) return "water";

  const name =
    typeof entry.drinkName === "string" ? entry.drinkName.toLowerCase() : "";

  if (name.includes("물")) return "water";
  if (
    name.includes("커피") ||
    name.includes("라떼") ||
    name.includes("아메리카노") ||
    name.includes("에스프레소")
  ) {
    return "coffee";
  }
  if (name.includes("말차") || name.includes("녹차") || name.includes("차")) {
    return "leaf";
  }
  if (name.includes("딸기") || name.includes("berry")) {
    return "strawberry";
  }

  return "default";
}

function getLevelWater(value: number, goal: number): VariantLevelLabel {
  if (value <= 0) return "조금 적음"; // water 0은 무조건 부족
  if (!goal || goal <= 0) return "적절";
  const ratio = value / goal;
  if (ratio < 0.8) return "조금 적음";
  return "적절";
}

function getLevelOptional(value: number, goal: number): VariantLevelLabel {
  if (value <= 0) return "적절"; // caffeine, sugar는 0이어도 괜찮음
  if (!goal || goal <= 0) return "적절";
  const ratio = value / goal;
  if (ratio > 1.2) return "조금 많음";
  return "적절";
}

function pickSummaryText(levels: {
  water: VariantLevelLabel;
  caffeine: VariantLevelLabel;
  sugar: VariantLevelLabel;
  calorie: VariantLevelLabel;
}) {
  const { water: w, caffeine: c, sugar: s, calorie: cal } = levels;

  // 완전 균형
  if (w === "적절" && c === "적절" && s === "적절" && cal === "적절") {
    return "균형 잡힌 하루에요!";
  }

  // 가장 우선순위 높은 경고 : 카페인/당 높을 때
  if (c === "조금 많음" && s === "조금 많음")
    return "오늘은 자극이 좀 강했어요. 물을 좀 더 마시는 건 어때요?";
  if (c === "조금 많음")
    return "오늘은 카페인이 조금 많았어요. 다음 음료는 디카페인 어때요?";
  if (s === "조금 많음")
    return "오늘은 당이 조금 많았어요. 다음 음료는 덜 달게 어때요?";
  if (cal === "조금 많음")
    return "오늘은 열량이 조금 높았어요. 다음 음료는 더 가볍게 어때요?";

  // 수분 부족
  if (w === "조금 적음") return "오늘은 물이 조금 부족해요. 한 잔만 더!";

  // 나머지
  return balancedMessages[Math.floor(Math.random() * balancedMessages.length)];
}

function buildOverviewFromEntries(entries: any[]) {
  let nextTotals: SummaryTotals = {
    waterMl: 0,
    caffeineMg: 0,
    sugarG: 0,
    calorieKcal: 0,
  };
  const iconScores = new Map<
    string,
    { iconKey: IngredientIconKey; iconUrl: string | null; score: number }
  >();

  entries.forEach((e) => {
    const totalMl = Number(e.totalMl ?? 0);
    nextTotals = {
      waterMl: nextTotals.waterMl + (e.isWaterOnly ? totalMl : 0),
      caffeineMg: nextTotals.caffeineMg + Number(e.totalCaffeineMg ?? 0),
      sugarG: nextTotals.sugarG + Number(e.totalSugarG ?? 0),
      calorieKcal: nextTotals.calorieKcal + Number(e.totalCalorieKcal ?? 0),
    };

    const iconKey = inferIngredientIconFromEntry(e);
    const iconUrl =
      typeof e?.calendarIconUrl === "string" ? e.calendarIconUrl : null;
    const score = scoreForIcon(e);
    const mapKey = iconUrl ? `url:${iconUrl}` : `key:${iconKey}`;
    const prevIconScore = iconScores.get(mapKey);

    iconScores.set(mapKey, {
      iconKey,
      iconUrl,
      score: (prevIconScore?.score ?? 0) + score,
    });
  });

  let topIconKey: IngredientIconKey | null = null;
  let topIconUrl: string | null = null;
  let topIconScore = -1;
  iconScores.forEach((value) => {
    if (value.score > topIconScore) {
      topIconScore = value.score;
      topIconKey = value.iconKey;
      topIconUrl = value.iconUrl;
    }
  });

  return {
    totals: {
      waterMl: Math.max(0, Math.round(nextTotals.waterMl)),
      caffeineMg: Math.max(0, Math.round(nextTotals.caffeineMg)),
      sugarG: Math.max(0, Math.round(nextTotals.sugarG)),
      calorieKcal: Math.max(0, Math.round(nextTotals.calorieKcal)),
    },
    todayDrinks: groupDayDrinks(entries),
    topIconKey,
    topIconUrl,
    missing: missingNutrients(entries),
  };
}

const HomeScreen = () => {
  const router = useRouter();
  const { user, initializing } = useAuth();
  const { width, height } = Dimensions.get("window");

  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const todayKey = useMemo(() => toDateKey(selectedDate), [selectedDate]);
  const todayLabel = useMemo(
    () => toKoreanDateLabel(selectedDate),
    [selectedDate],
  );
  const todayWeekday = useMemo(
    () =>
      new Intl.DateTimeFormat("ko-KR", { weekday: "long" }).format(
        selectedDate,
      ),
    [selectedDate],
  );
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const calendar = require("@/assets/tabs/calendar_inactive.png");

  const [todayDrinks, setTodayDrinks] = useState<ReturnType<typeof groupDayDrinks>>([]);
  const [totals, setTotals] = useState<SummaryTotals>({
    waterMl: 0,
    caffeineMg: 0,
    sugarG: 0,
    calorieKcal: 0,
  });

  const [goals, setGoals] = useState<UserGoals>(DEFAULT_GOALS);

  const [missing, setMissing] = useState(() => missingNutrients([]));
  const incomplete = Object.values(missing).some(Boolean);
  const [loadedDay, setLoadedDay] = useState("");
  const [failedDay, setFailedDay] = useState("");
  const dayId = JSON.stringify([user?.uid ?? null, todayKey]);
  const ready = loadedDay === dayId && failedDay !== dayId;
  const isToday = todayKey === toDateKey(new Date());
  const [nutritionToolTipOpen, setNutritionToolTipOpen] = useState(false);

  const cards: SummaryCard[] = useMemo(
    () => [
      {
        label: "수분💧",
        amount: totals.waterMl,
        percent: goalPercent(totals.waterMl, goals.waterMl),
        value: `${totals.waterMl.toLocaleString()}mL`,
        status: getLevelWater(totals.waterMl, goals.waterMl),
        variant: "water",
      },
      {
        label: "카페인☕️",
        amount: totals.caffeineMg,
        percent: goalPercent(totals.caffeineMg, goals.caffeineMg),
        value: `${totals.caffeineMg.toLocaleString()}mg`,
        status: getLevelOptional(totals.caffeineMg, goals.caffeineMg),
        variant: "caffeine",
      },
      {
        label: "당류🍭",
        amount: totals.sugarG,
        percent: goalPercent(totals.sugarG, goals.sugarG),
        value: `${totals.sugarG.toLocaleString()}g`,
        status: getLevelOptional(totals.sugarG, goals.sugarG),
        variant: "sugar",
      },
      {
        label: "열량🔥",
        amount: totals.calorieKcal,
        percent: goalPercent(totals.calorieKcal, goals.calorieKcal),
        value: `${totals.calorieKcal.toLocaleString()}kcal`,
        status: getLevelOptional(totals.calorieKcal, goals.calorieKcal),
        variant: "calorie",
      },
    ],
    [goals, totals],
  );

  const isBalanced = useMemo(() => {
    const waterLevel = getLevelWater(totals.waterMl, goals.waterMl);
    const caffeineLevel = getLevelOptional(totals.caffeineMg, goals.caffeineMg);
    const sugarLevel = getLevelOptional(totals.sugarG, goals.sugarG);
    const calorieLevel = getLevelOptional(
      totals.calorieKcal,
      goals.calorieKcal,
    );

    return (
      ready && !incomplete && waterLevel === "적절" &&
      caffeineLevel === "적절" &&
      sugarLevel === "적절" &&
      calorieLevel === "적절"
    );
  }, [totals, goals, ready, incomplete]);

  const [todayOneLine, setTodayOneLine] = useState("");
  const [memoStatus, setMemoStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const pendingMemo = useRef<(() => void) | null>(null);
  const memoVersion = useRef<symbol | null>(null);
  const memoDirty = useRef(false);
  const [goalsAchieved, setGoalsAchieved] = useState(false);
  const [hasSeenGoalConfettiToday, setHasSeenGoalConfettiToday] =
    useState(false);
  const [topIconKey, setTopIconKey] = useState<IngredientIconKey | null>(null);
  const [topIconUrl, setTopIconUrl] = useState<string | null>(null);
  const [overrideIconKey, setOverrideIconKey] =
    useState<IngredientIconKey | null>(null);
  const todayIconKey = useMemo<IngredientIconKey>(
    () => overrideIconKey ?? topIconKey ?? "default",
    [overrideIconKey, topIconKey],
  );
  const todayIconUrl = useMemo(
    () => (overrideIconKey ? null : topIconUrl),
    [overrideIconKey, topIconUrl],
  );
  const [showConfetti, setShowConfetti] = useState(false);

  const [guestRefreshToken, setGuestRefreshToken] = useState(0);

  const summaryText = useMemo(
    () =>
      pickSummaryText({
        water: getLevelWater(totals.waterMl, goals.waterMl),
        caffeine: getLevelOptional(totals.caffeineMg, goals.caffeineMg),
        sugar: getLevelOptional(totals.sugarG, goals.sugarG),
        calorie: getLevelOptional(totals.calorieKcal, goals.calorieKcal),
      }),
    [totals, goals],
  );

  const [iconPickerOpen, setIconPickerOpen] = useState(false);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reviewPromptCheckedDateRef = useRef<string | null>(null);

  useEffect(() => {
    setMemoStatus("idle");
    setTodayOneLine("");
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      pendingMemo.current?.();
      memoVersion.current = null;
      memoDirty.current = false;
    };
  }, [dayId]);

  const getSummaryRef = useCallback(() => {
    if (!user) return null;
    return doc(db, "users", user.uid, "dailySummaries", todayKey);
  }, [todayKey, user]);

  useFocusEffect(
    useCallback(() => {
      if (!user) {
        setGuestRefreshToken((prev) => prev + 1);
      }
    }, [user]),
  );

  // 자정 넘어가면 다음날로 갱신
  useEffect(() => {
    const id = setInterval(() => {
      const now = new Date();
      if (toDateKey(selectedDate) !== toDateKey(now)) {
        setSelectedDate(now);
      }
    }, 60 * 1000);
    return () => clearInterval(id);
  }, [selectedDate]);

  /** 1) 홈 진입 시 : summary 불러오기 */
  useEffect(() => {
    if (initializing) return;

    if (!user) {
      let cancelled = false;

      const run = async () => {
        const [entries, summary, guestGoals] = await Promise.all([
          listEntriesByDateKey(todayKey),
          getGuestDailySummary(todayKey),
          getGuestGoals(),
        ]);
        if (cancelled) return;

        const overview = buildOverviewFromEntries(entries);
        setTodayDrinks(overview.todayDrinks);
        setTotals(overview.totals);
        setMissing(overview.missing);
        setLoadedDay(dayId);
        setFailedDay("");
        setTopIconKey(overview.topIconKey);
        setTopIconUrl(overview.topIconUrl);
        setGoals(guestGoals);
        if (!memoDirty.current) setTodayOneLine(summary?.oneLine ?? "");
        setOverrideIconKey(
          summary?.overrideIconKey == null
            ? null
            : normalizeIngredientIconKey(summary.overrideIconKey),
        );
        setGoalsAchieved(Boolean(summary?.goalsAchieved));
        setHasSeenGoalConfettiToday(Boolean(summary?.confettiShown));
      };

      void run().catch(() => {
        if (!cancelled) setFailedDay(dayId);
      });

      return () => {
        cancelled = true;
      };
    }

    const uid = user.uid;

    const userRef = doc(db, "users", uid);
    const summaryRef = doc(db, "users", uid, "dailySummaries", todayKey);
    const entriesRef = collection(db, "users", uid, "entries");
    const entriesQ = query(entriesRef, where("dateKey", "==", todayKey));

    // 1) goals 구독
    const unsubUser = onSnapshot(
      userRef,
      (snap) => {
        const userData = snap.data() as
          | {
              goals?: {
                waterMl?: number;
                caffeineMg?: number;
                sugarG?: number;
              };
            }
          | undefined;

        const userGoals = userData?.goals as
          | {
              waterMl?: number;
              caffeineMg?: number;
              sugarG?: number;
              calorieKcal?: number;
            }
          | undefined;

        setGoals({
          waterMl: userGoals?.waterMl ?? DEFAULT_GOALS.waterMl,
          caffeineMg: userGoals?.caffeineMg ?? DEFAULT_GOALS.caffeineMg,
          sugarG: userGoals?.sugarG ?? DEFAULT_GOALS.sugarG,
          calorieKcal: userGoals?.calorieKcal ?? DEFAULT_GOALS.calorieKcal,
        });
      },
      () => {
        // goals 실패해도 기본값 유지
        setGoals(DEFAULT_GOALS);
      },
    );

    // 2) summary (오늘의 한 줄/overrideIcon) 구독
    const unsubSummary = onSnapshot(
      summaryRef,
      async (snap) => {
        if (snap.exists()) {
          const data = snap.data() as any;
          if (!memoDirty.current) setTodayOneLine(data.oneLine ?? "");
          setGoalsAchieved(Boolean(data.goalsAchieved));
          setHasSeenGoalConfettiToday(Boolean(data.confettiShown));
          const overrideRaw = data.overrideIconKey;
          setOverrideIconKey(
            overrideRaw == null
              ? null
              : normalizeIngredientIconKey(overrideRaw),
          );
        } else {
          setOverrideIconKey(null);
          if (!memoDirty.current) setTodayOneLine("");
          setGoalsAchieved(false);
          setHasSeenGoalConfettiToday(false);

          // 문서 없으면 생성(메모 저장용으로만)
          await setDoc(
            summaryRef,
            {
              dateKey: todayKey,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        }
      },
      () => {
        // 실패하면 그냥 빈 값
        setOverrideIconKey(null);
        if (!memoDirty.current) setTodayOneLine("");
        setGoalsAchieved(false);
        setHasSeenGoalConfettiToday(false);
      },
    );

    // 3) entries 구독 -> totals, todayDrinks, topIconKey 계산
    const unsubEntries = onSnapshot(
      entriesQ,
      (snap) => {
        const dailyEntryDocs = snap.docs;

        const overview = buildOverviewFromEntries(
          dailyEntryDocs.map(entryDoc => ({ ...entryDoc.data(), id: entryDoc.id })),
        );
        setTotals(overview.totals);
        setMissing(overview.missing);
        setLoadedDay(dayId);
        setFailedDay("");
        setTodayDrinks(overview.todayDrinks);
        setTopIconKey(overview.topIconKey);
        setTopIconUrl(overview.topIconUrl);
      },
      () => {
        // entries 구독 실패 시 초기화
        setTodayDrinks([]);
        setTotals({ waterMl: 0, caffeineMg: 0, sugarG: 0, calorieKcal: 0 });
        setTopIconKey(null);
        setTopIconUrl(null);
        setMissing(missingNutrients([]));
        setFailedDay(dayId);
      },
    );

    // 구독 해제
    return () => {
      unsubUser();
      unsubSummary();
      unsubEntries();
    };
  }, [todayKey, user, initializing, guestRefreshToken, dayId]);

  useEffect(() => {
    setGoalsAchieved(isBalanced);
  }, [isBalanced]);

  /** 공통 저장 함수 */
  const saveSummary = useCallback(
    async (patch: Partial<{ oneLine: string }> & Record<string, any>) => {
      if (!user) {
        await saveGuestDailySummary(todayKey, patch);
        return;
      }

      const ref = getSummaryRef();
      if (!ref) throw new Error("로그인이 필요해요");

      const payload: any = {
        dateKey: todayKey,
        ...patch,
        updatedAt: serverTimestamp(),
      };

      await setDoc(ref, payload, { merge: true });
    },
    [getSummaryRef, todayKey, user],
  );

  useEffect(() => {
    if (!isBalanced || !goalsAchieved || hasSeenGoalConfettiToday) {
      setShowConfetti(false);
      return;
    }

    setShowConfetti(true);
    setHasSeenGoalConfettiToday(true);
    void saveSummary({
      confettiShown: true,
    });

    const timer = setTimeout(() => setShowConfetti(false), 2400);
    return () => clearTimeout(timer);
  }, [hasSeenGoalConfettiToday, isBalanced, goalsAchieved, saveSummary]);

  useEffect(() => {
    const checkReviewPrompt = async () => {
      if (initializing || !user) return;
      if (todayKey !== toDateKey(new Date())) return;
      if (!ready || todayDrinks.length === 0) return;
      if (reviewPromptCheckedDateRef.current === todayKey) return;

      reviewPromptCheckedDateRef.current = todayKey;

      const hasReviewAction = await StoreReview.isAvailableAsync();
      if (!hasReviewAction) return;

      const lastShownDate = await AsyncStorage.getItem(
        REVIEW_PROMPT_LAST_SHOWN_KEY,
      );
      if (lastShownDate === todayKey) return;

      if (Math.random() >= REVIEW_PROMPT_RANDOM_THRESHOLD) return;

      await AsyncStorage.setItem(REVIEW_PROMPT_LAST_SHOWN_KEY, todayKey);
      await StoreReview.requestReview();
    };

    // A review request is optional and must never interrupt recording.
    void checkReviewPrompt().catch(() => {});
  }, [initializing, ready, todayDrinks.length, todayKey, user]);

  /** 2) 아이콘 선택: 즉시 저장 */
  const handleSelectIcon = async (key: IngredientIconKey) => {
    setIconPickerOpen(false);
    setOverrideIconKey(key);

    try {
      await saveSummary({ overrideIconKey: key });
      Toast.show({ type: "success", text1: "대표 아이콘 변경 완료!" });
    } catch (e: any) {
      Toast.show({
        type: "error",
        text1: "아이콘 저장 실패",
        text2: String(e?.message ?? e),
      });
      Alert.alert("아이콘 저장 실패", String(e?.message ?? e));
    }
  };

  /** 3) 아이콘 자동(기본)으로 되돌리기 */
  const handleResetIcon = async () => {
    setIconPickerOpen(false);

    setOverrideIconKey(null);

    try {
      await saveSummary({ overrideIconKey: null });
      Toast.show({ type: "info", text1: "기본으로 되돌렸어요." });
    } catch (e: any) {
      Toast.show({
        type: "error",
        text1: "저장 실패",
        text2: String(e?.message ?? e),
      });
      Alert.alert("저장 실패", String(e?.message ?? e));
    }
  };

  const handleChangeOneLine = (text: string) => {
    setTodayOneLine(text);
    setMemoStatus("saving");
    memoDirty.current = true;
    const version = Symbol();
    memoVersion.current = version;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    // Keep the original date's save callback if the user switches days before the debounce.
    const commit = async () => {
      pendingMemo.current = null;
      try {
        await saveSummary({ oneLine: text.trim() });
        if (version !== memoVersion.current) return;
        memoDirty.current = false;
        setMemoStatus("saved");
        saveTimerRef.current = setTimeout(() => setMemoStatus("idle"), 2200);
      } catch {
        if (version === memoVersion.current) {
          pendingMemo.current = commit;
          setMemoStatus("failed");
        } else {
          Toast.show({ type: "error", text1: "오늘의 한 줄 저장 실패" });
        }
      }
    };
    pendingMemo.current = commit;
    saveTimerRef.current = setTimeout(commit, 600);
  };

  const handleSubmitOneLine = () => {
    if (!pendingMemo.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setMemoStatus("saving");
    pendingMemo.current();
  };

  const [quickOpen, setQuickOpen] = useState(false);
  const [quickSaving, setQuickSaving] = useState(false);
  const confirmQuickRecord = (drink: QuickDrink) => {
    const date = selectedDate;
    Alert.alert(
      "이대로 기록할까요?",
      [quickTitle(drink), quickDetails(drink), toKoreanDateLabel(date) + " · 현재 시각"].join("\n"),
      [
        { text: "취소", style: "cancel" },
        { text: "기록하기", onPress: async () => {
          setQuickOpen(false);
          setQuickSaving(true);
          try {
            await saveEntry(repeatPayload(drink, date));
            if (!user) setGuestRefreshToken(value => value + 1);
            Toast.show({ type: "success", text1: drink.name + " 기록 완료" });
          } catch {
            Alert.alert("기록을 저장하지 못했어요", "음료 기록 화면에서 다시 시도해 주세요.");
          } finally {
            setQuickSaving(false);
          }
        } },
      ],
    );
  };

  const onPressWrite = () => {
    router.push({
      pathname: "/record/create",
      params: { date: todayKey },
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {showConfetti ? (
        <View pointerEvents="none" style={styles.confettiOverlay}>
          <ConfettiCannon
            key={todayKey}
            count={120}
            origin={{ x: width / 2, y: height / 2 - 80 }}
            explosionSpeed={250}
            fallSpeed={3800}
            fadeOut
          />
          <View style={styles.confettiModal}>
            <AppText preset="body">하루 목표를 달성했어요. 축하드려요!</AppText>
          </View>
        </View>
      ) : null}
      <View style={styles.scrollArea}>
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
          onTouchStart={() => {
            if (nutritionToolTipOpen) setNutritionToolTipOpen(false);
          }}
        >
          {/* 날짜 */}
          <Pressable
            style={styles.calendar}
            onPress={() => setDatePickerOpen(true)}
            hitSlop={10}
          >
            <Image source={calendar} style={styles.calendarIcon} />
          </Pressable>
          <View style={styles.sectionTop}>
            <View style={styles.dateBar}>
              <Pressable
                style={styles.iconBtn}
                onPress={() => setSelectedDate((d) => addDays(d, -1))}
                hitSlop={10}
              >
                <Ionicons
                  name="chevron-back"
                  size={18}
                  color={COLORS.semantic.textPrimary}
                />
              </Pressable>
              <View style={styles.dateCenter}>
                <Text style={styles.dateText}>
                  {todayLabel}{" "}
                  <Text style={styles.dayText}>{todayWeekday}</Text>
                </Text>
              </View>
              <Pressable
                style={styles.iconBtn}
                onPress={() => setSelectedDate((d) => addDays(d, +1))}
                hitSlop={10}
              >
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={COLORS.semantic.textPrimary}
                />
              </Pressable>
            </View>
          </View>
          {/* 오늘의 음료 목록 */}
          <View style={styles.quickHeader}>
            <Text style={styles.summaryHeaderTitle}>{isToday ? "오늘 마신 음료" : "이날 마신 음료"}</Text>
            <Pressable style={styles.quickButton} accessibilityRole="button"
              disabled={quickSaving || initializing} onPress={() => setQuickOpen(true)} hitSlop={5}>
              <Ionicons name="flash-outline" size={15} color={COLORS.semantic.textSecondary} />
              <Text style={styles.quickLabel}>{quickSaving ? "저장 중…" : "빠른 기록"}</Text>
            </Pressable>
          </View>
          {ready ? (
            <DayDrinkList key={dayId} drinks={todayDrinks} onCreate={onPressWrite} today={isToday} />
          ) : (
            <Text style={styles.statusLine}>
              {failedDay === dayId ? "기록을 불러오지 못했어요." : "기록을 불러오는 중이에요…"}
            </Text>
          )}
          {/* 요약 타이틀 + 정보 */}
          <View style={styles.summaryHeaderRow}>
            <Text style={styles.summaryHeaderTitle}>
              {isToday ? "오늘의 섭취량" : "이날의 섭취량"}
            </Text>

            <View style={styles.tooltipAnchor}>
              <Pressable
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="섭취량 계산 기준"
                onPress={() => {
                  setNutritionToolTipOpen(true);
                }}
              >
                <Ionicons
                  name="help-circle-outline"
                  size={18}
                  color={COLORS.semantic.textSecondary}
                />
              </Pressable>

              {nutritionToolTipOpen ? (
                <View style={styles.tooltipBubble}>
                  <View style={styles.tooltipArrow} />

                  <View style={styles.tooltipBubbleHeader}>
                    <AppText style={styles.tooltipBubbleTitle}>
                      수분/카페인/당/칼로리 계산 기준
                    </AppText>

                    <Pressable
                      hitSlop={8}
                      onPress={() => setNutritionToolTipOpen(false)}
                    >
                      <Ionicons
                        name="close"
                        size={16}
                        color={COLORS.semantic.textPrimary}
                      />
                    </Pressable>
                  </View>

                  <AppText style={styles.tooltipBubbleText}>
                    {NUTRITION_TOOLTIP_TEXT}
                  </AppText>
                </View>
              ) : null}
            </View>
          </View>
          {/* 수분/카페인/당/칼로리 카드 */}
          <View style={styles.cardRow}>
            {cards.map(c => {
              const partial = c.variant !== "water" && missing[c.variant];
              const unavailable = partial && !c.amount;
              const neutral = !ready || !todayDrinks.length || partial || c.percent === null;
              return (
                <View key={c.variant} style={[styles.miniCard, neutral ? styles.neutralCard : miniCardVariant(c.status)]}>
                  <View style={styles.cardHeading}>
                    <Text style={styles.miniCardLabel}>{c.label}</Text>
                    {ready && partial && (
                      <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={c.label + " 누락 정보 안내"}
                        onPress={() => Alert.alert("일부 정보가 없어요", "음료나 토핑에서 확인된 값만 합산했어요. 실제 섭취량은 표시된 값보다 많을 수 있어요.")}>
                        <Ionicons name="information-circle-outline" color={COLORS.semantic.textSecondary} size={16} />
                      </Pressable>
                    )}
                  </View>
                  <Text style={styles.miniCardValue}>{!ready ? "—" : unavailable ? "정보 부족" : c.value}</Text>
                  {ready && !unavailable && c.percent !== null && (
                    <View style={styles.track}>
                      <View style={[styles.fill, {
                        width: `${Math.min(c.percent, 100)}%`,
                        backgroundColor: neutral ? COLORS.primary.latte : miniCardStatusVariant(c.status).color,
                      }]} />
                    </View>
                  )}
                  <Text style={styles.miniCardStatus}>
                    {!ready ? "—" : unavailable ? "합계 미확인" : c.percent === null ? "목표 미설정" : `목표 대비 ${c.percent}%`}
                    {ready && partial ? " · 일부 누락" : !neutral ? ` · ${c.status}` : ""}
                  </Text>
                </View>
              );
            })}
          </View>

          {ready && todayDrinks.length > 0 && !incomplete && (
            <Text style={styles.statusLine}>{summaryText}</Text>
          )}
          {/* 오늘의 한줄 */}
          <TodayMemoCard
            icon={
              <IngredientIcon
                iconKey={todayIconKey}
                iconUrl={todayIconUrl}
                size={32}
              />
            }
            oneLine={todayOneLine}
            saveStatus={memoStatus}
            onPressIcon={() => setIconPickerOpen(true)}
            onChangeOneLine={handleChangeOneLine}
            onSubmitOneLine={handleSubmitOneLine}
          />
          <IconPickerModal
            visible={iconPickerOpen}
            type="ingredient"
            selectedKey={todayIconKey}
            onSelect={handleSelectIcon}
            onClose={() => setIconPickerOpen(false)}
            onResetToDefault={handleResetIcon}
          />
          {datePickerOpen && Platform.OS === "ios" ? (
            <Modal
              transparent
              visible={datePickerOpen}
              animationType="fade"
              onRequestClose={() => setDatePickerOpen(false)}
            >
              <Pressable
                style={styles.modalOverlay}
                onPress={() => setDatePickerOpen(false)}
              />
              <View style={styles.pickerCard}>
                <Text style={styles.modalTitle}>날짜 선택</Text>
                <View style={styles.pickerWrap}>
                  <DateTimePicker
                    value={selectedDate}
                    mode="date"
                    display="spinner"
                    style={styles.picker}
                    onChange={(_, pickedDate) => {
                      if (pickedDate) setSelectedDate(pickedDate);
                    }}
                  />
                </View>
                <AppButton
                  label="완료"
                  variant="primary"
                  onPress={() => setDatePickerOpen(false)}
                />
              </View>
            </Modal>
          ) : null}
          {datePickerOpen && Platform.OS !== "ios" ? (
            <DateTimePicker
              value={selectedDate}
              mode="date"
              display="default"
              onChange={(_, pickedDate) => {
                setDatePickerOpen(false);
                if (pickedDate) setSelectedDate(pickedDate);
              }}
            />
          ) : null}
        </ScrollView>
      </View>
      {quickOpen && (
        <QuickDrinkPicker title="빠른 기록" onClose={() => setQuickOpen(false)} onPick={confirmQuickRecord} />
      )}
      <View pointerEvents="box-none" style={styles.floatingActionArea}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="음료 기록하기"
          style={({ pressed }) => [
            styles.floatingActionButton,
            pressed && styles.floatingActionButtonPressed,
          ]}
          onPress={onPressWrite}
        >
          <Image
            source={require("@/assets/icons/etc/plus.png")}
            style={styles.floatingActionIcon}
          />
        </Pressable>
      </View>
    </SafeAreaView>
  );
};

export default HomeScreen;

/** variants */
function miniCardVariant(status: "조금 적음" | "적절" | "조금 많음") {
  switch (status) {
    case "조금 적음":
      return {
        borderColor: COLORS.status.low,
        backgroundColor: COLORS.ui.cardYellowBg,
      };
    case "조금 많음":
      return {
        borderColor: COLORS.status.high,
        backgroundColor: COLORS.ui.cardRedBg,
      };
    case "적절":
      return {
        borderColor: COLORS.status.balanced,
        backgroundColor: COLORS.ui.cardGreenBg,
      };
  }
}

function miniCardStatusVariant(status: "조금 적음" | "적절" | "조금 많음") {
  switch (status) {
    case "조금 적음":
      return { color: COLORS.status.low };
    case "조금 많음":
      return { color: COLORS.status.high };
    case "적절":
      return { color: COLORS.status.balanced };
  }
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "transparent",
  },
  scrollArea: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    paddingTop: 10,
    paddingBottom: 104,
    backgroundColor: "transparent",
  },
  confettiOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 100,
    elevation: 100,
  },
  sectionTop: {
    paddingHorizontal: 20,
    paddingTop: 0,
  },
  dateBar: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 4,
    paddingBottom: 10,
  },
  dateCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtn: {
    width: 36,
    height: 36,

    alignItems: "center",
    justifyContent: "center",
  },
  dateText: {
    ...TYPOGRAPHY.preset.h2,
    color: COLORS.semantic.textPrimary,
  },
  dayText: {
    ...TYPOGRAPHY.preset.h3,
    color: COLORS.semantic.textPrimary,
  },
  quickHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginHorizontal: 20, marginBottom: 8,
  },
  quickButton: {
    flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: COLORS.base.warmBeige,
    paddingHorizontal: 12, minHeight: 34, borderRadius: 17,
  },
  quickLabel: { ...TYPOGRAPHY.preset.body, color: COLORS.semantic.textSecondary },
  summaryHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginTop: 9,
    marginBottom: 10,
  },
  summaryHeaderTitle: {
    ...TYPOGRAPHY.preset.h3,
    color: COLORS.semantic.textPrimary,
    flexShrink: 1,
    marginRight: 8,
  },
  cardRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
    paddingHorizontal: 20,
    marginTop: 6,
  },
  miniCard: {
    width: "48%",
    minHeight: 104,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  neutralCard: { backgroundColor: COLORS.base.creamPaper, borderColor: COLORS.ui.border },
  cardHeading: { flexDirection: "row", gap: 4, alignItems: "center", marginBottom: 4 },
  track: { width: "84%", height: 5, borderRadius: 3, backgroundColor: COLORS.base.warmBeige, marginBottom: 7 },
  fill: { height: "100%", borderRadius: 3 },
  miniCardLabel: {
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textPrimary,
  },
  miniCardValue: {
    ...TYPOGRAPHY.preset.h3,
    color: COLORS.semantic.textPrimary,
    marginBottom: 6,
  },
  miniCardStatus: {
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textSecondary,
    textAlign: "center",
  },
  statusLine: {
    ...TYPOGRAPHY.preset.caption,
    color: COLORS.semantic.textSecondary,
    textAlign: "center",
    marginTop: 5,
  },

  floatingActionArea: {
    ...StyleSheet.absoluteFillObject,
  },
  floatingActionButton: {
    position: "absolute",
    right: 20,
    bottom: 18,
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.primary.caramel,
    shadowColor: "#3C281E",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 7,
  },
  floatingActionButtonPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.9,
  },
  floatingActionIcon: {
    width: 32,
    height: 32,
    resizeMode: "contain",
    tintColor: COLORS.base.white,
  },
  calendar: {
    alignSelf: "flex-end",
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 20,
    marginBottom: 2,
    borderRadius: 99,
    borderColor: COLORS.ui.border,
    backgroundColor: COLORS.semantic.surface,
    borderWidth: 1,
  },
  calendarIcon: {
    width: 30,
    height: 30,
    resizeMode: "contain",
    tintColor: COLORS.semantic.textSecondary,
  },
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  pickerCard: {
    marginHorizontal: 16,
    marginTop: "auto",
    marginBottom: 24,
    borderRadius: 16,
    backgroundColor: COLORS.semantic.surface,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
  },
  modalTitle: {
    ...TYPOGRAPHY.preset.h3,
    color: COLORS.semantic.textPrimary,
    marginBottom: 8,
  },
  pickerWrap: {
    height: 200,
    justifyContent: "center",
  },
  picker: {
    height: 200,
    alignSelf: "stretch",
  },
  tooltipAnchor: {
    position: "relative",
  },
  tooltipBubble: {
    position: "absolute",
    top: 26,
    right: 0,
    width: 260,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    backgroundColor: "#FFFFFF",
    padding: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
    zIndex: 30,
  },
  tooltipArrow: {
    position: "absolute",
    top: -7,
    right: 16,
    width: 12,
    height: 12,
    backgroundColor: "#FFFFFF",
    borderLeftWidth: 1,
    borderTopWidth: 1,
    borderColor: COLORS.ui.border,
    transform: [{ rotate: "45deg" }],
  },
  tooltipBubbleHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  tooltipBubbleTitle: {
    ...TYPOGRAPHY.preset.h3,
  },
  tooltipBubbleText: {
    ...TYPOGRAPHY.preset.body,
    lineHeight: 20,
  },
  confettiModal: {
    backgroundColor: COLORS.base.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.ui.border,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    minWidth: 240,
    maxWidth: "82%",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },

});
