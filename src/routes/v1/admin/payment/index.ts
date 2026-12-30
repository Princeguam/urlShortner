import express, { type Request, type Response } from "express";
import asyncHandler from "express-async-handler";
import {
    systemResponse,
    prismaClient,
    convertToBoolean,
    Prisma,
    getSkippedPrismaVale,
    toId,
} from "../../../../utilities/index.js";
import {
    ErrorType,
    HandleServerError,
    kUserEmailStoreKey,
    kUsernameStoreKey,
    kUserSessionIdStoreKey,
    kDefaultSuccessMessage,
    kUserIdStoreKey,
    kBaseUrl,
    kDefaultRateLimitMaxRequest,
    kDefaultWindowSeconds,
    kDefaultSearchQuery,
    kDefaultQueryCount,
    kDefaultQueryPage,
    $Types,
    $Enums,
} from "../../../../constants/index.js";
import humps from "humps";
import { addDays, addHours, isAfter } from "date-fns";

const AdminPaymentRoute = express.Router();

type ArrangeBy = "Username" | "Email" | "Reference" | "Created";

type ArrangeOrder = "asc" | "desc";

type QueryOrderByObject = Partial<Record<ArrangeBy, ArrangeOrder>>;

AdminPaymentRoute.get(
    "/all",
    asyncHandler(async (req: Request, res: Response) => {
        let userId = req.store.get(kUserIdStoreKey);

        let url = new URL(req.url || String(), `http://${req.headers.host}`);
        let search = url.searchParams.get("search") || kDefaultSearchQuery;
        let page = Number(url.searchParams.get("page") || kDefaultQueryPage);
        page = !isNaN(page) ? page : kDefaultQueryPage;

        let count = Number(url.searchParams.get("count") || kDefaultQueryCount);
        count = !isNaN(count) ? count : kDefaultQueryCount;
        count = Math.min(Math.max(0, count), kDefaultQueryCount);

        let status = url.searchParams.get("status");

        let getAllRecord =
            url.searchParams.has("all") &&
            convertToBoolean(url.searchParams.get("all"));

        let searchOrderBy: ArrangeBy = "Created";

        if (url.searchParams.has("by")) {
            let searchParamValue =
                String(url.searchParams.get("by")) || String();
            searchOrderBy = [
                "Username",
                "Email",
                "Reference",
                "Title",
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

        let orderBy: Prisma.PaymentsOrderByWithRelationInput = {
            [searchOrderBy]: searchOrder,
        };

        if (searchOrderBy == "Username") {
            orderBy = {
                User: {
                    Username: searchOrder,
                },
            };
        } else if (searchOrderBy == "Email") {
            orderBy = {
                User: { Email: searchOrder },
            };
        } else if (searchOrderBy == "Reference") {
            orderBy = {
                Reference: searchOrder,
            };
        }

        let whereClause: Prisma.PaymentsWhereInput = {
            ...(search && {
                OR: [
                    {
                        User: {
                            Username: {
                                contains: search,
                                mode: "insensitive",
                            },
                        },
                    },
                    {
                        User: {
                            Email: {
                                contains: search,
                                mode: "insensitive",
                            },
                        },
                    },
                    {
                        Reference: {
                            contains: search,
                            mode: "insensitive",
                        },
                    },
                ],
            }),
        };

        let [totalItems, payments] = await prismaClient.$transaction([
            prismaClient.payments.count({ where: whereClause }),
            prismaClient.payments.findMany({
                where: whereClause,
                orderBy: orderBy,
                select: $Types.Payment,
                take: !getAllRecord ? count : kDefaultQueryCount,
                skip: !getAllRecord ? getSkippedPrismaVale(page, count) : 0,
            }),
        ]);

        let pageData = humps.camelizeKeys(payments);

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

AdminPaymentRoute.get(
    "/stats",
    asyncHandler(async (req: Request, res: Response) => {
        let [success, pending, failed] = await Promise.all([
            prismaClient.payments.aggregate({
                where: {
                    Status: $Enums.PaymentStatus.SUCCESS,
                },
                _count: { _all: true },
                _sum: {
                    Amount: true,
                },
            }),
            prismaClient.payments.count({
                where: {
                    Status: $Enums.PaymentStatus.PENDING,
                },
            }),
            prismaClient.payments.count({
                where: {
                    Status: $Enums.PaymentStatus.FAILED,
                },
            }),
        ]);

        let total = success._sum.Amount ?? 0n;
        let stats = {
            total: total,
            stats: {
                success: success._count._all ?? 0,
                pending: pending,
                failed: failed,
            },
        };

        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                humps.camelizeKeys(stats),
                undefined,
            ),
        );
    }),
);

export default AdminPaymentRoute;
