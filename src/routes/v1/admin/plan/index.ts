import express, { type Request, type Response } from "express";
import asyncHandler from "express-async-handler";
import {
    systemResponse,
    prismaClient,
    convertToBoolean,
    parseMoneyAmount,
    parseCurrencyAmount,
} from "../../../../utilities/index.js";
import {
    $Types,
    ErrorType,
    HandleServerError,
    kDefaultSuccessMessage,
    $Enums,
} from "../../../../constants/index.js";
import humps from "humps";
import AdminPlanIDRoute from "./[planId]/index.js";

const AdminPlanRoute = express.Router();

interface PlanRequestBody {
    name: string;
    price: bigint;
    maxClicks: number;
    maxUrls: number;
    customSlug: number;
    analytics: boolean;
    maxUrlPerMonth: number;
    maxQrCodePerMonth: number;
}

AdminPlanRoute.get(
    "/",
    asyncHandler(async (req: Request, res: Response) => {
        // let userId = req.store.get(kUserIdStoreKey);

        let planExist = await prismaClient.plan.findMany({
            select: $Types.Plan,
        });

        let plan = planExist;

        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                humps.camelizeKeys(plan),
                undefined,
            ),
        );
    }),
);

AdminPlanRoute.post(
    "/",
    asyncHandler(async (req: Request, res: Response) => {
        let body: PlanRequestBody = req.body || {};

        if (!body.name) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.PlanNameMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (!body.maxQrCodePerMonth) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.MaxQrPerMonthMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (!body.maxUrlPerMonth) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.MaxUrlPerMonthMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (body.price === undefined) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.PlanPriceMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let planExist = await prismaClient.plan.findUnique({
            where: {
                Name: body.name,
            },
            select: { Id: true },
        });

        if (planExist) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.PlanAlreadyExist,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let price = parseCurrencyAmount(body.price);
        if (!price) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.InvalidInput,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let plan = await prismaClient.plan.create({
            data: {
                Name: body.name,
                Price: price,
                MaxClicks: body.maxClicks,
                MaxUrls: body.maxUrls,
                CustomSlug: body.customSlug,
                Analytics: body.analytics,
                IsActive: true,
                MaxQrCodesPerMonth: body.maxQrCodePerMonth,
                MaxUrlsPerMonth: body.maxUrlPerMonth,
            },
            select: $Types.Plan,
        });
        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                humps.camelizeKeys(plan),
                undefined,
            ),
        );
    }),
);

// I WILL LIKELY NOT USE THIS BUT I'LL KEEP IT FOR NOW
AdminPlanRoute.delete(
    "/",
    asyncHandler(async (req: Request, res: Response) => {
        let body = req.body || {};
        body.planIds = body.planIds || [];

        let deleted = await prismaClient.plan.deleteMany({
            where: {
                Id: {
                    in: body.planIds,
                },
            },
        });
        res.status(200).json(
            systemResponse(true, kDefaultSuccessMessage, deleted, undefined),
        );
    }),
);

AdminPlanRoute.use("/", AdminPlanIDRoute);
export default AdminPlanRoute;
