-- Согласие на обработку персональных данных (ст. 9 152-ФЗ): редакция документа, время,
-- IP и браузер в момент входа. Строка на пару «вид + редакция»; удаляется с аккаунтом.

CREATE TYPE "ConsentKind" AS ENUM ('PERSONAL_DATA');

CREATE TABLE "user_consents" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" "ConsentKind" NOT NULL,
  "version" TEXT NOT NULL,
  "ip" TEXT,
  "userAgent" TEXT,
  "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_consents_pkey" PRIMARY KEY ("id"),
  -- Та же граница, что isConsentVersion в домене: редакция — дата ГГГГ-ММ-ДД
  CONSTRAINT "user_consents_version_check" CHECK ("version" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT "user_consents_user_agent_check"
    CHECK ("userAgent" IS NULL OR char_length("userAgent") <= 512)
);

-- Уникальность «пользователь + вид + редакция»; userId первым — заодно индекс для FK-каскада
CREATE UNIQUE INDEX "user_consents_userId_kind_version_key"
  ON "user_consents"("userId", "kind", "version");

ALTER TABLE "user_consents"
  ADD CONSTRAINT "user_consents_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
