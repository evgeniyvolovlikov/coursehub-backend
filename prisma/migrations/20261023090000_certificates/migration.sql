-- Сертификаты о прохождении курса (этап 13). Один на пользователя и курс; выдаётся,
-- когда отмечены просмотренными все уроки. recipientName, courseTitle и lessonsCount —
-- снимок на момент выдачи: рост курса и смена имени выданный документ не меняют.

CREATE TABLE "certificates" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "recipientName" TEXT NOT NULL,
  "courseTitle" TEXT NOT NULL,
  "lessonsCount" INTEGER NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "certificates_pkey" PRIMARY KEY ("id"),
  -- Алфавит без 0/O/1/I/L — тот же, что CERTIFICATE_CODE_ALPHABET в домене
  CONSTRAINT "certificates_code_check" CHECK (
    "code" ~ '^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$'
  ),
  CONSTRAINT "certificates_recipientName_check" CHECK (
    char_length("recipientName") BETWEEN 1 AND 120 AND "recipientName" = btrim("recipientName")
  ),
  CONSTRAINT "certificates_courseTitle_check" CHECK (char_length(btrim("courseTitle")) > 0),
  -- За пустой курс сертификат не выдаётся
  CONSTRAINT "certificates_lessonsCount_check" CHECK ("lessonsCount" > 0)
);

-- Публичная проверка по коду
CREATE UNIQUE INDEX "certificates_code_key" ON "certificates"("code");
-- Один сертификат на пользователя и курс: повторный выпуск идемпотентен
CREATE UNIQUE INDEX "certificates_courseId_userId_key" ON "certificates"("courseId", "userId");
-- «Мои сертификаты», новые сверху; он же — FK-каскад при удалении пользователя
CREATE INDEX "certificates_userId_issuedAt_idx" ON "certificates"("userId", "issuedAt" DESC);

ALTER TABLE "certificates" ADD CONSTRAINT "certificates_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
