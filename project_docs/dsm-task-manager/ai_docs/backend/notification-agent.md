# Notification (Discord Webhook 완료 알림) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-backend.md §7](../../human_docs/backend/dsm-task-manager-backend.md), [dsm-task-manager-api.md §5.4](../../human_docs/backend/dsm-task-manager-api.md))
- 대상: 디자인팀 **공용 Discord 채널 1개** 고정(DM 제외). 웹훅 URL은 서버 환경변수 `DISCORD_WEBHOOK_URL`.
- Discord 계정·Bot·OAuth·연동 설정 페이지 없음. 채널 변경 = 환경변수 교체 + 앱 재시작(인수인계 문서 절차).
- 웹훅 URL은 프론트엔드·Git·로그에 노출 금지.
- DB 커밋 후 **업무명·담당자·완료 시각 (KST)·소요 시간만** Discord Embed 형식으로 전송. 메모·비밀정보 제외. **멘션 자동 해석 비활성화.**
- 3초 타임아웃, 자동 재시도 없음. 실패 시 업무 완료 유지, `notification='failed'`, 비밀정보 제외 오류 기록.
- 알림 이력 테이블·메시지 큐 없음. 서버 중단 시 알림 누락 가능성은 인수인계 문서에 기록.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
외부 연동을 핵심 업무 로직에서 분리하여, 알림 실패가 업무 저장에 절대 전파되지 않는 교체 가능한 단일 모듈을 제공한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/server/notifications/
├── notification.constants.ts   # DISCORD_TIMEOUT_MS=3000, NOTIFY_ACTION, DISCORD_SENDER_USERNAME, DISCORD_COMPLETED_COLOR, NOTIFY_ERROR_CODE, NOTIFICATION_MESSAGE_LABEL
├── completion-message.ts       # buildCompletionMessage(payload) — 순수 함수 (Discord Embed + escapeDiscordMarkdown)
└── discord-notifier.ts         # notificationTransport, notifyTaskCompleted(payload, deps?) : Promise<'sent' | 'failed'>
```

### 🛠️ 개발 단계
1. **payload 타입:** `{ taskId: string; title: string; assigneeName: string; completedAt: string; elapsedSeconds: number }` — memo 필드를 **타입에 두지 않음**(실수 전송 차단).
2. **buildCompletionMessage:** `src/shared/time/format.ts`의 `formatKstDateTime`, `formatElapsed` 사용. 사용자 입력(`title`, `assigneeName`)은 `escapeDiscordMarkdown`으로 이스케이프한다.
```json
{
  "username": "DSM Task Manager",
  "embeds": [{
    "title": "✅ 업무 완료 알림",
    "description": "**업무명**\n{title}\n\n**담당자**\n{assigneeName}\n\n**완료 시각 (KST)**\n{KST}\n\n**소요 시간**\n{formatElapsed}",
    "color": 2336089
  }],
  "allowed_mentions": { "parse": [] }
}
```
3. **notifyTaskCompleted:**
   - `deps = { fetchImpl?, webhookUrl?, requestId? }` 주입 가능(미지정 시 `notificationTransport.fetch`, `getEnv().DISCORD_WEBHOOK_URL`, `crypto.randomUUID()` 사용).
   - URL 미설정 → 로그 `DISCORD_NOT_CONFIGURED` 후 `'failed'`.
   - `fetchImpl(url, { method:'POST', headers:{'Content-Type':'application/json'}, body, signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS) })`.
   - `res.ok` → `'sent'`. 비 2xx → `DISCORD_HTTP_ERROR`, 타임아웃(`TimeoutError`/`AbortError`) → `DISCORD_TIMEOUT`, 기타 → `DISCORD_NETWORK_ERROR` 로그 후 `'failed'`.
   - 로그는 `{ level:'error', requestId, action:'NOTIFY_TASK_COMPLETED', taskId, code }` JSON만 `console.error`로 기록. URL·응답 본문·에러 원문 기록 금지.
   - **예외를 밖으로 던지지 않음**, 재시도 없음.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Discord Webhook HTTP POST 전용. discord.js·Bot·OAuth·알림 이력 테이블 도입 금지.
- **[하드코딩 금지]:** 타임아웃·오류 코드·메시지 라벨은 상수. 웹훅 URL은 env만.
- 호출 측(task-status)은 커밋 이후에만 호출하며 결과로 업무 상태를 되돌리지 않는다.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **I10 알림:** 완료 커밋 이후 정확히 1회 전송, 중복 완료 시 추가 발송 없음, 본문에 `allowed_mentions.parse=[]` 포함·`@everyone` 업무명이 멘션으로 해석되지 않음, 메모 미포함, HTTP 500 응답·3초 타임아웃(가상 지연) 시 업무 완료 유지 + `notification='failed'`, 자동 재시도 없음(fetch 호출 1회), 로그에 웹훅 URL 미포함.
- **U05(buildCompletionMessage):** 업무명·담당자·KST 완료 시각·경과 시간만 포함.
- **M02(수동):** 실제 테스트 채널에서 알림 내용·중복 방지·웹훅 교체 절차 확인.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

