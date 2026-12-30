/*
  Warnings:

  - Added the required column `PlanCustomSlug` to the `Subscription` table without a default value. This is not possible if the table is not empty.
  - Added the required column `PlanMaxClicks` to the `Subscription` table without a default value. This is not possible if the table is not empty.
  - Added the required column `PlanMaxUrls` to the `Subscription` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "PlanCustomSlug" INTEGER NOT NULL,
ADD COLUMN     "PlanMaxClicks" INTEGER NOT NULL,
ADD COLUMN     "PlanMaxUrls" INTEGER NOT NULL;
