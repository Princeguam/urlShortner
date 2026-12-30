import express, { type Request, type Response } from "express";
import asyncHandler from "express-async-handler";
import {
    systemResponse,
    prismaClient,
    base62Encode,
    cleanUrl,
    getSkippedPrismaVale,
    convertToBoolean,
    Prisma,
    toId,
    type TxResult,
    TxAbort,
} from "../../../../utilities/index.js";
import {
    ErrorType,
    HandleServerError,
    kUserSessionIdStoreKey,
    kDefaultSuccessMessage,
    kUserIdStoreKey,
    kBaseUrl,
    kDefaultLinkExpirationTimeHR,
    kDefaultRateLimitMaxRequest,
    kDefaultWindowSeconds,
    kDefaultQueryPage,
    kDefaultSearchQuery,
    kDefaultQueryCount,
    $Types,
    $Enums,
    kRestrictedCustomSlugs,
} from "../../../../constants/index.js";
import humps from "humps";
import { addDays, addHours, isAfter, add } from "date-fns";
import { nanoid } from "nanoid";
import {
    rateLimiter,
    cache,
    invalidateCache,
} from "../../../../middleware/index.js";
import type { UrlShortnerPostBody } from "../index.js";

const UrlIDRoute = express.Router();

type ArrangeBy =
    | "NewShortUrl"
    | "PreviousShortUrl"
    | "PreviousLongUrl"
    | "NewLongUrl"
    | "Created";

type ArrangeOrder = "asc" | "desc";

type QueryOrderByObject = Partial<Record<ArrangeBy, ArrangeOrder>>;

interface UrlShortnerUpdateBody extends UrlShortnerPostBody {
    isActive: boolean;
}

UrlIDRoute.get(
    "/:urlId",
    asyncHandler(async (req: Request, res: Response) => {
        let urlId = toId(req.params.urlId);
        let userId = req.store.get(kUserIdStoreKey);

        // WHEN I COME BACK TO THIS, FIX THE GET URL BY ID AND UPDATE URL BY ID. THAT IS WHAT I WAS CONSUMING BEFORE I GOT TIRED

        if (!urlId) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlIdMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let url = await prismaClient.urls.findFirst({
            where: {
                Id: urlId,
                UserId: userId,
            },
            select: $Types.Url,
        });

        if (!url) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let { History, ...payload } = url;

        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                humps.camelizeKeys(payload),
                undefined,
            ),
        );
    }),
);

UrlIDRoute.get(
    "/:urlId/history",
    cache({ ttlSeconds: 60 }),
    asyncHandler(async (req: Request, res: Response) => {
        let urlId = toId(req.params.urlId);
        let userId = req.store.get(kUserIdStoreKey);

        // WHEN I COME BACK TO THIS, FIX THE GET URL BY ID AND UPDATE URL BY ID. THAT IS WHAT I WAS CONSUMING BEFORE I GOT TIRED

        if (!urlId) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlIdMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let urlExist = await prismaClient.urls.findFirst({
            where: {
                Id: urlId,
                UserId: userId,
            },
            select: { Id: true },
        });

        if (!urlExist) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let url = new URL(req.url || String(), `http://${req.headers.host}`);
        let search = url.searchParams.get("search") || kDefaultSearchQuery;
        let page = Number(url.searchParams.get("page") || kDefaultQueryPage);
        page = !isNaN(page) ? page : kDefaultQueryPage;

        let count = Number(url.searchParams.get("count") || kDefaultQueryCount);
        count = !isNaN(count) ? count : kDefaultQueryCount;
        count = Math.min(Math.max(0, count), kDefaultQueryCount);

        let getAllRecord =
            url.searchParams.has("all") &&
            convertToBoolean(url.searchParams.get("all"));

        let searchOrderBy: ArrangeBy = "Created";

        if (url.searchParams.has("by")) {
            let searchParamValue =
                String(url.searchParams.get("by")) || String();
            searchOrderBy = [
                "NewShortUrl",
                "NewLongUrl",
                "PreviousLongUrl",
                "PreviousShortUrl",
            ].includes(searchParamValue)
                ? (searchParamValue as ArrangeBy)
                : "Created";
        }

        let searchOrder: ArrangeOrder = "desc";
        if (url.searchParams.has("order")) {
            let searchParamValue =
                String(url.searchParams.get("order")) || String();
            searchOrder = ["asc", "desc"].includes(searchParamValue)
                ? (searchParamValue as ArrangeOrder)
                : "desc";
        }

        let orderBy: QueryOrderByObject = {
            [searchOrderBy]: searchOrder,
        };

        if (searchOrderBy == "NewShortUrl") {
            orderBy = {
                NewShortUrl: searchOrder,
            };
        } else if (searchOrderBy == "NewLongUrl") {
            orderBy = {
                NewLongUrl: searchOrder,
            };
        } else if (searchOrderBy == "PreviousLongUrl") {
            orderBy = {
                PreviousLongUrl: searchOrder,
            };
        } else if (searchOrderBy == "PreviousShortUrl") {
            orderBy = {
                PreviousShortUrl: searchOrder,
            };
        }

        let whereClause: Prisma.HistoryWhereInput = {
            UrlId: urlId,
            Url: {
                UserId: userId,
            },

            ...(search && {
                OR: [
                    {
                        PreviousLongUrl: {
                            contains: search,
                            mode: "insensitive",
                        },
                    },
                    {
                        PreviousShortUrl: {
                            contains: search,
                            mode: "insensitive",
                        },
                    },
                    {
                        NewLongUrl: {
                            contains: search,
                            mode: "insensitive",
                        },
                    },
                    {
                        NewShortUrl: {
                            contains: search,
                            mode: "insensitive",
                        },
                    },
                ],
            }),
        };

        let [totalItems, history] = await prismaClient.$transaction([
            prismaClient.history.count({ where: whereClause }),
            prismaClient.history.findMany({
                where: whereClause,
                orderBy: orderBy,
                select: $Types.History,
                take: !getAllRecord ? count : kDefaultQueryCount,
                skip: !getAllRecord ? getSkippedPrismaVale(page, count) : 0,
            }),
        ]);

        let pageData = humps.camelizeKeys(history);

        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                {
                    page: !getAllRecord ? page : kDefaultQueryPage,
                    count: pageData.length,
                    totalPages: !getAllRecord
                        ? Math.ceil(totalItems / count)
                        : kDefaultQueryPage,
                    totalItems,
                    pageData,
                },
                undefined,
            ),
        );
    }),
);

UrlIDRoute.get(
    "/:urlId/analytics",
    asyncHandler(async (req: Request, res: Response) => {
        let urlId = toId(req.params.urlId);
        let userId = req.store.get(kUserIdStoreKey);

        if (!urlId) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlIdMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let url = await prismaClient.urls.findFirst({
            where: {
                Id: urlId,
                UserId: userId,
            },
            select: $Types.Url,
        });

        if (!url) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        // HERE IS WHERE THE ANALYTICS WOULD RESIDE FOR THE USER
        // THIS WOULD BE BEHIND A PAYWALL SO IF THE USER IS NOT A PAID USER, THEN IT SHOULD PREVENT THEM FROM ACCESSING THIS PAGE
    }),
);

UrlIDRoute.put(
    "/:urlId",
    asyncHandler(async (req: Request, res: Response) => {
        let userId = req.store.get(kUserIdStoreKey);
        let urlId = toId(req.params.urlId);

        if (!urlId) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlIdMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let body: UrlShortnerUpdateBody = req.body;

        let urlExist = await prismaClient.urls.findFirst({
            where: {
                Id: urlId,
                UserId: userId,
            },
            select: $Types.Url,
        });

        if (!urlExist) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (body.customSlug) {
            let customSlug = await prismaClient.urls.findFirst({
                where: {
                    Id: {
                        not: urlId,
                    },
                    ShortUrl: body.customSlug,
                },
                select: { Id: true },
            });

            if (customSlug) {
                let { message, errorCode, statusCode } = HandleServerError(
                    ErrorType.CustomSlugAlreadyTaken,
                );
                res.status(statusCode).json(
                    systemResponse(false, message, undefined, errorCode),
                );
                return;
            }

            if (
                kRestrictedCustomSlugs.includes(body.customSlug.toLowerCase())
            ) {
                let { message, errorCode, statusCode } = HandleServerError(
                    ErrorType.CustomSlugAlreadyTaken,
                );
                res.status(statusCode).json(
                    systemResponse(false, message, undefined, errorCode),
                );
                return;
            }
        }

        type UrlUpdateTxData = {
            url: Prisma.UrlsGetPayload<{ select: typeof $Types.Url }>;
            history: Prisma.HistoryGetPayload<{
                select: typeof $Types.History;
            }> | null;
        };

        let transact: TxResult<UrlUpdateTxData>;

        try {
            let data = await prismaClient.$transaction(
                async (tx) => {
                    let url = await tx.urls.update({
                        where: {
                            Id: urlId,
                            UserId: userId,
                        },
                        data: {
                            LongUrl: body.parentUrl
                                ? body.parentUrl
                                : urlExist.LongUrl,
                            ExpiresAt: body.expiration ?? urlExist.ExpiresAt,
                            ShortUrl: body.customSlug ?? urlExist.ShortUrl,
                            IsActive: body.isActive ?? urlExist.IsActive,
                            Title: body.title ?? urlExist.Title,
                        },
                        select: $Types.Url,
                    });
                    let history: UrlUpdateTxData["history"] = null;
                    if (
                        body.customSlug ||
                        body.expiration ||
                        body.parentUrl ||
                        body.title
                    ) {
                        history = await tx.history.create({
                            data: {
                                ChangedById: userId,
                                UrlId: urlId,
                                PreviousShortUrl: urlExist.ShortUrl,
                                NewShortUrl: url ? url.ShortUrl : null,
                                PreviousLongUrl: urlExist.LongUrl,
                                NewLongUrl: url ? url.LongUrl : null,
                                Action: $Enums.ChangeAction.UPDATE,
                                PreviousExpiration: urlExist.ExpiresAt,
                                NewExpiration: url
                                    ? url.ExpiresAt
                                    : urlExist.ExpiresAt,
                            },
                            select: $Types.History,
                        });
                    }
                    return { url, history };
                },
                { isolationLevel: "Serializable" },
            );

            transact = { ok: true, data: data };
        } catch (err: any) {
            if (err instanceof TxAbort) {
                transact = { ok: false, errorType: err.errorType };
            } else if (err.code === "P2002") {
                transact = {
                    ok: false,
                    errorType: ErrorType.CustomSlugAlreadyTaken,
                };
            } else {
                throw err;
            }
        }

        if (!transact.ok) {
            let { statusCode, message, errorCode } = HandleServerError(
                transact.errorType,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let history = transact.data.history;
        let updatedUrl = transact.data.url;

        // COME HERE TO FIX THE INVALIDATION OF CACHED DATA
        // await invalidateCache("json", history.PreviousLongUrl);
        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                humps.camelizeKeys(updatedUrl),
                undefined,
            ),
        );
    }),
);

export default UrlIDRoute;
