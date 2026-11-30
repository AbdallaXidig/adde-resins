-- One session per user, per-user permissions, password history and reset links.
ALTER TABLE "User" ADD COLUMN "sessionId" TEXT;
ALTER TABLE "User" ADD COLUMN "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ADD COLUMN "previousHashes" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);

-- Start every existing user with the areas their role already had.
UPDATE "User" SET "permissions" = CASE "role"
  WHEN 'SUPER_ADMIN' THEN ARRAY['dashboard','products','categories','inventory','pricing','customers','orders','rfqs','inquiries','sales','payments','purchases','accounting','content','reports','research','delete','users','settings','backup']
  WHEN 'MANAGER' THEN ARRAY['dashboard','products','categories','inventory','pricing','customers','orders','rfqs','inquiries','sales','payments','purchases','accounting','content','reports','research','delete']
  WHEN 'SALES' THEN ARRAY['dashboard','customers','orders','rfqs','inquiries','sales']
  WHEN 'CONTENT' THEN ARRAY['dashboard','products','categories','content']
  WHEN 'ACCOUNTANT' THEN ARRAY['dashboard','customers','sales','payments','purchases','accounting','reports']
  ELSE ARRAY['dashboard'] END;

CREATE TABLE "PasswordReset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "delivery" TEXT NOT NULL DEFAULT 'email',
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PasswordReset_tokenHash_key" ON "PasswordReset"("tokenHash");
CREATE INDEX "PasswordReset_userId_createdAt_idx" ON "PasswordReset"("userId", "createdAt");
ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
