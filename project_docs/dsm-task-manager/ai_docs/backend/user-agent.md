# User (담당자 목록·현재 사용자) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-backend.md §3](../../human_docs/backend/dsm-task-manager-backend.md))
- 사용자 모듈 책임: 담당자 목록 및 현재 사용자 정보 제공.
- `GET /api/users` — 인증 필요(관리자·일반 사용자 모두), 입력 없음, `200 {users: UserSummary[]}`.
- `UserSummary = { id, displayName }`, 정렬 `displayName` → `id` 오름차순, 페이지네이션 없음.
- 보호 API는 서버에서 현재 사용자 및 역할을 DB에서 조회한다(JWT의 역할 값을 신뢰하지 않음).
- 비밀번호 해시는 어떤 응답에도 포함하지 않는다.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
담당자 선택 목록과, 모든 보호 API가 사용하는 **현재 사용자 조회 공개 인터페이스** `getCurrentUser()`를 제공한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/api/users/route.ts            # GET → withApiHandler({ access: 'user', mutation: false, action: 'LIST_USERS' })
src/server/users/
├── current-user.ts                   # getCurrentUser(request?: Request): Promise<CurrentUser | null>
└── user.service.ts                   # USER_SUMMARY_SELECT, USER_SUMMARY_ORDER_BY, listUsers(): Promise<UserSummary[]>, userExists(id): Promise<boolean>
```

### 🛠️ 개발 단계
1. **current-user.ts:** `auth()`로 세션 획득(`auth()` 예외 시 `request` 쿠키를 전달해 `/api/auth/session`(`handlers.GET`)으로 폴백 조회) → `session.user.id` 없음 → `null`. 있으면 `prisma.user.findUnique({ where: { id }, select: { id, displayName, role } })`. 사용자가 삭제·부재면 `null`(→ 401). 반환 타입 `CurrentUser = { id: string; displayName: string; role: 'ADMIN' | 'USER' }`.
2. **user.service.ts:**
   - `listUsers()`: `select: { id, displayName }`, `orderBy: [{ displayName: 'asc' }, { id: 'asc' }]`. 역할 필터 없음(기획상 전체 사용자).
   - `userExists(id)`: 담당자 검증용(task-command, task-query 필터 검증에서 사용).
3. **route.ts:** `jsonOk({ users })`. 입력 없는 GET이며 쿼리 파라미터를 사용하지 않는다.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Next.js Route Handler + Prisma 전용. 회원 관리·프로필 API 추가 금지(기획 제외 범위).
- **[하드코딩 금지]:** 정렬 키·select 필드는 상수 객체로 정의해 재사용.
- `select`로 필요한 필드만 조회하여 `passwordHash`가 메모리 객체에도 실리지 않게 한다.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **I02:** 미인증 `GET /api/users` 401, 관리자·일반 사용자 모두 200.
- **I04(공유):** 응답이 `{id, displayName}`만 포함(해시·username·role 미포함), `displayName`→`id` 정렬, 업무 없는 사용자 D 포함.
- **I13:** 세션의 사용자가 DB에서 사라진 경우 401, JWT에 위조된 `role: 'ADMIN'`이 있어도 DB 역할(USER)로 판단.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.
