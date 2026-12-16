import express from "express";
import UploadFileRoute from "./upload-file.js";
import QRCodeRoute from "./qr-code.js";

const UtilsRoute = express.Router();

UtilsRoute.use("/upload-file", UploadFileRoute);
UtilsRoute.use("/qr", QRCodeRoute);

export default UtilsRoute;
