-- Новый отзыв по умолчанию ждёт модерации. Уже опубликованные отзывы не трогаем.
ALTER TABLE "course_reviews" ALTER COLUMN "status" SET DEFAULT 'PENDING';
