-- CreateTable
CREATE TABLE "BackupSnapshot" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT,
    "size" INTEGER NOT NULL,
    "counts" JSONB NOT NULL,
    "data" BYTEA NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BackupSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BackupSnapshot_kind_createdAt_idx" ON "BackupSnapshot"("kind", "createdAt");
