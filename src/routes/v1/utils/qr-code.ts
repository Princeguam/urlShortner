import express from "express";
import type { Request, Response } from "express";
import asyncHandler from "express-async-handler";
import { prismaClient, systemResponse } from "../../../utilities/index.js";
import {
    ErrorType,
    HandleServerError,
    kBaseUrl,
} from "../../../constants/index.js";
import QRCode from "qrcode";

const QRCodeRoute = express.Router();

// THE ENDPOINT SHOULD SUPPORT DOWNLOADING THE QR CODE
QRCodeRoute.get(
    "/:shortCode",
    asyncHandler(async (req: Request, res: Response) => {
        let shortCode = req.params.shortCode?.toString();

        if (!shortCode) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlExpired,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let url = await prismaClient.urls.findFirst({
            where: {
                ShortUrl: shortCode,
            },
            select: {
                Id: true,
                IsActive: true,
                ShortUrl: true,
            },
        });

        if (!url) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlExpired,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        if (!url.IsActive) {
            let { message, errorCode, statusCode } = HandleServerError(
                ErrorType.UrlExpired,
            );
            res.status(statusCode).json(
                systemResponse(false, message, undefined, errorCode),
            );
            return;
        }

        let shortLink = `${kBaseUrl}/${url.ShortUrl}`;

        let bgColour = req.query.bgColour
            ? String(`#${req.query.bgColour}`)
            : "#FFFDF9";
        let fgColour = req.query.fgColour
            ? String(`#${req.query.fgColour}`)
            : "#300606";

        let size = req.query.size ? Number(req.query.size) : 128;

        let format = req.query.format === "svg" ? "svg" : "png";

        res.set("Cache-Control", "public, max-age=31536000, immutable");

        if (format === "svg") {
            let svg = await QRCode.toString(shortLink, {
                type: "svg",
                margin: 2,
                color: { dark: fgColour, light: bgColour },
            });
            res.type("image/svg+xml");
            if (req.query.download) {
                res.set(
                    "Content-Disposition",
                    `attachment; filename="${shortCode}-qr.svg"`,
                );
            }
            res.send(svg);
        }

        res.type("png");
        let png = await QRCode.toFileStream(res, shortLink, {
            errorCorrectionLevel: "M",
            width: size,
        });
        if (req.query.download) {
            res.set(
                "Content-Disposition",
                `attachment; filename="${shortCode}-qr.png"`,
            );
        }

        res.send(png);
    }),
);

export default QRCodeRoute;
