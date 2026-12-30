import jwt from "jsonwebtoken";
import "./bigint.js";
import { BASE62 } from "../constants/index.js";
import { ErrorType } from "../constants/index.js";

if (!process.env.JWT_SECRET) {
    throw new Error(
        "JWT_SECRET is undefined, generate one and declare it in .env",
    );
}

const JWT_SECRET = process.env.JWT_SECRET;

export function decodeJwtToken(token: string): {
    value?: string;
    error?: string;
} {
    const payload = jwt.verify(token, JWT_SECRET) as { value: string };

    if (!payload?.value) {
        return { error: "invalid token" };
    }

    return { value: payload.value };
}

export function generateJwtToken(value: string, expiresIn?: string): string {
    const jwtPayload = { value };

    if (expiresIn) {
        const options = { expiresIn };
        return jwt.sign(jwtPayload, JWT_SECRET, {
            // a way to improve this is to add an algorithm to the jwt sigining
            expiresIn: expiresIn as any,
        });
    } else {
        return jwt.sign(jwtPayload, JWT_SECRET);
    }
}

export function base62Encode(num: number): string {
    if (num === 0) return "0";

    let result = "";
    while (num > 0) {
        let remainder = num % 62;
        result = BASE62[remainder] + result;
        num = Math.floor(num / 62);
    }
    return result;
}

export function base62Decode(str: string): number {
    let num = 0;
    for (const char of str) {
        const index = BASE62.indexOf(char);
        num = num * 62 + index;
    }
    return num;
}
export function cleanUrl(url: string) {
    if (!url) return null;
    try {
        return new URL(url);
    } catch {
        try {
            return new URL("https://", url);
        } catch {
            return null;
        }
    }
}
export function convertToBoolean(value: any) {
    if (typeof value == "boolean") return value;
    if (typeof value == "number") return value !== 0;
    if (value === null) return false;

    if (typeof value == "string") {
        switch (value.trim().toLowerCase()) {
            case "true":
            case "t":
            case "1":
            case "yes":
            case "y":
            case "on":
                return true;
            case "false":
            case "f":
            case "0":
            case "no":
            case "n":
            case "off":
                return false;
        }
    }

    if (typeof value == "number") {
        return value !== 0;
    }

    return Boolean(value);
}

export function getSkippedPrismaVale(page: number, count: number): number {
    return Math.max((page - 1) * count, 0);
}

export function getReferrerSource(value: string | null): string {
    if (!value) return "Default";
    let referrer = new URL(value).hostname.replace("/^www./", "");
    return referrer;
}

export function toId(value: any) {
    if (typeof value !== "number" && typeof value !== "string") return null;

    let id = Number(value);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
        return null;
    }
    return id;
}

export function parseMoneyAmount(
    value: number | string | bigint,
    minimum: bigint = 1n,
): bigint | null {
    if (typeof value === "number") {
        if (!Number.isSafeInteger(value)) return null;
    } else if (typeof value === "string") {
        value = value.trim();

        if (!/^\d+$/.test(value)) return null;
    }

    const amount = BigInt(value);

    return amount >= minimum && amount <= 9223372036854775807n ? amount : null;
}

export function parseCurrencyAmount(
    value: number | string | bigint,
    minimum: bigint = 0n,
): bigint | null {
    if (typeof value === "number") {
        if (
            !Number.isFinite(value) ||
            Math.abs(value) > Number.MAX_SAFE_INTEGER
        )
            return null;
        value = value.toString();
    } else if (typeof value === "bigint") {
        value = value.toString();
    } else if (typeof value === "string") {
        value = value.trim();
    } else {
        return null;
    }

    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;

    const [integer = "0", fraction = ""] = value.split(".");
    const kobo = BigInt(integer) * 100n + BigInt(fraction.padEnd(2, "0"));

    return kobo >= minimum && kobo <= 9223372036854775807n ? kobo : null;
}

export function convertToPaytackAmount(amount: bigint): number {
    if (amount > BigInt(Number.MAX_SAFE_INTEGER) || amount < 1n) {
        throw new Error("Amount out of range for Paystack");
    }
    return Number(amount);
}

export function isValidDate(input: any) {
    if (input == null || input === "") return false;
    if (input instanceof Date) {
        return !Number.isNaN(input.getTime());
    }
    if (typeof input === "number") {
        return !Number.isNaN(new Date(input).getTime());
    }
    if (typeof input !== "string") {
        return false;
    }
    if (!/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(input)) {
        return false;
    }

    // Check the written calendar date before parsing any time-zone offset.
    const datePart = input.slice(0, 10);
    const calendarDate = new Date(`${datePart}T00:00:00.000Z`);
    if (Number.isNaN(calendarDate.getTime())) {
        return false;
    }
    if (calendarDate.toISOString().slice(0, 10) !== datePart) {
        return false;
    }

    const date = new Date(input);
    return !Number.isNaN(date.getTime());
}

export function toDateNative(value: any) {
    return new Date(value);
}

export type TxErrorType = (typeof ErrorType)[keyof typeof ErrorType];
export class TxAbort extends Error {
    constructor(public readonly errorType: TxErrorType) {
        super(String(errorType));
    }
}

export type TxResult<T> =
    | { ok: true; data: T }
    | { ok: false; errorType: TxErrorType };

export * from "./paystack.js";
export * from "./sendResponse.js";
export * from "./prismaClient.js";
export * from "./email.js";
export * from "./redis.js";
export * from "./backup.js";
