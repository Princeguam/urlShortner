import express, { type Request, type Response } from "express";
import asyncHandler from "express-async-handler";
import {
    systemResponse,
    prismaClient,
    generateJwtToken,
    decodeJwtToken,
    sendEmail,
} from "../../../utilities/index.js";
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
} from "../../../constants/index.js";
import { hash } from "bcrypt";
import * as uuid from "uuid";
import { addDays, addMinutes, isAfter } from "date-fns";
import * as humps from "humps";
import { rateLimiter } from "../../../middleware/index.js";
import { publish } from "../../../worker/producer.js";
import { kHttpOnlyCookieOption } from "../../../constants/objects.js";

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
                ErrorType.PasswordMissing,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        // const roleMap = {
        //     user: $Enums.Role.USER,
        //     admin: $Enums.Role.ADMIN,
        // };

        // const roleBody = body.role?.toLowerCase();

        // const role =
        //     roleBody && roleBody in roleMap
        //         ? roleMap[roleBody as keyof typeof roleMap]
        //         : undefined;

        // if (!role) {
        //     let { message, errorCode, statusCode } = HandleServerError(
        //         ErrorType.InvalidRole,
        //     );
        //     res.status(statusCode).json(
        //         systemResponse(false, message, undefined, errorCode),
        //     );
        //     return;
        // }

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

        let planExist = await prismaClient.plan.findUnique({
            where: {
                Name: $Enums.PlanType.Free,
            },
            select: {
                Id: true,
                Name: true,
                Price: true,
            },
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

        let transactionResult = await prismaClient.$transaction(async (tx) => {
            let user = await tx.users.create({
                data: {
                    Username: body.username,
                    Email: body.email,
                    Password: hashedPassword,
                    Role: $Enums.Role.USER,
                },
                select: {
                    Id: true,
                    Role: true,
                    EmailVerified: true,
                },
            });

            let subscription = await tx.subscription.create({
                data: {
                    UserId: user.Id,
                    PlanId: planExist.Id,
                    PlanName: planExist.Name,
                    PlanPrice: planExist.Price,
                    BillingCycle: $Enums.BillingCycle.Monthly,
                    IsActive: true,
                },
            });
            return { user, subscription };
        });

        let now = new Date();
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

        let expiration = refreshTokenExpiration;

        await prismaClient.userSessions.create({
            data: {
                Id: sessionId,
                UserId: transactionResult.user.Id,
                RefreshToken: refreshToken,
                Expiration: refreshTokenExpiration,
            },
        });

        //EMAIL VERIFICATION SENDING
        let emailVerificationToken = uuid.v4();
        let emailTokenExpiration = addMinutes(now, 15);

        await prismaClient.userToken.create({
            data: {
                UserId: transactionResult.user.Id,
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
                {
                    accessToken: accessToken,
                    expiresIn: expiration.getTime(),
                    role: transactionResult.user.Role,
                },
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
