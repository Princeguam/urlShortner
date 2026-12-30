import express, { type Request, type Response } from "express";
import asyncHandler from "express-async-handler";
import {
    systemResponse,
    prismaClient,
    generateJwtToken,
    decodeJwtToken,
    sendEmail,
    Prisma,
    type TxResult,
    TxAbort,
} from "../../../utilities/index.js";
// import type {
//     UsersGetPayload,
//     SubscriptionGetPayload,
// } from "../../../utilities/index.js";
import {
    HandleServerError,
    ErrorType,
    kDefaultSuccessMessage,
    type SignUpBody,
    kDefaultSaltRounds,
    kDefaultAccessTokenExpirationIn,
    kDefaultRefreshTokenExpirationIn,
    $Enums,
    kEmailverificationSubject,
    kRrefreshTokenKey,
    $Types,
} from "../../../constants/index.js";
import { hash } from "bcrypt";
import * as uuid from "uuid";
import { addDays, addMinutes, isAfter } from "date-fns";
import { rateLimiter } from "../../../middleware/index.js";
import { publish } from "../../../worker/producer.js";
import { kHttpOnlyCookieOption } from "../../../constants/objects.js";
import humps from "humps";

const SignUpRoute = express.Router();

SignUpRoute.use(rateLimiter(10, 600));

/**
 * @swagger
 * /auth/signup:
 *   post:
 *     tags:
 *       - Authentication
 *     summary: Create a user
 *     description: Create a new user and return access token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/SignupRequestBody"
 *     responses:
 *       200:
 *         description: The new user authentication data
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: "Request Successful"
 *                 data:
 *                   $ref: "#/components/schemas/Auth"
 *                 error:
 *                   $ref: "#/components/schemas/ServerError"
 *                   nullable: true
 *       400:
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: "Email already exist"
 *                 data:
 *                   $ref: "#/components/schemas/Auth"
 *                   nullable: true,
 *                   example: null
 *                 error:
 *                   $ref: "#components/schemas/ServerError"
 *       409:
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: "User Already Exist"
 *                 data:
 *                   $ref: "#/components/schemas/Auth"
 *                   nullable: true,
 *                   example: null
 *                 error:
 *                   $ref: "#components/schemas/ServerError"
 *
 *
 */

SignUpRoute.post(
    "/",
    asyncHandler(async (req: Request, res: Response) => {
        let body: SignUpBody = req.body;
        let now = new Date();

        if (!body.email) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.EmailMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }
        if (!body.password) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.PasswordMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (!body.username) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UsernameMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let usernameExistQuery = prismaClient.users.findFirst({
            where: { Username: body.username },
        });
        let emailExistQuery = prismaClient.users.findFirst({
            where: { Email: body.email },
        });

        let [usernameExist, emailExist] = await Promise.all([
            usernameExistQuery,
            emailExistQuery,
        ]);

        if (usernameExist) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UsernameAlreadyExist,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }
        if (emailExist) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.EmailAlreadyExist,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        const hashedPassword = await hash(body.password, kDefaultSaltRounds);

        type SignupTxData = {
            user: Prisma.UsersGetPayload<{ select: typeof $Types.User }>;
            subscription: Prisma.SubscriptionGetPayload<{
                select: typeof $Types.Subscription;
            }>;
        };

        let transact: TxResult<SignupTxData>;
        let startPeriod = now;
        let endPeriod = addDays(now, 30);

        try {
            let data = await prismaClient.$transaction(
                async (tx) => {
                    let planExist = await tx.plan.findUnique({
                        where: {
                            Name: $Enums.PlanType.Free,
                        },
                        select: $Types.Plan,
                    });

                    if (!planExist) {
                        throw new TxAbort(ErrorType.PlanUnavailable);
                    }

                    let user = await tx.users.create({
                        data: {
                            Username: body.username,
                            Email: body.email,
                            Password: hashedPassword,
                            Role: $Enums.Role.USER,
                        },
                        select: $Types.User,
                    });

                    let subscription = await tx.subscription.create({
                        data: {
                            UserId: user.Id,
                            PlanId: planExist.Id,
                            PlanName: planExist.Name,
                            PlanPrice: planExist.Price,
                            PlanCustomSlug: planExist.CustomSlug,
                            MaxQrCodesPerMonth: planExist.MaxQrCodesPerMonth,
                            PlanMaxMurlsPerMonth: planExist.MaxUrlsPerMonth,
                            PlanMaxUrls: planExist.MaxUrls ?? 100, // come back later to fix this when you get a clear understanding of the plan you want to stick with
                            PlanMaxClicks: planExist.MaxClicks ?? 100,
                            BillingCycle: $Enums.BillingCycle.Monthly,
                            IsActive: true,
                            Status: $Enums.SubscriptionStatus.Active,
                        },
                        select: $Types.Subscription,
                    });

                    await tx.subscriptionUsages.create({
                        data: {
                            SubscriptionId: subscription.Id,
                            PeriodStart: startPeriod,
                            PeriodEnd: endPeriod,
                        },
                    });

                    return { user, subscription };
                },
                { isolationLevel: "Serializable" },
            );

            transact = { ok: true, data: data };
        } catch (err: any) {
            if (err instanceof TxAbort) {
                transact = { ok: false, errorType: err.errorType };
            } else if (err.code === "P2002") {
                transact = { ok: false, errorType: ErrorType.UserAlreadyExist };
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

        let { user, subscription } = transact.data;

        let sessionId = uuid.v4();
        let accessTokenExpiration = addDays(now, 1);
        let refreshTokenExpiration = addDays(now, 14);

        let accessToken = generateJwtToken(
            JSON.stringify({
                sessionId: sessionId,
                expiresIn: accessTokenExpiration.getTime(),
            }),
            kDefaultAccessTokenExpirationIn,
        );

        let refreshToken = generateJwtToken(
            JSON.stringify({
                sessionId: sessionId,
                expiresIn: refreshTokenExpiration.getTime(),
                isRefreshToken: true,
            }),
            kDefaultRefreshTokenExpirationIn,
        );

        let expiration = accessTokenExpiration.getTime();

        await prismaClient.userSessions.create({
            data: {
                Id: sessionId,
                UserId: user.Id,
                RefreshToken: refreshToken,
                Expiration: refreshTokenExpiration,
            },
        });

        //EMAIL VERIFICATION SENDING
        let emailVerificationToken = uuid.v4();
        let emailTokenExpiration = addMinutes(now, 15);

        await prismaClient.userToken.create({
            data: {
                UserId: user.Id,
                Token: emailVerificationToken,
                Expiration: emailTokenExpiration,
                Type: $Enums.TokenType.EmailVerification,
            },
        });

        res.cookie(kRrefreshTokenKey, refreshToken, kHttpOnlyCookieOption); // httpOnly cookie is set here

        publish("email.send", {
            to: body.email,
            template: "verify",
            subject: kEmailverificationSubject,
            name: body.username,
            token: emailVerificationToken,
        });

        res.status(200).json(
            systemResponse(
                true,
                kDefaultSuccessMessage,
                humps.camelizeKeys({
                    ...user,
                    accessToken: accessToken,
                    expiresIn: expiration,
                }),
                undefined,
            ),
        );
    }),
);

export default SignUpRoute;

/**
 * @swagger
 * components:
 *   schemas:
 *     SignupRequestBody:
 *       type: object
 *       required:
 *         - username
 *         - email
 *         - password
 *       properties:
 *         username:
 *           type: string
 *           description: "The user's username"
 *           example: princeguam
 *         email:
 *           type: string
 *           description: "The user's email"
 *           example: example@email.com
 *         password:
 *           type: string
 *           description: "The user's password"
 *           example: password
 *
 */
