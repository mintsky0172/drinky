import { StyleSheet, View } from "react-native";
import AppText from "@/src/components/ui/AppText";
import TextField from "@/src/components/ui/TextField";
import { COLORS } from "@/src/constants/colors";

type Props = {
  canReply: boolean;
  reply: string;
  onReply: (value: string) => void;
  memo: string;
  onMemo: (value: string) => void;
  saving: boolean;
  missingReply: boolean;
};

export default function SubmissionReplyFields({
  canReply, reply, onReply, memo, onMemo, saving, missingReply,
}: Props) {
  return (
    <View style={styles.fields}>
      <AppText preset="h2">작성자에게 보낼 답변</AppText>
      {canReply ? (
        <>
          <AppText preset="caption" color={COLORS.semantic.textSecondary}>
            저장하면 작성자의 ‘내 제보·문의 내역’에 표시돼요. 이메일은 발송되지 않아요.
          </AppText>
          <TextField
            accessibilityLabel="작성자에게 보낼 답변"
            value={reply}
            onChangeText={onReply}
            editable={!saving}
            multiline
            maxLength={2000}
            style={styles.reply}
            placeholder="답변을 입력해 주세요."
            placeholderTextColor={COLORS.semantic.textMuted}
          />
          {missingReply && (
            <AppText preset="caption" color={COLORS.semantic.danger}>
              기존 답변은 비워 둘 수 없어요. 수정할 내용을 입력해 주세요.
            </AppText>
          )}
        </>
      ) : (
        <AppText preset="caption" color={COLORS.semantic.textSecondary}>
          비회원이 작성한 내역에는 앱에서 답변을 보낼 수 없어요.
        </AppText>
      )}
      <AppText preset="h3" style={styles.memoTitle}>관리자 메모 · 비공개</AppText>
      <TextField
        accessibilityLabel="관리자 전용 메모"
        value={memo}
        onChangeText={onMemo}
        editable={!saving}
        multiline
        style={styles.memo}
        placeholder="관리자만 볼 수 있는 메모를 적어 주세요."
        placeholderTextColor={COLORS.semantic.textMuted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { marginTop: 16, gap: 8 },
  reply: { minHeight: 120, paddingHorizontal: 12, fontSize: 16, lineHeight: 22 },
  memoTitle: { marginTop: 10 },
  memo: { minHeight: 80, paddingHorizontal: 12, backgroundColor: COLORS.base.creamPaper },
});
