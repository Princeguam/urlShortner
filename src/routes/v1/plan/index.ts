import express, { type Request, type Response } from "express";
import asyncHandler from "express-async-handler";
import {
    systemResponse,
    prismaClient,
    convertToBoolean,
} from "../../../utilities/index.js";
import {
    $Types,
    ErrorType,
    HandleServerError,
    kDefaultSuccessMessage,
} from "../../../constants/index.js";
import humps from "humps";

const PlanRoute = express.Router();

PlanRoute.get(
    "/",
    asyncHandler(async (req: Request, res: Response) => {
        // let userId = req.store.get(kUserIdStoreKey);

        let planExist = await prismaClient.plan.findMany({
            where: {
                IsActive: true,
            },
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

export default PlanRoute;
