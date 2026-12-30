-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "MaxQrCodesPerMonth" INTEGER,
ADD COLUMN     "MaxUrlsPerMonth" INTEGER;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "MaxQrCodesPerMonth" INTEGER,
ADD COLUMN     "PlanMaxMurlsPerMonth" INTEGER;

-- CreateTable
CREATE TABLE "QrCodes" (
    "Id" SERIAL NOT NULL,
    "UrlId" INTEGER NOT NULL,
    "BgColour" TEXT,
    "FgColour" TEXT,
    "Size" INTEGER,
    "Format" TEXT,
    "Created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "Updated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QrCodes_pkey" PRIMARY KEY ("Id")
);

-- CreateTable
CREATE TABLE "SubscriptionUsages" (
    "Id" TEXT NOT NULL,
    "SubscriptionId" TEXT NOT NULL,
    "PeriodStart" TIMESTAMP(3) NOT NULL,
    "PeriodEnd" TIMESTAMP(3) NOT NULL,
    "LinksCreated" INTEGER NOT NULL DEFAULT 0,
    "QrCodesCreated" INTEGER NOT NULL DEFAULT 0,
    "ClicksReceived" INTEGER NOT NULL DEFAULT 0,
    "Created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "Updated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionUsages_pkey" PRIMARY KEY ("Id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QrCodes_UrlId_key" ON "QrCodes"("UrlId");

-- AddForeignKey
ALTER TABLE "QrCodes" ADD CONSTRAINT "QrCodes_UrlId_fkey" FOREIGN KEY ("UrlId") REFERENCES "Urls"("Id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionUsages" ADD CONSTRAINT "SubscriptionUsages_SubscriptionId_fkey" FOREIGN KEY ("SubscriptionId") REFERENCES "Subscription"("Id") ON DELETE CASCADE ON UPDATE CASCADE;
