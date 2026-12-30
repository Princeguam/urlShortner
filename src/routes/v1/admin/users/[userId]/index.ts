import express, { type Request, type Response } from "express";
import asyncHandler from "express-async-handler";
import {
    systemResponse,
    prismaClient,
    convertToBoolean,
    Prisma,
    getSkippedPrismaVale,
    toId,
} from "../../../../../utilities/index.js";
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
} from "../../../../../constants/index.js";
import humps from "humps";
import { addDays, addHours, isAfter } from "date-fns";

const AdminUserIDRoute = express.Router();

AdminUserIDRoute.get(
    "/:userId",
    asyncHandler(async (req: Request, res: Response) => {
        let userId = toId(req.params.userId);

        if (!userId) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UserIdMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let user = await prismaClient.users.findFirst({
            where: {
                Id: userId,
            },
            select: $Types.User,
        });

        if (!user) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UserUnavailable,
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
                humps.camelizeKeys(user),
                undefined,
            ),
        );
    }),
);

export default AdminUserIDRoute;
