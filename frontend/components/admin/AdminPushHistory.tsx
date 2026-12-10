import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";

import { adminApi } from "../../services/api";
import type { AdminPushHistoryDetail, AdminPushHistoryFilter, AdminPushHistoryRow, AdminPushStatus } from "../../types";
import { adminPostPath } from "../../utils/adminNavigation";
import {
  PUSH_EVENT_LABELS, groupPushDeviceResults, preparePushDateRange, pushDispatchReasonLabel, pushHistoryBreakdown,
  pushReasonLabel, pushRecipientIssue, pushRecipientLabel, pushStatusLabel,
} from "../../utils/adminPush";
import { AppText as Text, AppTextInput as TextInput } from "../AppTypography";
import { ActionButton, Chip, COLORS, formatDate } from "./AdminControls";
import { pushAdminStyles as styles, PushPager } from "./AdminPushControls";
import AdminTable from "./AdminTable";

const columns = [
  { label: "알림", flex: 2.2 },
  { label: "발송 결과", flex: 1.4 },
  { label: "발송 주체", flex: 1 },
  { label: "요청 시각", width: 155 },
  { label: "상세", width: 100 },
];

function pushSender(row: AdminPushHistoryRow) {
  return row.event_type === "manual" ? row.actor_nickname || "관리자 계정 정보 없음" : "시스템 자동 발송";
}

function historyTitle(row: AdminPushHistoryRow) {
  const eventTitle = PUSH_EVENT_LABELS[row.event_type];
  return row.event_type === "manual" ? row.title || eventTitle : eventTitle;
}

const resultTones: Record<string, "primary" | "success" | "warning" | "danger" | "muted"> = {
  accepted: "primary", sent: "primary", delivered: "success", partial: "warning", failed: "danger", unknown: "warning", skipped: "muted",
};

const breakdownColors = {
  delivered: COLORS.success, accepted: COLORS.primary, partial: "#A86809", failed: COLORS.error,
  skipped: "#637187", pending: "#188A92", unknown: "#765B9D", removed: "#AEB7C3",
};

function PushResultBadge({ status }: { status: string }) {
  return <View style={{ alignSelf: "flex-start" }}><Chip label={pushStatusLabel(status)} active tone={resultTones[status] ?? "muted"} /></View>;
}

function PushHistoryDisclosure({ label, accessibilityLabel, expanded, onPress }: {
  label: string; accessibilityLabel: string; expanded: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ expanded }}
      style={historyStyles.disclosure} onPress={onPress}>
      <Text style={styles.label}>{label}</Text>
      <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={15} color={COLORS.muted} />
    </Pressable>
  );
}

function PushHistoryTotals({ counts }: { counts: AdminPushHistoryRow["counts"] }) {
  const totals = pushHistoryBreakdown(counts);
  const segments = totals.filter(({ count }) => count > 0);
  const hasProviderResult = counts.delivered > 0 || (counts.accepted ?? 0) > 0 || (counts.partial ?? 0) > 0;
  return (
    <View style={historyStyles.summary}>
      <View style={[styles.row, historyStyles.detailHeader]}>
        <Text accessibilityRole="header" style={styles.heading}>발송 결과</Text>
        <Text style={styles.label}>대상 {counts.recipients}명</Text>
      </View>
      {segments.length > 0 && (
        <View accessibilityRole="image" accessibilityLabel="발송 결과 분포" style={historyStyles.distribution}>
          {segments.map(({ status, count }) => (
            <View key={status} style={{ flexBasis: 0, flexGrow: count, backgroundColor: breakdownColors[status] }} />
          ))}
        </View>
      )}
      <View style={historyStyles.totals}>
        {totals.map(({ status, label, count }) => (
          <View key={status} style={historyStyles.total}>
            <View style={historyStyles.metricLabel}>
              <View style={[historyStyles.metricDot, { backgroundColor: breakdownColors[status] }]} />
              <Text style={styles.muted}>{label}</Text>
            </View>
            <Text style={historyStyles.totalValue}>{count}명</Text>
          </View>
        ))}
      </View>
      {hasProviderResult && (
        <Text style={historyStyles.summaryHint}>서비스 전달과 FCM 접수는 푸시 서비스 기준입니다. 휴대폰에 알림이 표시됐는지는 확인할 수 없습니다.</Text>
      )}
    </View>
  );
}

function PushRecipientResults({ row, expandedRecipient, onExpand }: {
  row: AdminPushHistoryDetail; expandedRecipient?: string | number; onExpand: (key: string | number) => void;
}) {
  const wide = useWindowDimensions().width >= 620;

  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.heading}>수신자별 결과</Text>
      {row.recipients.length ? (
        <View style={historyStyles.recipients}>
          {wide && (
            <View style={[historyStyles.recipientRow, historyStyles.recipientHeader]}>
              <Text style={[historyStyles.columnLabel, historyStyles.recipientName]}>수신자</Text>
              <Text style={[historyStyles.columnLabel, historyStyles.recipientStatus]}>상태</Text>
              <Text style={[historyStyles.columnLabel, historyStyles.recipientReason]}>상세 사유</Text>
              <Text style={[historyStyles.columnLabel, historyStyles.recipientActions]}>기기 내역</Text>
            </View>
          )}
          {row.recipients.map((recipient, index) => {
            const key = recipient.user_id ?? `deleted-${index}`;
            const name = pushRecipientLabel(row.event_type, recipient.nickname, recipient.username);
            const expanded = expandedRecipient === key;
            const reason = pushRecipientIssue(recipient.reason, recipient.deliveries);
            return (
              <View key={key} style={[historyStyles.recipient, (wide || index > 0) && historyStyles.recipientDivider]}>
                <View style={historyStyles.recipientRow}>
                  <Text style={[styles.label, historyStyles.recipientName]}>{name}</Text>
                  <View style={historyStyles.recipientStatus}><PushResultBadge status={recipient.status} /></View>
                  <View style={historyStyles.recipientReason}>
                    {reason && <Text style={styles.muted}>{reason}</Text>}
                  </View>
                  <View style={historyStyles.recipientActions}>
                    {recipient.deliveries.length > 0 && (
                      <PushHistoryDisclosure label={`기기 ${recipient.deliveries.length}대`}
                        accessibilityLabel={`${name} 기기 내역 ${expanded ? "접기" : "보기"}`}
                        expanded={expanded} onPress={() => onExpand(key)} />
                    )}
                  </View>
                </View>
                {expanded && (
                  <View style={historyStyles.devices}>
                    {groupPushDeviceResults(recipient.deliveries).map((delivery, deviceIndex) => (
                      <View key={deviceIndex} style={styles.row}>
                        <Text style={historyStyles.deviceName}>
                          {delivery.platform === "ios" ? "iOS" : delivery.platform === "android" ? "Android" : "기기"}
                          {delivery.provider === "fcm" ? " · FCM" : delivery.provider === "expo" ? " · Expo" : ""}
                        </Text>
                        <PushResultBadge status={delivery.status} />
                        {!!delivery.error_code && <Text style={styles.muted}>{pushReasonLabel(delivery.error_code)}</Text>}
                        <Text style={styles.muted}>{delivery.count}대</Text>
                        {!!delivery.checked_at && <Text style={styles.muted}>확인 {formatDate(delivery.checked_at)}</Text>}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      ) : <Text style={styles.muted}>표시할 수신자가 없습니다.</Text>}
    </View>
  );
}

export function PushHistoryDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [expandedRecipient, setExpandedRecipient] = useState<string | number>();
  const [messageOpen, setMessageOpen] = useState(false);
  const history = useQuery({
    queryKey: ["admin-push-history-detail", id, page],
    queryFn: () => adminApi.getPushHistoryDetail(id, { recipient_page: page, recipient_size: 50 }),
  });
  const row = history.data?.data;
  const postId = row?.post_id;
  const reason = row ? pushDispatchReasonLabel(row.reason, row.counts.recipients) : null;
  const refreshResults = async () => {
    await history.refetch();
    await queryClient.invalidateQueries({ queryKey: ["admin-push-history"] });
  };

  return (
    <Modal visible transparent accessibilityLabel={`발송 상세 #${id}`} onRequestClose={onClose}>
      <View style={historyStyles.backdrop}>
        <Pressable accessible={false} focusable={false} aria-hidden style={historyStyles.backdropDismiss} onPress={onClose} />
        <View accessibilityViewIsModal style={historyStyles.drawer}>
          <View style={historyStyles.drawerHeader}>
            <Text style={styles.label}>발송 상세 #{id}</Text>
            <View style={styles.row}>
              <ActionButton label="결과 새로고침" icon="refresh-outline" tone="outline" disabled={history.isFetching} onPress={() => void refreshResults()} />
              <ActionButton label="닫기" tone="outline" onPress={onClose} />
            </View>
          </View>
          <ScrollView style={historyStyles.drawerScroll} contentContainerStyle={historyStyles.drawerContent}>
            {history.isPending && <ActivityIndicator accessibilityLabel="발송 상세 조회 중" />}
            {history.isError && <Text accessibilityRole="alert">발송 상세를 불러오지 못했습니다.</Text>}
            {row && (
              <>
                <View style={historyStyles.titleBlock}>
                  <View style={styles.row}>
                    <Text accessibilityRole="header" style={historyStyles.dispatchTitle}>{historyTitle(row)}</Text>
                    <PushResultBadge status={row.status} />
                  </View>
                  <Text style={styles.muted}>{pushSender(row)} · 요청 {formatDate(row.created_at)}</Text>
                  {reason && <Text style={styles.muted}>{reason}</Text>}
                </View>
                <PushHistoryTotals counts={row.counts} />
                <View style={historyStyles.messageSection}>
                  <View style={styles.row}>
                    <PushHistoryDisclosure label="알림 내용" accessibilityLabel="알림 내용" expanded={messageOpen}
                      onPress={() => setMessageOpen((open) => !open)} />
                    {postId != null && (
                      <ActionButton label="접수 건 열기" tone="outline" onPress={() => {
                        onClose();
                        router.push(adminPostPath("detail", postId) as never);
                      }} />
                    )}
                  </View>
                  {messageOpen && (
                    <View style={historyStyles.messageBody}>
                      {row.title && row.title !== historyTitle(row) && <Text style={styles.label}>{row.title}</Text>}
                      <Text>{row.body}</Text>
                    </View>
                  )}
                </View>
                <View style={styles.group}>
                  <PushRecipientResults row={row} expandedRecipient={expandedRecipient}
                    onExpand={(key) => setExpandedRecipient((current) => current === key ? undefined : key)} />
                  <PushPager page={page} total={row.recipient_pagination?.total_pages ?? 1} busy={history.isFetching}
                    onChange={(next) => { setPage(next); setExpandedRecipient(undefined); }} />
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const events = [
  [undefined, "전체 유형"], ["intake", "신규 접수 전체"], ["mutual_aid_intake", "상조회 접수"], ["suggestion_intake", "건의 접수"],
  ["mutual_aid_result", "상조회 결과"], ["suggestion_result", "건의 답변"], ["manual", "단체 발송"],
] as const;
const statuses: readonly AdminPushStatus[] = ["pending", "accepted", "delivered", "partial", "failed", "skipped", "unknown"];

export default function AdminPushHistory({ initialEventType = "intake" }: { initialEventType?: "all" | "intake" }) {
  const [page, setPage] = useState(1);
  const [eventType, setEventType] = useState<AdminPushHistoryFilter["event_type"]>(initialEventType === "all" ? undefined : initialEventType);
  const [status, setStatus] = useState<AdminPushStatus>();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [postId, setPostId] = useState<number>();
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [dates, setDates] = useState<Pick<AdminPushHistoryFilter, "from_date" | "to_date">>({});
  const [filterError, setFilterError] = useState("");
  const [selected, setSelected] = useState<number>();
  const filters: AdminPushHistoryFilter = { page, size: 20, event_type: eventType, status, post_id: postId, ...dates };
  const history = useQuery({
    queryKey: ["admin-push-history", filters],
    queryFn: () => adminApi.getPushHistory(filters),
  });
  const rows = history.data?.data ?? [];
  const detailFilterCount = [postId, dates.from_date, dates.to_date].filter(Boolean).length;
  const applyFilters = () => {
    const range = preparePushDateRange(fromDate, toDate);
    if (!range) {
      setFilterError("기간을 YYYY-MM-DD 형식으로 입력하고 시작일과 종료일을 확인해 주세요.");
      return;
    }
    setFilterError("");
    setDates(range);
    const id = Number(search);
    setPostId(Number.isSafeInteger(id) && id > 0 ? id : undefined);
    setPage(1);
    setSelected(undefined);
  };
  const resetDetailFilters = () => {
    setSearch("");
    setPostId(undefined);
    setFromDate("");
    setToDate("");
    setDates({});
    setFilterError("");
    setPage(1);
    setSelected(undefined);
  };

  return (
    <View style={styles.group}>
      <View style={[styles.row, historyStyles.filterRow]}>
        <label style={filterLabelStyle}>
          발송 유형
          <select style={filterSelectStyle} value={eventType ?? ""} onChange={(event) => {
            const next = events.find(([value]) => (value ?? "") === event.target.value)?.[0];
            setEventType(next);
            setPage(1);
            setSelected(undefined);
            if (next === "manual") { setSearch(""); setPostId(undefined); }
          }}>
            {events.map(([value, label]) => <option key={value ?? "all"} value={value ?? ""}>{label}</option>)}
          </select>
        </label>
        <label style={filterLabelStyle}>
          발송 결과
          <select style={filterSelectStyle} value={status ?? ""} onChange={(event) => {
            setStatus(statuses.find((value) => value === event.target.value));
            setPage(1);
            setSelected(undefined);
          }}>
            <option value="">모든 결과</option>
            {statuses.map((value) => <option key={value} value={value}>{pushStatusLabel(value)}</option>)}
          </select>
        </label>
        <View>
          <PushHistoryDisclosure label={detailFilterCount ? `상세 필터 (${detailFilterCount})` : "상세 필터"} accessibilityLabel="상세 필터"
            expanded={filtersOpen} onPress={() => setFiltersOpen((open) => !open)} />
        </View>
        <ActionButton label="목록 새로고침" icon="refresh-outline" tone="outline" disabled={history.isFetching} onPress={() => void history.refetch()} />
        <Text style={[styles.muted, historyStyles.filterCount]}>총 {history.data?.pagination?.total ?? rows.length}건</Text>
      </View>
      {filtersOpen && (
        <View style={historyStyles.detailFilters}>
          <View style={styles.row}>
            {eventType !== "manual" && (
              <TextInput accessibilityLabel="접수 번호" value={search} keyboardType="numeric" placeholder="접수 번호"
                style={[styles.input, { minWidth: 140 }]} onChangeText={(value) => setSearch(value.replace(/\D/g, "").slice(0, 12))}
                onSubmitEditing={applyFilters} />
            )}
            <TextInput accessibilityLabel="발송 시작일, 한국 시간" value={fromDate} maxLength={10} placeholder="시작일 YYYY-MM-DD"
              style={[styles.input, { minWidth: 160 }]} onChangeText={setFromDate} onSubmitEditing={applyFilters} />
            <TextInput accessibilityLabel="발송 종료일, 한국 시간" value={toDate} maxLength={10} placeholder="종료일 YYYY-MM-DD"
              style={[styles.input, { minWidth: 160 }]} onChangeText={setToDate} onSubmitEditing={applyFilters} />
            <ActionButton label="필터 적용" tone="outline" onPress={applyFilters} />
            {detailFilterCount > 0 && <ActionButton label="상세 조건 초기화" tone="muted" onPress={resetDetailFilters} />}
          </View>
          {!!filterError && <Text accessibilityRole="alert">{filterError}</Text>}
        </View>
      )}
      {history.isPending && <ActivityIndicator accessibilityLabel="앱 푸시 이력 조회 중" />}
      {history.isError && <Text accessibilityRole="alert">앱 푸시 이력을 불러오지 못했습니다.</Text>}
      {selected !== undefined && <PushHistoryDetail key={selected} id={selected} onClose={() => setSelected(undefined)} />}
      <AdminTable
        columns={columns}
        rows={rows.map((row) => ({
          key: row.id,
          cells: [
            <View key="event" style={{ gap: 4 }}>
              <Text style={styles.label}>{historyTitle(row)}</Text>
              {row.post_id != null && <Text style={styles.muted}>접수 #{row.post_id}</Text>}
            </View>,
            <View key="result" style={{ gap: 5 }}>
              <PushResultBadge status={row.status} />
              <Text style={styles.muted}>대상 {row.counts.recipients}명</Text>
            </View>,
            <Text key="actor">{pushSender(row)}</Text>,
            <Text key="date" style={styles.muted}>{formatDate(row.created_at)}</Text>,
            <ActionButton key="show" label={`#${row.id} 상세`} tone="outline" onPress={() => setSelected(row.id)} />,
          ],
        }))}
        emptyContent={history.isSuccess ? <Text style={styles.muted}>표시할 앱 푸시 기록이 없습니다.</Text> : undefined}
      />
      <PushPager page={page} total={history.data?.pagination?.total_pages ?? 1} busy={history.isFetching} onChange={setPage} />
    </View>
  );
}

const filterLabelStyle = { display: "grid", gap: 5, color: COLORS.muted, fontSize: 12 } as const;
const filterSelectStyle = {
  fontFamily: "inherit", fontSize: 13, color: COLORS.text, background: COLORS.surface, cursor: "pointer",
  border: `1px solid ${COLORS.border}`, borderRadius: 8, minHeight: 40, minWidth: 150, padding: "0 10px",
} as const;

const historyStyles = StyleSheet.create({
  backdrop: { flex: 1, flexDirection: "row", justifyContent: "flex-end", backgroundColor: "rgba(17, 24, 39, 0.24)" },
  backdropDismiss: { flex: 1 },
  drawer: { width: 744, maxWidth: "100%", backgroundColor: COLORS.surface, borderLeftWidth: 1, borderColor: COLORS.border },
  drawerHeader: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
    gap: 8, paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderColor: COLORS.border,
  },
  drawerScroll: { flex: 1, minHeight: 0 },
  drawerContent: { padding: 20, gap: 20 },
  detailHeader: { justifyContent: "space-between" },
  titleBlock: { gap: 7 },
  dispatchTitle: { color: COLORS.text, fontSize: 23, fontWeight: "700", flexShrink: 1 },
  summary: { padding: 16, gap: 14, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surfaceAlt },
  distribution: { height: 9, flexDirection: "row", gap: 2, overflow: "hidden", borderRadius: 5 },
  totals: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  total: { flexBasis: 92, flexGrow: 1, gap: 4 },
  metricLabel: { flexDirection: "row", gap: 5, alignItems: "center" },
  metricDot: { width: 7, height: 7, borderRadius: 4 },
  totalValue: { color: COLORS.text, fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  summaryHint: { color: COLORS.muted, fontSize: 12, lineHeight: 18 },
  messageSection: { gap: 8 },
  messageBody: { gap: 6, backgroundColor: COLORS.surfaceAlt, padding: 12, borderRadius: 8 },
  recipients: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, overflow: "hidden" },
  recipientHeader: { paddingHorizontal: 12, backgroundColor: COLORS.surfaceAlt },
  columnLabel: { color: COLORS.muted, fontSize: 12, fontWeight: "600" },
  recipient: { paddingHorizontal: 12, paddingVertical: 8 },
  recipientDivider: { borderTopWidth: 1, borderColor: COLORS.border },
  recipientRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, minHeight: 38 },
  recipientName: { flex: 1, minWidth: 96 },
  recipientStatus: { minWidth: 108 },
  recipientReason: { flex: 2, minWidth: 132 },
  recipientActions: { width: 104 },
  devices: { gap: 6, padding: 10, marginTop: 6, borderRadius: 8, backgroundColor: COLORS.surfaceAlt },
  deviceName: { color: COLORS.text, minWidth: 92 },
  disclosure: {
    alignSelf: "flex-start", flexDirection: "row", alignItems: "center", minHeight: 40, gap: 6, paddingHorizontal: 10,
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8,
  },
  filterRow: { alignItems: "flex-end" },
  filterCount: { marginLeft: "auto", paddingBottom: 11 },
  detailFilters: { gap: 8, padding: 10, backgroundColor: COLORS.surfaceAlt, borderRadius: 8 },
});
