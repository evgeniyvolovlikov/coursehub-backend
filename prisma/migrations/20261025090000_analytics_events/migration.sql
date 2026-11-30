-- Своя аналитика (этап 14): сырые события без cookie, IP и User-Agent.
-- Посетитель — суточный HMAC-хэш (visitorHash), по нему считаются уникальные за день.
-- Хранение 180 дней: удаляет AnalyticsCleanupService. Админы и боты не пишутся.
-- userId и lessonId без внешних ключей: события — история за ограниченный срок,
-- они не мешают удалять пользователей и уроки.

CREATE TYPE "AnalyticsEventName" AS ENUM (
  'PAGE_VIEW', 'LESSON_OPEN', 'VIDEO_START', 'VIDEO_COMPLETE', 'CERTIFICATE_DOWNLOAD', 'SHARE'
);

CREATE TABLE "analytics_events" (
  "id" BIGSERIAL NOT NULL,
  "name" "AnalyticsEventName" NOT NULL,
  "path" TEXT NOT NULL,
  "lessonId" TEXT,
  "userId" TEXT,
  "visitorHash" TEXT NOT NULL,
  "referrerHost" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id"),
  -- Те же границы, что ANALYTICS_RULE в домене
  CONSTRAINT "analytics_events_path_check"
    CHECK (char_length("path") BETWEEN 1 AND 200 AND left("path", 1) = '/'),
  CONSTRAINT "analytics_events_visitorHash_check" CHECK ("visitorHash" ~ '^[0-9a-f]{16}$'),
  CONSTRAINT "analytics_events_referrerHost_check"
    CHECK ("referrerHost" IS NULL OR char_length("referrerHost") BETWEEN 1 AND 100)
);

-- Диапазон дат дашборда и очистка старых событий
CREATE INDEX "analytics_events_createdAt_idx" ON "analytics_events"("createdAt");
-- Трафик и воронка по типу события
CREATE INDEX "analytics_events_name_createdAt_idx" ON "analytics_events"("name", "createdAt");
-- Топ уроков (JOIN с lessons)
CREATE INDEX "analytics_events_lessonId_idx" ON "analytics_events"("lessonId");
