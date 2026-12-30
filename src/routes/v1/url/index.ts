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
    isValidDate,
    toDateNative,
    type TxResult,
    TxAbort,
} from "../../../utilities/index.js";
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
} from "../../../constants/index.js";
import humps from "humps";
import { addHours } from "date-fns";
import { nanoid } from "nanoid";
import {
    rateLimiter,
    v1AuthMiddleware,
    cache,
    invalidateCache,
} from "../../../middleware/index.js";
import UrlIDRoute from "./[urlId]/index.js";
import { checkUserActiveSubscription } from "../../../utilities/helper.js";
import { v4 as uuidv4 } from "uuid";
const UrlRoute = express.Router();

UrlRoute.use(v1AuthMiddleware());

UrlRoute.use(rateLimiter(kDefaultRateLimitMaxRequest, kDefaultWindowSeconds));

type ArrangeBy = "LongUrl" | "ShortUrl" | "Clicks" | "Title" | "Created";

type ArrangeOrder = "asc" | "desc";

type QueryOrderByObject = Partial<Record<ArrangeBy, ArrangeOrder>>;

export interface UrlShortnerPostBody {
    parentUrl: string;
    expiration: Date | null;
    customSlug: string;
    isCustom: boolean;
    title: string | null;
}

UrlRoute.get(
    "/",
    // cache({ ttlSeconds: 60 }),
    asyncHandler(async (req: Request, res: Response) => {
        let userId = req.store.get(kUserIdStoreKey);

        let url = new URL(req.url || String(), `http://${req.headers.host}`);
        let search = url.searchParams.get("search") || kDefaultSearchQuery;
        let page = Number(url.searchParams.get("page") || kDefaultQueryPage);
        page = !isNaN(page) ? page : kDefaultQueryPage;

        let count = Number(url.searchParams.get("count") || kDefaultQueryCount);
        count = !isNaN(count) ? count : kDefaultQueryCount;
        count = Math.min(Math.max(0, count), kDefaultQueryCount);

        let isActive = url.searchParams.get("status");

        let getAllRecord =
            url.searchParams.has("all") &&
            convertToBoolean(url.searchParams.get("all"));

        let searchOrderBy: ArrangeBy = "Created";

        if (url.searchParams.has("by")) {
            let searchParamValue =
                String(url.searchParams.get("by")) || String();
            searchOrderBy = ["LongUrl", "ShortUrl", "Clicks", "Title"].includes(
                searchParamValue,
            )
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

        if (searchOrderBy == "LongUrl") {
            orderBy = {
                LongUrl: searchOrder,
            };
        } else if (searchOrderBy == "ShortUrl") {
            orderBy = {
                ShortUrl: searchOrder,
            };
        } else if (searchOrderBy == "Title") {
            orderBy = {
                Title: searchOrder,
            };
        }

        let whereClause: Prisma.UrlsWhereInput = {
            UserId: userId,

            ...(search && {
                OR: [
                    {
                        LongUrl: {
                            contains: search,
                            mode: "insensitive",
                        },
                    },
                    {
                        ShortUrl: {
                            contains: search,
                            mode: "insensitive",
                        },
                    },
                    {
                        Title: {
                            contains: search,
                            mode: "insensitive",
                        },
                    },
                ],
            }),
        };

        if (isActive) {
            if (convertToBoolean(isActive) === true) {
                whereClause.IsActive = true;
            } else if (convertToBoolean(isActive) === false) {
                whereClause.IsActive = false;
            }
        }

        let [totalItems, urls] = await prismaClient.$transaction([
            prismaClient.urls.count({ where: whereClause }),
            prismaClient.urls.findMany({
                where: whereClause,
                orderBy: orderBy,
                select: $Types.Url,
                take: !getAllRecord ? count : kDefaultQueryCount,
                skip: !getAllRecord ? getSkippedPrismaVale(page, count) : 0,
            }),
        ]);

        let pageData = humps.camelizeKeys(
            urls.map(({ History, ...otherData }) => ({
                ...otherData,
            })),
        );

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

UrlRoute.post(
    "/",
    asyncHandler(async (req: Request, res: Response) => {
        let userId = req.store.get(kUserIdStoreKey);

        let body: UrlShortnerPostBody = req.body;

        let now = new Date();

        if (!body.parentUrl) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.LongUrlMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let isCustom = convertToBoolean(body.isCustom);

        if (isCustom) {
            if (!body.customSlug) {
                let { message, errorCode, statusCode } = HandleServerError(
                    ErrorType.CustomSlugMissing,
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

        let url = body.parentUrl.toString();

        type UrlTxData = Prisma.UrlsGetPayload<{ select: typeof $Types.Url }>;

        let transact: TxResult<UrlTxData>;

        try {
            let data = await prismaClient.$transaction(
                async (tx) => {
                    let longUrlExist = await tx.urls.findFirst({
                        where: {
                            UserId: userId,
                            LongUrl: url,
                        },
                        select: {
                            Id: true,
                            LongUrl: true,
                            ShortUrl: true,
                            Clicks: true,
                            IsActive: true,
                            ExpiresAt: true,
                            IsCustom: true,
                        },
                    });

                    if (longUrlExist) {
                        throw new TxAbort(ErrorType.UrlAlreadyExist);
                    }

                    let activeSub = await checkUserActiveSubscription(
                        userId,
                        tx,
                        isCustom,
                    );

                    if (!activeSub.ok) {
                        throw new TxAbort(activeSub.error);
                    }

                    let expiration = isValidDate(body.expiration)
                        ? toDateNative(body.expiration)
                        : null;

                    let registerUrl = await tx.urls.create({
                        data: {
                            UserId: userId,
                            LongUrl: url,
                            ExpiresAt:
                                expiration ??
                                addHours(now, kDefaultLinkExpirationTimeHR),
                            ShortUrl: body.customSlug ?? `Temp-${uuidv4()}`,
                            Title: body.title,
                        },
                        select: {
                            Id: true,
                        },
                    });

                    let shortUrlCode = `${base62Encode(registerUrl.Id)}${nanoid(4)}`;

                    let updateUrls = await tx.urls.update({
                        where: {
                            Id: registerUrl.Id,
                        },
                        data: {
                            ShortUrl: isCustom ? body.customSlug : shortUrlCode,
                            IsActive: true,
                            IsCustom: isCustom,
                        },
                        select: $Types.Url,
                    });

                    return updateUrls;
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
                    errorType: ErrorType.UrlAlreadyExist,
                };
            } else if (["P2034", "P2025"].includes(err.code)) {
                transact = {
                    ok: false,
                    errorType: ErrorType.RecordStateChanged,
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

        let newUrl = transact.data;

        let pageData = {
            Id: newUrl.Id,
            Title: newUrl.Title,
            LongUrl: newUrl.LongUrl,
            ShortUrl: `${kBaseUrl}/${newUrl.ShortUrl}`,
            Clicks: newUrl.Clicks,
            IsActive: newUrl.IsActive,
            Expiration: newUrl.ExpiresAt,
            Created: newUrl.Created,
        };

        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                humps.camelizeKeys(pageData),
                undefined,
            ),
        );
    }),
);

UrlRoute.delete(
    "/",
    asyncHandler(async (req: Request, res: Response) => {
        let body = req.body;
        let userId = req.store.get(kUserIdStoreKey);

        let deleted = await prismaClient.urls.deleteMany({
            where: {
                Id: {
                    in: body.urlIds,
                },
                UserId: userId,
            },
        });
        res.status(200).json(
            systemResponse(true, kDefaultSuccessMessage, deleted, undefined),
        );
    }),
);

UrlRoute.use("/", UrlIDRoute);

export default UrlRoute;
