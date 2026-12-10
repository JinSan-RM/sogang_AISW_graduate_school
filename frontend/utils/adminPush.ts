import type { AdminPushHistoryDetail, AdminPushHistoryEvent, AdminPushManualRequest, AdminPushPolicy, AdminPushPolicyInput } from "../types";

export const PUSH_TITLE_MAX = 80;
export const PUSH_BODY_MAX = 240;
export const PUSH_SELECTED_MAX = 500;

export const PUSH_EVENT_LABELS: Record<AdminPushHistoryEvent, string> = {
  mutual_aid_intake: "상조회 신청 접수",
  suggestion_intake: "건의사항 접수",
  mutual_aid_result: "상조회 처리 결과",
  suggestion_result: "건의사항 답변",
  manual: "단체 발송",
};

const statusLabels: Record<string, string> = {
  pending: "처리 중",
  queued: "발송 대기",
  sending: "발송 중",
  sent: "Expo 접수",
  accepted: "FCM 접수",
  delivered: "푸시 서비스 전달",
  partial: "결과 혼재",
  failed: "실패",
  unknown: "결과 미확인",
  skipped: "미발송",
};

const reasonLabels: Record<string, string> = {
  policy_disabled: "발송 정책 꺼짐",
  policy_changed: "발송 정책 변경",
  no_recipients: "발송 대상 없음",
  no_device: "등록된 푸시 기기 없음",
  provider_disabled: "서버에서 해당 푸시 발송이 꺼져 있음",
  ineligible: "발송 대상에서 제외됨",
  opted_out: "회원이 해당 알림을 꺼 둠",
  case_unavailable: "접수 건을 확인할 수 없음",
  provider_setup_required: "서버의 푸시 서비스 설정 확인 필요",
  fcm_sender_mismatch: "Firebase 프로젝트 불일치",
  outcome_unknown: "발송 결과 확인 필요",
  receipt_unavailable: "Expo 결과 조회 불가",
  device_not_registered: "기기 등록 정보가 유효하지 않음",
  message_too_big: "메시지 크기 초과",
  provider_rate_limit: "발송 요청 제한 초과",
  provider_rejected: "푸시 서비스에서 거절됨",
  provider_error: "푸시 서비스 오류",
  superseded: "이후 처리 결과로 대체됨",
};

export function pushPolicyInput(policy: AdminPushPolicy): AdminPushPolicyInput {
  return {
    enabled: policy.enabled,
    audience: policy.audience,
    recipient_ids: policy.recipient_ids ?? policy.admin_ids ?? [],
    revision: policy.revision,
  };
}

export function isExplicitPushAudience(audience: AdminPushPolicyInput["audience"]) {
  return audience === "selected_admins" || audience === "selected_members";
}

export function appendPushPolicyRecipient(form: AdminPushPolicyInput, id: number): AdminPushPolicyInput | null {
  if (form.audience === "author" || !Number.isSafeInteger(id) || id <= 0) return null;
  const currentIds = isExplicitPushAudience(form.audience) ? form.recipient_ids : [];
  if (currentIds.includes(id) || currentIds.length >= PUSH_SELECTED_MAX) return null;
  return { ...form, audience: "selected_members", recipient_ids: [...currentIds, id] };
}

export function pushRecipientLabel(event: AdminPushHistoryEvent, nickname: string | null, username: string | null) {
  if (event === "suggestion_result") return "익명 제출자";
  return nickname || username || "계정 정보 없음";
}

export function pushStatusLabel(status: string) {
  return statusLabels[status] ?? "상태 확인 필요";
}

export function pushReasonLabel(reason: string | null) {
  return reason ? reasonLabels[reason] ?? "상세 결과 확인 필요" : null;
}

export function pushDispatchReasonLabel(reason: string | null, recipientCount: number) {
  if (reason === "no_recipients" && recipientCount > 0) return null;
  return pushReasonLabel(reason);
}

type PushDeviceResult = AdminPushHistoryDetail["recipients"][number]["deliveries"][number];

export function pushHistoryBreakdown(counts: AdminPushHistoryDetail["counts"]) {
  const outcomes = [
    ["delivered", "서비스 전달"], ["accepted", "FCM 접수"], ["partial", "결과 혼재"], ["failed", "실패"],
    ["skipped", "미발송"], ["pending", "처리 중"], ["unknown", "결과 미확인"], ["removed", "삭제된 계정"],
  ] as const;
  return outcomes.map(([status, label]) => ({ status, label, count: counts[status] ?? 0 }))
    .filter(({ status, count }) => status === "delivered" || count > 0);
}

export function pushRecipientIssue(reason: string | null, deliveries: readonly Pick<PushDeviceResult, "error_code">[]) {
  if (reason) return pushReasonLabel(reason);
  const issues = [...new Set(deliveries.flatMap(({ error_code }) => error_code ? [error_code] : []))];
  if (issues.length === 0) return null;
  return `${pushReasonLabel(issues[0])}${issues.length > 1 ? ` 외 ${issues.length - 1}개` : ""}`;
}

export function groupPushDeviceResults(deliveries: readonly PushDeviceResult[]) {
  const groups = new Map<string, PushDeviceResult & { count: number }>();
  for (const delivery of deliveries) {
    const key = JSON.stringify([delivery.platform, delivery.provider, delivery.status, delivery.error_code, delivery.checked_at]);
    const previous = groups.get(key);
    if (previous) {
      previous.count += 1;
    } else {
      groups.set(key, { ...delivery, count: 1 });
    }
  }
  return [...groups.values()];
}

export function prepareManualPush(title: string, body: string, audience: AdminPushManualRequest["audience"], recipients: number[]) {
  const messageTitle = title.trim();
  const messageBody = body.trim();
  const userIds = audience === "selected" ? [...new Set(recipients)].sort((left, right) => left - right) : [];
  if (!messageTitle || !messageBody || [...messageTitle].length > PUSH_TITLE_MAX || [...messageBody].length > PUSH_BODY_MAX) return null;
  if (audience === "selected" && (userIds.length === 0 || userIds.length > PUSH_SELECTED_MAX)) return null;
  return { title: messageTitle, body: messageBody, audience, user_ids: userIds };
}

export function manualPushDraftKey(input: Omit<AdminPushManualRequest, "request_id">) {
  return JSON.stringify([input.title, input.body, input.audience, input.user_ids]);
}

export function preparePushDateRange(start: string, end: string) {
  const from_date = start.trim() || undefined;
  const to_date = end.trim() || undefined;
  const valid = (value: string | undefined) => {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!valid(from_date) || !valid(to_date) || (from_date && to_date && from_date > to_date)) return null;
  return { from_date, to_date };
}

export function createPushRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
