import express, { type Request, type Response } from "express";
import {
    kDefaultRateLimitMaxRequest,
    kDefaultWindowSeconds,
} from "../../../constants/index.js";
import {
    rateLimiter,
    v1AuthMiddleware,
    userRolePermit,
} from "../../../middleware/index.js";
import AdminUserRoute from "./users/index.js";
import AdminPlanRoute from "./plan/index.js";
import AdminDashboardRoute from "./dashboard.js";
import AdminPaymentRoute from "./payment/index.js";

const AdminRoute = express.Router();

AdminRoute.use(v1AuthMiddleware());
AdminRoute.use(userRolePermit());
AdminRoute.use(rateLimiter(kDefaultRateLimitMaxRequest, kDefaultWindowSeconds));

AdminRoute.use("/user", AdminUserRoute);
AdminRoute.use("/plan", AdminPlanRoute);
AdminRoute.use("/dashboard", AdminDashboardRoute);
AdminRoute.use("/payment", AdminPaymentRoute);

export default AdminRoute;
