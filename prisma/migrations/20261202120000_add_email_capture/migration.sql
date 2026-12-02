-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('AWAITING_EMAIL', 'CAPTURED');

-- CreateEnum
CREATE TYPE "EmailDelivery" AS ENUM ('DM', 'EMAIL', 'BOTH');

-- AlterTable
ALTER TABLE "Automation" ADD COLUMN     "collectEmail" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "emailDelivery" "EmailDelivery" NOT NULL DEFAULT 'DM',
ADD COLUMN     "emailPromptMessage" TEXT,
ADD COLUMN     "emailSubject" TEXT;

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "instagramAccountId" TEXT NOT NULL,
    "igUserId" TEXT NOT NULL,
    "username" TEXT,
    "email" TEXT,
    "status" "LeadStatus" NOT NULL DEFAULT 'AWAITING_EMAIL',
    "invalidReplies" INTEGER NOT NULL DEFAULT 0,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "capturedAt" TIMESTAMP(3),
    "captureMessageId" TEXT,
    "productEmailedAt" TIMESTAMP(3),
    "productEmailError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lead_workspaceId_createdAt_idx" ON "Lead"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "Lead_instagramAccountId_igUserId_status_idx" ON "Lead"("instagramAccountId", "igUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_automationId_igUserId_key" ON "Lead"("automationId", "igUserId");

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "InstagramAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

