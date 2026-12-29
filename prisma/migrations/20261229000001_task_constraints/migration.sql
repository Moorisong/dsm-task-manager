-- 상태별 시작/완료 시각 정합성 및 version 비음수 CHECK 제약
ALTER TABLE "Task" ADD CONSTRAINT "Task_status_timestamps_check" CHECK (
  ("status" = 'PENDING'     AND "startedAt" IS NULL     AND "completedAt" IS NULL) OR
  ("status" = 'IN_PROGRESS' AND "startedAt" IS NOT NULL AND "completedAt" IS NULL) OR
  ("status" = 'COMPLETED'   AND "startedAt" IS NOT NULL AND "completedAt" IS NOT NULL
                            AND "completedAt" >= "startedAt")
);

ALTER TABLE "Task" ADD CONSTRAINT "Task_version_nonnegative_check" CHECK ("version" >= 0);
