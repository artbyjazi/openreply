-- AlterEnum
ALTER TYPE "DmStatus" ADD VALUE 'COLLECTED';

-- AlterTable
ALTER TABLE "Automation" ADD COLUMN     "collectOnly" BOOLEAN NOT NULL DEFAULT false;
