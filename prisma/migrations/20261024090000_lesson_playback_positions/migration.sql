-- «Продолжить с места» (этап 14): последняя позиция видео пользователя в уроке.
-- Одна строка на (пользователь, урок), upsert при каждом сохранении (раз в ~15 с).
-- «Продолжить курс» берёт самую свежую строку по updatedAt среди уроков курса.

CREATE TABLE "lesson_playback_positions" (
  "userId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "positionSeconds" INTEGER NOT NULL,
  "durationSeconds" INTEGER,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "lesson_playback_positions_pkey" PRIMARY KEY ("userId", "lessonId"),
  -- Сутки — та же граница, что PLAYBACK_RULE.MAX_SECONDS в домене
  CONSTRAINT "lesson_playback_positions_position_check"
    CHECK ("positionSeconds" BETWEEN 0 AND 86400),
  CONSTRAINT "lesson_playback_positions_duration_check"
    CHECK ("durationSeconds" IS NULL OR "durationSeconds" BETWEEN 1 AND 86400),
  CONSTRAINT "lesson_playback_positions_position_in_duration_check"
    CHECK ("durationSeconds" IS NULL OR "positionSeconds" <= "durationSeconds")
);

-- Самая свежая позиция пользователя (продолжить курс)
CREATE INDEX "lesson_playback_positions_userId_updatedAt_idx"
  ON "lesson_playback_positions"("userId", "updatedAt" DESC);
-- FK-каскад при удалении урока
CREATE INDEX "lesson_playback_positions_lessonId_idx" ON "lesson_playback_positions"("lessonId");

ALTER TABLE "lesson_playback_positions" ADD CONSTRAINT "lesson_playback_positions_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_playback_positions" ADD CONSTRAINT "lesson_playback_positions_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
