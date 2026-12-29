# DSM 프로젝트 에이전트 진입점

- 개발 작업(기획·설계·구현·수정·리팩토링·테스트·개발 문서 작성) 시작 전 GitHub MCP로 `Moorisong/central-docs` 저장소의 `main` 브랜치에서 `docs/.antigravity/rules/AGENT.md` 최신 내용을 조회하고, 해당 문서가 지정하는 공통 및 작업 유형별 규칙을 적용한다.
- 로컬 환경에서는 기존 `docs`, `.antigravity` 심볼릭 링크를 활용하되, 중앙 저장소의 최신 규칙과 일치하는지 확인한다. 링크가 없거나 오래된 원격·로컬 환경에서는 GitHub MCP로 최신 중앙 문서를 직접 조회한다. 필수 중앙 규칙 또는 프로젝트 명세를 확인할 수 없으면 작업을 중단하고 사용자에게 보고한다.
- [프로젝트 문서 진입점](project_docs/dsm-task-manager/README.md)을 읽고, 관련 기능 명세와 [확정 테스트 명세](project_docs/dsm-task-manager/ai_docs/testing/test-spec.md)를 조회한다.
- 세부 개발·테스트·완료 규칙은 중앙 컨벤션과 프로젝트 문서에 위임한다. 중앙 규칙과 기존 심볼릭 링크를 임의로 수정하지 않는다.
