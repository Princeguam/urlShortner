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
    kUserRoleStoreKey,
    kDefaultSaltRounds,
} from "../../../constants/index.js";
import humps from "humps";
import {
    rateLimiter,
    v1AuthMiddleware,
    cache,
    invalidateCache,
} from "../../../middleware/index.js";
import { compare, hash } from "bcrypt";
interface PasswordChangeRequestBody {
    oldPassword: string;
    newPassword: string;
}

const ProfileRoute = express.Router();

ProfileRoute.use(v1AuthMiddleware());

ProfileRoute.get(
    "/",
    // cache({ ttlSeconds: 60 }),
    asyncHandler(async (req: Request, res: Response) => {
        let userId = req.store.get(kUserIdStoreKey);

        let profile = await prismaClient.users.findFirst({
            where: {
                Id: userId,
            },
            select: {
                Id: true,
                IsActive: true,
                Username: true,
                Email: true,
                EmailVerified: true,
                IsDeleted: true,
                AvatarUrl: true,
                Created: true,
            },
        });

        if (!profile || profile.IsActive === false) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UserUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }
        if (profile.IsDeleted) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UserDeactivated,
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
                humps.camelizeKeys(profile),
                undefined,
            ),
        );
    }),
);

ProfileRoute.put(
    "/setting",
    asyncHandler(async (req: Request, res: Response) => {
        let userId = req.store.get(kUserIdStoreKey);

        let body: PasswordChangeRequestBody = req.body;

        if (!body.oldPassword) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.OldPasswordMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }
        if (!body.newPassword) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.NewPasswordMissing,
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
            select: {
                Id: true,
                IsActive: true,
                IsDeleted: true,
                Password: true,
            },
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

        if (!user.IsActive) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UserUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (user.IsDeleted) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UserDeactivated,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let validPassword = await compare(body.oldPassword, user.Password);

        if (!validPassword) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.IncorrectPassword,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let hashedPassword = await hash(body.newPassword, kDefaultSaltRounds);

        await prismaClient.users.update({
            where: { Id: userId },
            data: { Password: hashedPassword },
            select: { Id: true },
        });

        res.status(200).json(
            systemResponse(true, kDefaultSuccessMessage, null, undefined),
        );
    }),
);

ProfileRoute.put(
    "/",
    asyncHandler(async (req: Request, res: Response) => {
        let userId = req.store.get(kUserIdStoreKey);

        let body = req.body;

        let profile = await prismaClient.users.findFirst({
            where: {
                Id: userId,
            },
            select: $Types.User,
        });

        if (!profile || profile.IsActive === false) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UserUnavailable,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }
        if (profile.IsDeleted) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UserDeactivated,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (body.email) {
            let emailExist = await prismaClient.users.findFirst({
                where: {
                    Id: {
                        not: userId,
                    },
                    Email: body.email,
                },
            });

            if (emailExist) {
                let { message, errorCode, statusCode } = HandleServerError(
                    ErrorType.EmailAlreadyExist,
                );
                res.status(statusCode).json(
                    systemResponse(false, message, undefined, errorCode),
                );
                return;
            }
        }

        if (body.username) {
            let usernameExist = await prismaClient.users.findFirst({
                where: {
                    Id: {
                        not: userId,
                    },
                    Username: body.username,
                },
            });

            if (usernameExist) {
                let { message, errorCode, statusCode } = HandleServerError(
                    ErrorType.UsernameAlreadyExist,
                );
                res.status(statusCode).json(
                    systemResponse(false, message, undefined, errorCode),
                );
                return;
            }
        }

        let updatedProfile = await prismaClient.users.update({
            where: {
                Id: userId,
            },
            data: {
                Username: body.username ?? profile.Username,
                Email: body.email ?? profile.Email,
                IsActive: body.isActive
                    ? convertToBoolean(body.isActive)
                    : profile.IsActive,
                AvatarUrl: body.avatarUrl ?? profile.AvatarUrl,
            },
            select: $Types.User,
        });

        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                humps.camelizeKeys(updatedProfile),
                undefined,
            ),
        );
    }),
);

// ADD THAT WHEN DELETING A USER, A SOFT DELETE IS WHAT IS TO BE APPLIED NOT TO DELETE THE USERS DATA COMPLETELY

ProfileRoute.get(
    "/analytics",
    asyncHandler(async (req: Request, res: Response) => {
        let userId = req.store.get(kUserIdStoreKey);

        // for the profile analytics, the

        res.status(200).json(
            systemResponse(true, kDefaultSuccessMessage, null, undefined),
        );
    }),
);

export default ProfileRoute;
