import React, { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { getFunctions, httpsCallable } from "firebase/functions";
import AppText from "@/src/components/ui/AppText";
import { COLORS } from "@/src/constants/colors";
import { toDateKey } from "@/src/lib/dateKey";
import { auth } from "@/src/lib/firebase";
import { useAuth } from "@/src/providers/AuthProvider";
import type { ReportStatus, ReportType, InquiryStatus } from "@/src/types/admin";

type Submission = {
  id: string;
  title: string;
  createdAt: number | null;
  message: string;
  reply?: { text: string; updatedAt: number };
} & (
  | { kind: "report"; type: ReportType; brand: string; status: ReportStatus }
  | { kind: "inquiry"; email: string; status: InquiryStatus }
);

const filters = { all: "전체", report: "제보", inquiry: "문의" };
type Filter = keyof typeof filters;
const statuses = {
  open: ["접수", COLORS.base.warmBeige],
  reviewing: ["검토 중", COLORS.ui.cardYellowBg],
  done: ["처리 완료", COLORS.ui.cardGreenBg],
  rejected: ["반려됨", COLORS.ui.cardRedBg],
} as const;
const rowKey = (item: Submission) => item.kind + "-" + item.id;

function SubmissionCard({ item }: { item: Submission }) {
  const [expanded, setExpanded] = useState(false);
  const [label, backgroundColor] = statuses[item.status] ?? statuses.open;
  const kind = item.kind === "inquiry" ? "문의"
    : item.type === "discontinued_drink" ? "단종 음료 제보" : "새 음료 제보";
  const title = item.kind === "report" && item.brand ? item.brand + " · " + item.title : item.title;

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(value => !value)}
        style={styles.summary}
      >
        <View style={styles.row}>
          <AppText preset="caption" style={styles.grow} color={COLORS.semantic.textSecondary}>
            {kind}{item.createdAt != null && " · " + toDateKey(new Date(item.createdAt)).replace(/-/g, ".")}
          </AppText>
          {item.reply && (
            <AppText preset="caption" color={COLORS.semantic.textSecondary}>답변 있음</AppText>
          )}
          <View style={[styles.badge, { backgroundColor }]}>
            <AppText preset="caption">{label}</AppText>
          </View>
        </View>
        <View style={styles.row}>
          <AppText preset="h3" style={styles.grow}>{title}</AppText>
          <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={COLORS.semantic.textSecondary} />
        </View>
      </Pressable>
      {expanded && (
        <View style={styles.details}>
          <AppText selectable>{item.message}</AppText>
          {item.kind === "inquiry" && !!item.email && (
            <AppText preset="caption" color={COLORS.semantic.textSecondary}>문의 시 남긴 이메일 · {item.email}</AppText>
          )}
          {item.reply && (
            <View style={styles.reply}>
              <View style={styles.row}>
                <AppText preset="h3" style={styles.grow}>관리자 답변</AppText>
                <AppText preset="caption" color={COLORS.semantic.textSecondary}>
                  {toDateKey(new Date(item.reply.updatedAt)).replace(/-/g, ".")}
                </AppText>
              </View>
              <AppText selectable>{item.reply.text}</AppText>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function History() {
  const [items, setItems] = useState<Submission[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);

  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    let active = true;
    setLoading(true);
    setFailed(false);
    const fetchHistory = httpsCallable<void, Submission[]>(
      getFunctions(auth.app, "asia-northeast3"), "getMySubmissions",
    );
    fetchHistory()
      .then(result => { if (active) setItems(result.data); })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [focused, revision]);

  if (!items && loading) return <ActivityIndicator style={styles.notice} color={COLORS.primary.caramel} />;
  const rows = items ?? [];
  const visible = filter === "all" ? rows : rows.filter(row => row.kind === filter);
  return (
    <>
      <View style={styles.tabs}>
        {(Object.keys(filters) as Filter[]).map(key => {
          const selected = key === filter;
          const count = key === "all" ? rows.length : rows.filter(row => row.kind === key).length;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setFilter(key)}
              style={[styles.tab, selected && styles.selected]}
            >
              <AppText color={selected ? COLORS.base.white : COLORS.semantic.textSecondary}>
                {filters[key]}{items && ` ${count}`}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <FlatList
        data={visible}
        keyExtractor={rowKey}
        renderItem={({ item }) => <SubmissionCard item={item} />}
        refreshing={loading}
        onRefresh={refresh}
        contentContainerStyle={styles.list}
        ListHeaderComponent={failed ? (
          <Pressable accessibilityRole="button" onPress={refresh} style={[styles.card, styles.notice]}>
            <AppText>내역을 불러오지 못했어요.</AppText>
            <AppText color={COLORS.primary.caramel}>다시 시도</AppText>
          </Pressable>
        ) : null}
        ListEmptyComponent={!failed ? (
          <View style={[styles.card, styles.notice]}>
            <AppText>아직 {filter === "all" ? "제보·문의" : filters[filter]} 내역이 없어요.</AppText>
            <AppText preset="caption" color={COLORS.semantic.textSecondary}>
              이 계정으로 보낸 내역만 표시돼요.
            </AppText>
          </View>
        ) : null}
      />
    </>
  );
}

export default function SubmissionsScreen() {
  const router = useRouter();
  const { user, initializing } = useAuth();
  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="뒤로 가기" accessibilityRole="button" hitSlop={10}
          onPress={() => router.canGoBack() ? router.back() : router.replace("/me")}>
          <Ionicons name="chevron-back" size={22} color={COLORS.semantic.textPrimary} />
        </Pressable>
        <AppText preset="h1">내 제보·문의 내역</AppText>
      </View>
      {initializing ? <ActivityIndicator /> : user ? <History key={user.uid} /> : (
        <View style={[styles.card, styles.notice]}>
          <AppText>로그인하면 내 제보와 문의를 확인할 수 있어요.</AppText>
          <AppText preset="caption">비회원으로 보낸 내역은 조회할 수 없어요.</AppText>
          <Pressable accessibilityRole="button" style={[styles.login, styles.selected]} onPress={() => router.push("/login")}>
            <AppText color={COLORS.base.white}>로그인하기</AppText>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 20 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 64, marginBottom: 18 },
  tabs: { flexDirection: "row", gap: 8, marginBottom: 12 },
  tab: {
    flex: 1, minHeight: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: COLORS.ui.border, backgroundColor: COLORS.base.creamPaper,
  },
  selected: { backgroundColor: COLORS.semantic.textPrimary, borderColor: COLORS.semantic.textPrimary },
  list: { gap: 12, paddingBottom: 24 },
  card: { backgroundColor: COLORS.base.creamPaper, borderRadius: 20, borderWidth: 1, borderColor: COLORS.ui.border },
  summary: { padding: 16, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  grow: { flex: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  reply: { backgroundColor: COLORS.semantic.background, padding: 14, gap: 8, borderRadius: 14 },
  details: { marginHorizontal: 16, paddingVertical: 16, borderTopWidth: 1, borderColor: COLORS.ui.divider, gap: 12 },
  notice: { padding: 22, alignItems: "center", gap: 10 },
  login: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 22, marginTop: 6 },
});
