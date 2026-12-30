-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('Pending', 'Active', 'Cancelled', 'Expired');

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "Status" "SubscriptionStatus" NOT NULL DEFAULT 'Pending';
