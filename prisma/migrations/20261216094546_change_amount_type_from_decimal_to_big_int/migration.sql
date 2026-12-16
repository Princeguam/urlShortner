/*
  Warnings:

  - You are about to alter the column `Amount` on the `Payments` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.
  - You are about to alter the column `Price` on the `Plan` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.
  - You are about to alter the column `AnnualPrice` on the `Plan` table. The data in that column could be lost. The data in that column will be cast from `Decimal(65,30)` to `BigInt`.

*/
-- AlterTable
ALTER TABLE "Payments" ALTER COLUMN "Amount" SET DATA TYPE BIGINT;

-- AlterTable
ALTER TABLE "Plan" ALTER COLUMN "Price" SET DATA TYPE BIGINT,
ALTER COLUMN "AnnualPrice" SET DATA TYPE BIGINT;
