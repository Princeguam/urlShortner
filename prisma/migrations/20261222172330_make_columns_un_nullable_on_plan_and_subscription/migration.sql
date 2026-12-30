/*
  Warnings:

  - Made the column `MaxClicks` on table `Plan` required. This step will fail if there are existing NULL values in that column.
  - Made the column `MaxQrCodesPerMonth` on table `Subscription` required. This step will fail if there are existing NULL values in that column.
  - Made the column `PlanMaxMurlsPerMonth` on table `Subscription` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "Plan" ALTER COLUMN "MaxClicks" SET NOT NULL;

-- AlterTable
ALTER TABLE "Subscription" ALTER COLUMN "MaxQrCodesPerMonth" SET NOT NULL,
ALTER COLUMN "PlanMaxMurlsPerMonth" SET NOT NULL;
