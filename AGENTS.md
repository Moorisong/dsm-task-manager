# DSM 프로젝트 에이전트 진입점

- 작업 전 `docs/.antigravity/rules/AGENT.md`와 해당 중앙 규칙을 조회한다. 심볼릭 링크 또는 필수 문서가 없으면 중단하고 보고한다.
- [프로젝트 문서 진입점](project_docs/dsm-task-manager/README.md)을 읽고 관련 기능 명세와 [확정 테스트 명세](project_docs/dsm-task-manager/ai_docs/testing/test-spec.md)를 반드시 조회한다.
- 기존 테스트 탐색, 승인 범위, 회귀 검증 및 3-Way 동기화는 중앙 규칙과 프로젝트 README를 따른다.
- Antigravity에서 이 파일의 자동 로드 여부는 로컬 활성 규칙으로 확인한다. 자동 로드가 보장되지 않으면 작업 시작 시 명시적으로 읽는다. 중앙 규칙 파일은 수정하지 않는다.
