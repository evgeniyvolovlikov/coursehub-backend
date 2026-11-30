-- Обращения в поддержку: пользователь пишет из профиля, админ отвечает из админки,
-- ответ уходит пользователю письмом. Удаляются вместе с аккаунтом.

CREATE TYPE "SupportTicketCategory" AS ENUM ('QUESTION', 'BUG', 'ACCOUNT', 'OTHER');
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'ANSWERED', 'CLOSED');

CREATE TABLE "support_tickets" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "category" "SupportTicketCategory" NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "locale" TEXT NOT NULL DEFAULT 'ru',
  "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
  "reply" TEXT,
  "repliedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id"),
  -- Те же границы, что SUPPORT_RULE в домене: база не примет то, что домен бы отверг
  CONSTRAINT "support_tickets_subject_check" CHECK (char_length("subject") BETWEEN 3 AND 120),
  CONSTRAINT "support_tickets_body_check" CHECK (char_length("body") BETWEEN 10 AND 4000),
  CONSTRAINT "support_tickets_reply_check"
    CHECK ("reply" IS NULL OR char_length("reply") BETWEEN 1 AND 4000),
  CONSTRAINT "support_tickets_locale_check" CHECK ("locale" IN ('ru', 'en', 'zh')),
  -- Ответ и время ответа задаются вместе
  CONSTRAINT "support_tickets_reply_pair_check"
    CHECK (("reply" IS NULL) = ("repliedAt" IS NULL))
);

CREATE INDEX "support_tickets_userId_createdAt_idx" ON "support_tickets"("userId", "createdAt" DESC);
CREATE INDEX "support_tickets_status_createdAt_idx" ON "support_tickets"("status", "createdAt" DESC);

ALTER TABLE "support_tickets"
  ADD CONSTRAINT "support_tickets_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
