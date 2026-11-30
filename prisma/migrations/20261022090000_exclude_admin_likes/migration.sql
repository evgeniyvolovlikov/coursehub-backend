-- Лайки администраторов больше не входят в статистику (как и просмотры): новые не пишутся
-- (SetLikeUseCase), а поставленные раньше удаляются. Триггеры engagement_bump_counter
-- сами уменьшают likesCount у уроков и статей. Лайки комментариев не трогаем —
-- там админ участвует в обсуждении наравне со всеми.
-- Повторный запуск безопасен: удалять уже нечего.

DELETE FROM "lesson_likes"
 WHERE "userId" IN (SELECT "id" FROM "users" WHERE "role" = 'ADMIN');

DELETE FROM "article_likes"
 WHERE "userId" IN (SELECT "id" FROM "users" WHERE "role" = 'ADMIN');
