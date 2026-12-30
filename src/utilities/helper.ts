// HERE IS WHERE THE HELPER FUNCTIONS WOULD EXIST

import { isAfter } from "date-fns";
import { $Enums, ErrorType } from "../constants/index.js";
import { Prisma, prismaClient } from "./prismaClient.js";

type QuotaResult =
    | { ok: true; subscriptionId: string; usageId: string }
    | { ok: false; error: (typeof ErrorType)[keyof typeof ErrorType] };

export async function checkUserActiveSubscription(
    userId: number,
    tx: Prisma.TransactionClient,
    isCustom: boolean,
): Promise<QuotaResult> {
    // check for an active subsription
    // check for an active subscription usage
    // for remainaing parameters like link per month
    // when checking for the period to dynamically create the free period, i check if the newest usage period start was for the current month or not.
    // if the oldest period was not for this month, i go ahead and create a free subscription and usage for the user
    // return either true or false depending on what it is
    let now = new Date();

    let subscription = await tx.subscription.findFirst({
        where: {
            UserId: userId,
            Status: $Enums.SubscriptionStatus.Active,
        },
        select: {
            Id: true,
            PlanCustomSlug: true,
            PlanName: true,
            PlanMaxUrls: true,
            PlanMaxClicks: true,
            PlanMaxMurlsPerMonth: true,
            MaxQrCodesPerMonth: true,
        },
    });

    if (!subscription) {
        return { ok: false, error: ErrorType.SubscriptionUnavailable };
    }

    let findPeriod = () =>
        tx.subscriptionUsages.findFirst({
            where: {
                SubscriptionId: subscription.Id,
                PeriodStart: { lte: now },
                PeriodEnd: { gt: now },
            },
            select: {
                Id: true,
                PeriodEnd: true,
                PeriodStart: true,
                LinksCreated: true,
                QrCodesCreated: true,
                CustomSlugCreated: true,
            },
        });

    let usage = await findPeriod();

    if (!usage && subscription.PlanName === $Enums.PlanType.Free) {
        const start = new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
        );
        const end = new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
        );

        await tx.subscriptionUsages.createMany({
            data: [
                {
                    SubscriptionId: subscription.Id,
                    PeriodStart: start,
                    PeriodEnd: end,
                },
            ],
            skipDuplicates: true,
        });
        usage = await findPeriod();
    }

    if (!usage) {
        return { ok: false, error: ErrorType.SubscriptionUsageExpired };
    }

    let total = await tx.urls.count({
        where: {
            UserId: userId,
            ExpiresAt: { gt: now },
        },
    });

    if (
        subscription.PlanMaxUrls !== null &&
        total >= subscription.PlanMaxUrls
    ) {
        return { ok: false, error: ErrorType.MaxUrlReached };
    }

    if (
        subscription.PlanMaxMurlsPerMonth !== null &&
        usage.LinksCreated >= subscription.PlanMaxMurlsPerMonth
    ) {
        return { ok: false, error: ErrorType.MaxUrlPerMonthReached };
    }
    if (
        subscription.PlanCustomSlug !== null &&
        usage.CustomSlugCreated >= subscription.PlanCustomSlug
    ) {
        return { ok: false, error: ErrorType.MaxCustomSlugPerMonthReached };
    }

    let usageIncrement = await tx.subscriptionUsages.updateMany({
        where: {
            Id: usage.Id,
            ...(subscription.PlanMaxMurlsPerMonth != null && {
                LinksCreated: { lt: subscription.PlanMaxMurlsPerMonth },
            }),
            ...(isCustom && {
                CustomSlugCreated: { lt: subscription.PlanCustomSlug },
            }),
        },
        data: {
            LinksCreated: { increment: 1 },
            ...(isCustom && { CustomSlugCreated: { increment: 1 } }),
        },
    });

    if (usageIncrement.count === 0) {
        return { ok: false, error: ErrorType.MaxUrlPerMonthReached };
    }

    return { ok: true, usageId: usage.Id, subscriptionId: subscription.Id };
}
