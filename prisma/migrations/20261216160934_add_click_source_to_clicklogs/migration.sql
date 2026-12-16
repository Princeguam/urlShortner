/*
  Warnings:

  - Added the required column `PlanName` to the `Subscription` table without a default value. This is not possible if the table is not empty.
  - Added the required column `PlanPrice` to the `Subscription` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "ClickSource" AS ENUM ('QR', 'Link');

-- AlterTable
ALTER TABLE "ClickLogs" ADD COLUMN     "Source" "ClickSource" NOT NULL DEFAULT 'Link';

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "PlanName" TEXT NOT NULL,
ADD COLUMN     "PlanPrice" BIGINT NOT NULL;
