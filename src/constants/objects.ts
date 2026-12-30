import type { CookieOptions } from "express";
import { kDefaultRefreshTokenExpiration } from "./index.js";

export const kHttpOnlyCookieOption: CookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/api/v1/auth/refresh",
    maxAge: kDefaultRefreshTokenExpiration,
};
