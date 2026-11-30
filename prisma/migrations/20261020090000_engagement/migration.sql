-- Вовлечённость (этап 6 плана): просмотры, лайки, комментарии под видеоуроками, уведомления.
--  1. Просмотр и лайк — строка «пользователь × объект» с составным PK: повтор ничего не меняет.
--  2. Счётчики (viewsCount, likesCount, commentsCount, repliesCount) ведут триггеры:
--     изменение атомарно и в той же транзакции, что и строка, поэтому не расходится
--     с таблицами при гонках и при любом пути записи (API, seed, ручной SQL).
--  3. Комментарии: один уровень ответов; глубину и согласованность ветки проверяет триггер.
-- Миграция только добавляет: существующие уроки и статьи получают нулевые счётчики.

-- ---------------------------------------------------------------------------
-- 1. Перечисления
-- ---------------------------------------------------------------------------
CREATE TYPE "CommentStatus" AS ENUM ('PUBLISHED', 'DELETED', 'HIDDEN');
CREATE TYPE "NotificationType" AS ENUM ('COMMENT_REPLY');

-- ---------------------------------------------------------------------------
-- 2. Счётчики на уроках и статьях
-- ---------------------------------------------------------------------------
ALTER TABLE "lessons"
  ADD COLUMN "viewsCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "likesCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "commentsCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "articles"
  ADD COLUMN "viewsCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "likesCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "lessons" ADD CONSTRAINT "lessons_engagement_counters_check"
  CHECK ("viewsCount" >= 0 AND "likesCount" >= 0 AND "commentsCount" >= 0);
ALTER TABLE "articles" ADD CONSTRAINT "articles_engagement_counters_check"
  CHECK ("viewsCount" >= 0 AND "likesCount" >= 0);

-- ---------------------------------------------------------------------------
-- 3. Просмотры и лайки
-- ---------------------------------------------------------------------------
CREATE TABLE "lesson_views" (
  "userId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lesson_views_pkey" PRIMARY KEY ("userId", "lessonId")
);
CREATE INDEX "lesson_views_lessonId_idx" ON "lesson_views"("lessonId");

CREATE TABLE "article_views" (
  "userId" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "article_views_pkey" PRIMARY KEY ("userId", "articleId")
);
CREATE INDEX "article_views_articleId_idx" ON "article_views"("articleId");

CREATE TABLE "lesson_likes" (
  "userId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lesson_likes_pkey" PRIMARY KEY ("userId", "lessonId")
);
CREATE INDEX "lesson_likes_lessonId_idx" ON "lesson_likes"("lessonId");

CREATE TABLE "article_likes" (
  "userId" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "article_likes_pkey" PRIMARY KEY ("userId", "articleId")
);
CREATE INDEX "article_likes_articleId_idx" ON "article_likes"("articleId");

-- ---------------------------------------------------------------------------
-- 4. Комментарии и лайки комментариев
-- ---------------------------------------------------------------------------
CREATE TABLE "lesson_comments" (
  "id" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "authorId" TEXT,
  "parentId" TEXT,
  "replyToId" TEXT,
  "body" TEXT NOT NULL,
  "status" "CommentStatus" NOT NULL DEFAULT 'PUBLISHED',
  "likesCount" INTEGER NOT NULL DEFAULT 0,
  "repliesCount" INTEGER NOT NULL DEFAULT 0,
  "editedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "lesson_comments_pkey" PRIMARY KEY ("id"),
  -- Опубликованный — 1..2000 символов без пробелов по краям; у удалённого текст стирается
  CONSTRAINT "lesson_comments_body_check" CHECK (
    "status" <> 'PUBLISHED'
    OR (char_length(btrim("body")) BETWEEN 1 AND 2000)
  ),
  CONSTRAINT "lesson_comments_counters_check" CHECK ("likesCount" >= 0 AND "repliesCount" >= 0),
  CONSTRAINT "lesson_comments_not_self_parent_check" CHECK ("parentId" IS NULL OR "parentId" <> "id"),
  -- Ответ всегда принадлежит ветке: replyToId без parentId не бывает
  CONSTRAINT "lesson_comments_reply_to_requires_parent_check"
    CHECK ("replyToId" IS NULL OR "parentId" IS NOT NULL)
);
CREATE INDEX "lesson_comments_lessonId_parentId_createdAt_idx"
  ON "lesson_comments"("lessonId", "parentId", "createdAt");
CREATE INDEX "lesson_comments_parentId_createdAt_idx" ON "lesson_comments"("parentId", "createdAt");
CREATE INDEX "lesson_comments_authorId_idx" ON "lesson_comments"("authorId");
CREATE INDEX "lesson_comments_replyToId_idx" ON "lesson_comments"("replyToId");

CREATE TABLE "comment_likes" (
  "userId" TEXT NOT NULL,
  "commentId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "comment_likes_pkey" PRIMARY KEY ("userId", "commentId")
);
CREATE INDEX "comment_likes_commentId_idx" ON "comment_likes"("commentId");

-- ---------------------------------------------------------------------------
-- 5. Уведомления
-- ---------------------------------------------------------------------------
CREATE TABLE "notifications" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" "NotificationType" NOT NULL,
  "actorId" TEXT,
  "commentId" TEXT,
  "lessonId" TEXT NOT NULL,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notifications_userId_readAt_createdAt_idx"
  ON "notifications"("userId", "readAt", "createdAt" DESC);
CREATE INDEX "notifications_commentId_idx" ON "notifications"("commentId");
CREATE INDEX "notifications_actorId_idx" ON "notifications"("actorId");
CREATE INDEX "notifications_lessonId_idx" ON "notifications"("lessonId");

-- ---------------------------------------------------------------------------
-- 6. Внешние ключи
-- ---------------------------------------------------------------------------
ALTER TABLE "lesson_views" ADD CONSTRAINT "lesson_views_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_views" ADD CONSTRAINT "lesson_views_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "article_views" ADD CONSTRAINT "article_views_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "article_views" ADD CONSTRAINT "article_views_articleId_fkey"
  FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lesson_likes" ADD CONSTRAINT "lesson_likes_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_likes" ADD CONSTRAINT "lesson_likes_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "article_likes" ADD CONSTRAINT "article_likes_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "article_likes" ADD CONSTRAINT "article_likes_articleId_fkey"
  FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lesson_comments" ADD CONSTRAINT "lesson_comments_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_comments" ADD CONSTRAINT "lesson_comments_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "lesson_comments" ADD CONSTRAINT "lesson_comments_parentId_fkey"
  FOREIGN KEY ("parentId") REFERENCES "lesson_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_comments" ADD CONSTRAINT "lesson_comments_replyToId_fkey"
  FOREIGN KEY ("replyToId") REFERENCES "lesson_comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_commentId_fkey"
  FOREIGN KEY ("commentId") REFERENCES "lesson_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_commentId_fkey"
  FOREIGN KEY ("commentId") REFERENCES "lesson_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 7. Ветка комментариев: один уровень ответов, всё в одном уроке
-- ---------------------------------------------------------------------------
CREATE FUNCTION "lesson_comments_check_thread"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  parent_row RECORD;
  reply_to_row RECORD;
BEGIN
  IF NEW."parentId" IS NOT NULL THEN
    SELECT "lessonId", "parentId" INTO parent_row
      FROM "lesson_comments" WHERE "id" = NEW."parentId";
    IF parent_row."parentId" IS NOT NULL THEN
      RAISE EXCEPTION 'Ответ можно оставить только к комментарию верхнего уровня'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'lesson_comments_thread_depth';
    END IF;
    IF parent_row."lessonId" IS DISTINCT FROM NEW."lessonId" THEN
      RAISE EXCEPTION 'Ответ и комментарий должны относиться к одному уроку'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'lesson_comments_thread_lesson';
    END IF;
  END IF;

  IF NEW."replyToId" IS NOT NULL THEN
    SELECT "id", "parentId" INTO reply_to_row
      FROM "lesson_comments" WHERE "id" = NEW."replyToId";
    -- Отвечать можно корню ветки или другому ответу этой же ветки
    IF reply_to_row."id" IS DISTINCT FROM NEW."parentId"
       AND reply_to_row."parentId" IS DISTINCT FROM NEW."parentId" THEN
      RAISE EXCEPTION 'replyToId должен указывать на комментарий той же ветки'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'lesson_comments_thread_reply_to';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Ветку не перевешивают: parentId, replyToId и lessonId задаются один раз при создании
CREATE TRIGGER "lesson_comments_check_thread_insert"
  BEFORE INSERT ON "lesson_comments"
  FOR EACH ROW EXECUTE FUNCTION "lesson_comments_check_thread"();

CREATE FUNCTION "lesson_comments_freeze_thread"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."lessonId" IS DISTINCT FROM OLD."lessonId"
     OR NEW."parentId" IS DISTINCT FROM OLD."parentId" THEN
    RAISE EXCEPTION 'Комментарий нельзя перенести в другой урок или ветку'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'lesson_comments_thread_frozen';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "lesson_comments_freeze_thread_update"
  BEFORE UPDATE OF "lessonId", "parentId" ON "lesson_comments"
  FOR EACH ROW EXECUTE FUNCTION "lesson_comments_freeze_thread"();

-- ---------------------------------------------------------------------------
-- 8. Счётчики просмотров и лайков
-- ---------------------------------------------------------------------------
-- Одна функция на все пары «таблица строк → счётчик»: аргументы триггера —
-- целевая таблица, колонка-счётчик и колонка внешнего ключа в строке.
CREATE FUNCTION "engagement_bump_counter"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_table TEXT := TG_ARGV[0];
  counter_column TEXT := TG_ARGV[1];
  fk_column TEXT := TG_ARGV[2];
  delta INTEGER := CASE TG_OP WHEN 'INSERT' THEN 1 ELSE -1 END;
  target_id TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    EXECUTE format('SELECT ($1).%I', fk_column) INTO target_id USING NEW;
  ELSE
    EXECUTE format('SELECT ($1).%I', fk_column) INTO target_id USING OLD;
  END IF;

  -- GREATEST: при каскадном удалении цели строки-счётчика уже нет — UPDATE затронет 0 строк
  EXECUTE format(
    'UPDATE %I SET %I = GREATEST(%I + $1, 0) WHERE "id" = $2',
    target_table, counter_column, counter_column
  ) USING delta, target_id;

  RETURN NULL;
END;
$$;

CREATE TRIGGER "lesson_views_count"
  AFTER INSERT OR DELETE ON "lesson_views"
  FOR EACH ROW EXECUTE FUNCTION "engagement_bump_counter"('lessons', 'viewsCount', 'lessonId');
CREATE TRIGGER "article_views_count"
  AFTER INSERT OR DELETE ON "article_views"
  FOR EACH ROW EXECUTE FUNCTION "engagement_bump_counter"('articles', 'viewsCount', 'articleId');
CREATE TRIGGER "lesson_likes_count"
  AFTER INSERT OR DELETE ON "lesson_likes"
  FOR EACH ROW EXECUTE FUNCTION "engagement_bump_counter"('lessons', 'likesCount', 'lessonId');
CREATE TRIGGER "article_likes_count"
  AFTER INSERT OR DELETE ON "article_likes"
  FOR EACH ROW EXECUTE FUNCTION "engagement_bump_counter"('articles', 'likesCount', 'articleId');
CREATE TRIGGER "comment_likes_count"
  AFTER INSERT OR DELETE ON "comment_likes"
  FOR EACH ROW EXECUTE FUNCTION "engagement_bump_counter"('lesson_comments', 'likesCount', 'commentId');

-- ---------------------------------------------------------------------------
-- 9. Счётчики комментариев: считаются только опубликованные
-- ---------------------------------------------------------------------------
-- lessons.commentsCount — все опубликованные комментарии урока, включая ответы;
-- lesson_comments.repliesCount — опубликованные ответы ветки.
CREATE FUNCTION "lesson_comments_count"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  was_visible BOOLEAN := TG_OP <> 'INSERT' AND OLD."status" = 'PUBLISHED';
  is_visible BOOLEAN := TG_OP <> 'DELETE' AND NEW."status" = 'PUBLISHED';
  delta INTEGER;
  lesson_id TEXT;
  parent_id TEXT;
BEGIN
  delta := (CASE WHEN is_visible THEN 1 ELSE 0 END) - (CASE WHEN was_visible THEN 1 ELSE 0 END);
  IF delta = 0 THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    lesson_id := OLD."lessonId";
    parent_id := OLD."parentId";
  ELSE
    lesson_id := NEW."lessonId";
    parent_id := NEW."parentId";
  END IF;

  UPDATE "lessons" SET "commentsCount" = GREATEST("commentsCount" + delta, 0)
   WHERE "id" = lesson_id;
  IF parent_id IS NOT NULL THEN
    UPDATE "lesson_comments" SET "repliesCount" = GREATEST("repliesCount" + delta, 0)
     WHERE "id" = parent_id;
  END IF;

  RETURN NULL;
END;
$$;

CREATE TRIGGER "lesson_comments_count_insert_delete"
  AFTER INSERT OR DELETE ON "lesson_comments"
  FOR EACH ROW EXECUTE FUNCTION "lesson_comments_count"();
CREATE TRIGGER "lesson_comments_count_status"
  AFTER UPDATE OF "status" ON "lesson_comments"
  FOR EACH ROW EXECUTE FUNCTION "lesson_comments_count"();
