/*
  Warnings:

  - Made the column `MaxUrls` on table `Plan` required. This step will fail if there are existing NULL values in that column.
  - Made the column `CustomSlug` on table `Plan` required. This step will fail if there are existing NULL values in that column.
  - Made the column `MaxQrCodesPerMonth` on table `Plan` required. This step will fail if there are existing NULL values in that column.
  - Made the column `MaxUrlsPerMonth` on table `Plan` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "Plan" ALTER COLUMN "MaxUrls" SET NOT NULL,
ALTER COLUMN "CustomSlug" SET NOT NULL,
ALTER COLUMN "MaxQrCodesPerMonth" SET NOT NULL,
ALTER COLUMN "MaxUrlsPerMonth" SET NOT NULL;
