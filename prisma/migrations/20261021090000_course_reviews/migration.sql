-- Отзывы о курсе (этап 12): оценка 1–5 и необязательный текст, один отзыв на
-- пользователя и курс. Публикуются сразу; админ может скрыть (HIDDEN) и вернуть.
-- Сводку (средняя, распределение) считает запрос GROUP BY по индексу — денормализованных
-- счётчиков и триггеров здесь нет: отзывов на порядки меньше, чем просмотров.

CREATE TYPE "ReviewStatus" AS ENUM ('PUBLISHED', 'HIDDEN');

CREATE TABLE "course_reviews" (
  "id" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "rating" INTEGER NOT NULL,
  "body" TEXT NOT NULL DEFAULT '',
  "status" "ReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
  "editedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "course_reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "course_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
  -- Текст уже нормализован доменом: без пробелов по краям, до 2000 символов ('' — только оценка)
  CONSTRAINT "course_reviews_body_check" CHECK (
    char_length("body") <= 2000 AND "body" = btrim("body")
  )
);

-- Один отзыв на пользователя и курс; индекс же обслуживает «мой отзыв»
CREATE UNIQUE INDEX "course_reviews_courseId_authorId_key"
  ON "course_reviews"("courseId", "authorId");
-- Лента (новые сверху) и сводка по оценкам — только опубликованные
CREATE INDEX "course_reviews_courseId_status_createdAt_idx"
  ON "course_reviews"("courseId", "status", "createdAt" DESC);
CREATE INDEX "course_reviews_courseId_status_rating_idx"
  ON "course_reviews"("courseId", "status", "rating");
-- FK-каскад при удалении пользователя
CREATE INDEX "course_reviews_authorId_idx" ON "course_reviews"("authorId");

ALTER TABLE "course_reviews" ADD CONSTRAINT "course_reviews_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "course_reviews" ADD CONSTRAINT "course_reviews_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
