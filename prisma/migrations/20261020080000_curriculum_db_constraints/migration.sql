-- Ограничения БД для связи «Статья → Урок → Модуль», которые Prisma не умеет описать в
-- schema.prisma: CHECK и EXCLUDE. Таблицы, колонки и уникальные индексы этапа 2 уже есть
-- в базовой миграции 20261018223636_ngalg_1 (сгенерирована Prisma из схемы), а эти
-- ограничения туда не попали — без них база допускает код «Гл-» без номера и
-- пересекающиеся диапазоны модулей.
--
-- Миграция идемпотентна: на базе, где ограничения уже есть, она ничего не меняет.
-- Перед добавлением проверяет данные и падает с понятным списком нарушений.

-- ---------------------------------------------------------------------------
-- 0. Предпроверка данных
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  bad_codes TEXT;
  bad_ranges TEXT;
  range_overlaps TEXT;
BEGIN
  SELECT string_agg(format('%s (kind=%s, kindNumber=%s)', "slug", "kind", "kindNumber"), '; ')
    INTO bad_codes
    FROM "articles"
   WHERE ("kind" IS NULL) <> ("kindNumber" IS NULL)
      OR ("kindNumber" IS NOT NULL AND "kindNumber" NOT BETWEEN 1 AND 99);

  SELECT string_agg(format('%s (%s–%s)', "slug", "lessonFrom", "lessonTo"), '; ')
    INTO bad_ranges
    FROM "course_sections"
   WHERE ("lessonFrom" IS NULL) <> ("lessonTo" IS NULL)
      OR ("lessonFrom" IS NOT NULL AND ("lessonFrom" < 1 OR "lessonFrom" > "lessonTo"));

  SELECT string_agg(format('%s и %s', a."slug", b."slug"), '; ')
    INTO range_overlaps
    FROM "course_sections" a
    JOIN "course_sections" b
      ON a."courseId" = b."courseId" AND a."id" < b."id"
     AND a."lessonFrom" IS NOT NULL AND b."lessonFrom" IS NOT NULL
     AND int4range(a."lessonFrom", a."lessonTo", '[]') && int4range(b."lessonFrom", b."lessonTo", '[]');

  IF bad_codes IS NOT NULL OR bad_ranges IS NOT NULL OR range_overlaps IS NOT NULL THEN
    RAISE EXCEPTION 'Данные нарушают правила силлабуса. Коды статей: %. Диапазоны: %. Пересечения: %.',
      coalesce(bad_codes, 'ok'), coalesce(bad_ranges, 'ok'), coalesce(range_overlaps, 'ok')
      USING HINT = 'Исправьте данные (pnpm db:seed:check покажет расхождения) и повторите миграцию';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 1. Код статьи: задан целиком или отсутствует; номер 1..99
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'articles_code_check') THEN
    ALTER TABLE "articles"
      ADD CONSTRAINT "articles_code_check" CHECK (
        ("kind" IS NULL) = ("kindNumber" IS NULL)
        AND ("kindNumber" IS NULL OR "kindNumber" BETWEEN 1 AND 99)
      );
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 2. Диапазон модуля: границы парой, с урока 1, начало не больше конца
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_sections_lesson_range_check') THEN
    ALTER TABLE "course_sections"
      ADD CONSTRAINT "course_sections_lesson_range_check" CHECK (
        ("lessonFrom" IS NULL) = ("lessonTo" IS NULL)
        AND ("lessonFrom" IS NULL OR ("lessonFrom" >= 1 AND "lessonFrom" <= "lessonTo"))
      );
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 3. Диапазоны модулей курса не пересекаются: у урока не больше одного модуля.
-- DEFERRABLE: сдвиг границы между соседними модулями — два UPDATE в одной транзакции.
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_sections_lesson_range_excl') THEN
    ALTER TABLE "course_sections"
      ADD CONSTRAINT "course_sections_lesson_range_excl"
      EXCLUDE USING gist (
        "courseId" WITH =,
        int4range("lessonFrom", "lessonTo", '[]') WITH &&
      )
      WHERE ("lessonFrom" IS NOT NULL)
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END
$$;
