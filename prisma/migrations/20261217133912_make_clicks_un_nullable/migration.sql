/*
  Warnings:

  - Made the column `Clicks` on table `Urls` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "Urls" ALTER COLUMN "Clicks" SET NOT NULL;
