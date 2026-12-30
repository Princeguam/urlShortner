import express, { type Request, type Response } from "express";
import asyncHandler from "express-async-handler";
import {
    systemResponse,
    prismaClient,
    base62Decode,
} from "../../utilities/index.js";
import { $Enums, ErrorType, HandleServerError } from "../../constants/index.js";
import { isAfter } from "date-fns";
import { cache } from "../../middleware/index.js";
import { publish } from "../../worker/producer.js";

interface UrlResponse {
    Id: number;
    LongUrl: string;
    ShortUrl: string;
    IsActive: boolean;
    Clicks: number;
    ExpiresAt: Date;
    IsCustom: boolean;
    CreatedBy: {
        Id: number;
        Subscription: {
            Id: true;
            EndDate: true;
            StartDate: true;
        };
    };
}
null;

const RedirectRoute = express.Router();

RedirectRoute.get(
    "/:shortCode",
    cache({
        ttlSeconds: 180,
        resType: "redirect",
        onCacheHit: (req) => {
            publish("analytics.click", {
                ipAddress: req.ip?.toString() ?? null,
                shortUrl: req.params.shortCode?.toString() ?? "",
                browser: req.useragent?.browser.toString() ?? null,
                clickedAt: new Date(),
                referrer: req.headers.referer ?? null,
                userAgent: req.headers["user-agent"] ?? null,
                language: req.headers["accept-language"] ?? null,
            });
        },
    }),
    asyncHandler(async (req: Request, res: Response) => {
        let shortCode = req.params.shortCode?.toString();
        let now = new Date();

        if (!shortCode) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlExpired,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        // let decode = base62Decode(url.slice(0, -4));]

        let getUrl = await prismaClient.urls.findFirst({
            where: {
                ShortUrl: shortCode,
            },
            select: {
                Id: true,
                LongUrl: true,
                ShortUrl: true,
                IsActive: true,
                Title: true,
                Clicks: true,
                ExpiresAt: true,
                IsCustom: true,
                CreatedBy: {
                    select: {
                        Id: true,
                        Subscription: {
                            where: {
                                IsActive: true,
                            },
                            orderBy: {
                                StartDate: "desc",
                            },
                            select: {
                                Id: true,
                                EndDate: true,
                                StartDate: true,
                            },
                        },
                    },
                },
            },
        });

        if (!getUrl) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let activeSubscription = await prismaClient.subscription.findFirst({
            where: {
                IsActive: true,
                UserId: getUrl.CreatedBy.Id,
                Status: $Enums.SubscriptionStatus.Active,
                CancelledAt: null,
            },
            orderBy: {
                Created: "desc",
            },
            select: {
                Id: true,
                PlanMaxClicks: true,
            },
        });

        if (!activeSubscription) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.SubscriptionUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (activeSubscription.PlanMaxClicks) {
            if (getUrl.Clicks >= activeSubscription.PlanMaxClicks) {
                let { message, errorCode, statusCode } = HandleServerError(
                    ErrorType.MaxClicksReached,
                );
                res.status(statusCode).json(
                    systemResponse(false, message, undefined, errorCode),
                );
                return;
            }
        }

        await publish("analytics.click", {
            shortUrl: shortCode,
            browser: req.useragent?.browser.toString() ?? null,
            ipAddress: req.ip?.toString() ?? null,
            clickedAt: new Date(),
            referrer: req.headers.referer ?? null,
            userAgent: req.headers["user-agent"] ?? null, // here, i'll do more on this later!
            language: req.headers["accept-language"] ?? null,
        });

        if (isAfter(now, getUrl.ExpiresAt) || getUrl.IsActive == false) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlExpired,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        // ADD MORE COLUMNS TO THE ANALYTICS TABLE FOR MORE PRECISE ANALYTICS
        // THIS WILL BE MOVED TO THE MESSAGE BROKER
        // await prismaClient.clickLogs.create({
        //     data: {
        //         UserAgent: req.useragent?.browser.toString() ?? null,
        //         IpAddress: req.ip?.toString() ?? null,
        //         UrlId: getUrl.Id,
        //     },
        //     select: {
        //         IpAddress: true,
        //         UserAgent: true,
        //         UrlId: true,
        //     },
        // });

        res.redirect(302, getUrl.LongUrl);
    }),
);

export default RedirectRoute;
