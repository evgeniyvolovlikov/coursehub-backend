-- Existing courses remain unassigned; no automatic transfer of ownership.
ALTER TABLE "courses" ADD COLUMN "ownerId" TEXT;

CREATE INDEX "courses_ownerId_idx" ON "courses"("ownerId");

ALTER TABLE "courses" ADD CONSTRAINT "courses_ownerId_fkey"
FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
