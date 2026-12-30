import express, { type Request, type Response } from "express";
import asyncHandler from "express-async-handler";
import {
    systemResponse,
    prismaClient,
    convertToBoolean,
    parseCurrencyAmount,
} from "../../../../../utilities/index.js";
import {
    $Types,
    ErrorType,
    HandleServerError,
    kDefaultSuccessMessage,
} from "../../../../../constants/index.js";
import humps from "humps";

const AdminPlanIDRoute = express.Router();

interface PlanUpdateRequestBody {
    isActive: boolean;
    name: string | null;
    price: bigint | null;
    maxClicks: number | null;
    maxUrls: number | null;
    customSlug: number | null;
    analytics: boolean | null;
    maxUrlPerMonth: number | null;
    maxQrCodePerMonth: number | null;
}

AdminPlanIDRoute.get(
    "/:planId",
    asyncHandler(async (req: Request, res: Response) => {
        let planId = req.params.planId?.toString();

        if (!planId) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.PlanIdMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let plan = await prismaClient.plan.findFirst({
            where: {
                Id: planId,
            },
            select: $Types.Plan,
        });

        if (!plan) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.PlanUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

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

// WHEN UPDATING PLAN, SINCE IT IS PAYSTACK PLAN, THE PAYSTACK PLAN SHOULD BE UPDATED AS WELL ESPECIALLY IF THE AMOUNT IS WHAT IS EDITED
AdminPlanIDRoute.put(
    "/:planId",
    asyncHandler(async (req: Request, res: Response) => {
        let planId = req.params.planId?.toString();

        let body: PlanUpdateRequestBody = req.body || {};

        if (!planId) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.PlanIdMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let planExist = await prismaClient.plan.findFirst({
            where: {
                Id: planId,
            },
            select: $Types.Plan,
        });

        if (!planExist) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.PlanUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (body.name) {
            let planNameExist = await prismaClient.plan.findUnique({
                where: {
                    Name: body.name,
                },
                select: { Id: true },
            });

            if (planNameExist) {
                let { message, errorCode, statusCode } = HandleServerError(
                    ErrorType.PlanAlreadyExist,
                );
                res.status(statusCode).json(
                    systemResponse(false, message, undefined, errorCode),
                );
                return;
            }
        }
        let price;
        if (body.price) {
            price = parseCurrencyAmount(body.price);

            if (price === null) {
                let { message, errorCode, statusCode } = HandleServerError(
                    ErrorType.InvalidInput,
                );
                res.status(statusCode).json(
                    systemResponse(false, message, undefined, errorCode),
                );
                return;
            }
        }

        let updatePlan = await prismaClient.plan.update({
            where: {
                Id: planId,
            },
            data: {
                Name: body.name ?? planExist.Name,
                Price: price ?? planExist.Price,
                MaxClicks: body.maxClicks ?? planExist.MaxClicks,
                MaxUrls: body.maxUrls ?? planExist.MaxUrls,
                Analytics: body.analytics ?? planExist.Analytics,
                CustomSlug: body.customSlug ?? planExist.CustomSlug,
                MaxQrCodesPerMonth:
                    body.maxQrCodePerMonth ?? planExist.MaxQrCodesPerMonth,
                MaxUrlsPerMonth:
                    body.maxUrlPerMonth ?? planExist.MaxUrlsPerMonth,
                IsActive: body.isActive,
            },
            select: $Types.Plan,
        });

        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                humps.camelizeKeys(updatePlan),
                undefined,
            ),
        );
    }),
);

export default AdminPlanIDRoute;
