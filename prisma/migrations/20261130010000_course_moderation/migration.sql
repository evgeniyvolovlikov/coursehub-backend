-- Сохраняем существующее состояние публикации; данные курсов не удаляются.
CREATE TYPE "CourseStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED');
ALTER TABLE "courses" ADD COLUMN "status" "CourseStatus" NOT NULL DEFAULT 'DRAFT';
UPDATE "courses" SET "status" = 'PUBLISHED' WHERE "isPublished" = true;
ALTER TABLE "courses" ADD CONSTRAINT "courses_publication_status_check"
    CHECK ("isPublished" = ("status" = 'PUBLISHED'));
CREATE INDEX "courses_status_idx" ON "courses"("status");
