-- Рассылка (этап 15): подписчики с двойным подтверждением и выпуски рассылки.

CREATE TYPE "NewsletterStatus" AS ENUM ('PENDING', 'CONFIRMED', 'UNSUBSCRIBED');
CREATE TYPE "NewsletterCampaignStatus" AS ENUM ('SENDING', 'SENT', 'FAILED');

CREATE TABLE "newsletter_subscribers" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "status" "NewsletterStatus" NOT NULL DEFAULT 'PENDING',
  "locale" TEXT NOT NULL,
  "userId" TEXT,
  "confirmTokenHash" TEXT,
  "confirmTokenExpiresAt" TIMESTAMP(3),
  "confirmationSentAt" TIMESTAMP(3),
  "consentAt" TIMESTAMP(3) NOT NULL,
  "confirmedAt" TIMESTAMP(3),
  "unsubscribedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "newsletter_subscribers_pkey" PRIMARY KEY ("id"),
  -- Те же правила, что NEWSLETTER_RULE в домене: адрес уже нормализован
  CONSTRAINT "newsletter_subscribers_email_check"
    CHECK (char_length("email") BETWEEN 3 AND 254 AND "email" = lower("email") AND "email" LIKE '%_@_%'),
  CONSTRAINT "newsletter_subscribers_locale_check" CHECK ("locale" IN ('ru', 'en', 'zh')),
  CONSTRAINT "newsletter_subscribers_confirmTokenHash_check"
    CHECK ("confirmTokenHash" IS NULL OR "confirmTokenHash" ~ '^[0-9a-f]{64}$')
);

CREATE UNIQUE INDEX "newsletter_subscribers_email_key" ON "newsletter_subscribers"("email");
CREATE UNIQUE INDEX "newsletter_subscribers_confirmTokenHash_key"
  ON "newsletter_subscribers"("confirmTokenHash");
-- Получатели выпуска: подтверждённые по порядку id (курсор)
CREATE INDEX "newsletter_subscribers_status_id_idx" ON "newsletter_subscribers"("status", "id");
CREATE INDEX "newsletter_subscribers_userId_idx" ON "newsletter_subscribers"("userId");

ALTER TABLE "newsletter_subscribers"
  ADD CONSTRAINT "newsletter_subscribers_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "newsletter_campaigns" (
  "id" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" "NewsletterCampaignStatus" NOT NULL DEFAULT 'SENDING',
  "recipientsTotal" INTEGER NOT NULL,
  "sentCount" INTEGER NOT NULL DEFAULT 0,
  "failedCount" INTEGER NOT NULL DEFAULT 0,
  "cursor" TEXT,
  "lockedUntil" TIMESTAMP(3),
  "lastError" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),

  CONSTRAINT "newsletter_campaigns_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "newsletter_campaigns_subject_check" CHECK (char_length("subject") BETWEEN 1 AND 150),
  CONSTRAINT "newsletter_campaigns_body_check" CHECK (char_length("body") BETWEEN 1 AND 20000),
  CONSTRAINT "newsletter_campaigns_counts_check"
    CHECK ("recipientsTotal" >= 0 AND "sentCount" >= 0 AND "failedCount" >= 0)
);

CREATE INDEX "newsletter_campaigns_status_idx" ON "newsletter_campaigns"("status");
CREATE INDEX "newsletter_campaigns_createdAt_idx" ON "newsletter_campaigns"("createdAt" DESC);
