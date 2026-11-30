-- Аддитивная миграция: существующие курсы и права доступа сохраняются.
ALTER TABLE "courses" ADD COLUMN "priceMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "courses" ADD CONSTRAINT "courses_price_minor_check"
    CHECK ("priceMinor" BETWEEN 0 AND 100000000);
