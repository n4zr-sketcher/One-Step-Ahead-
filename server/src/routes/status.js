import { Router } from "express";
import { health, readiness } from "../controllers/status.js";

export const statusRoutes = Router();
statusRoutes.get("/health", health);
statusRoutes.get("/ready", readiness);
