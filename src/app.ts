import "reflect-metadata";
import express, { Application, Request, Response, NextFunction } from "express";
import bookingRouter from "./routes/booking.routes";
import capacityRouter from "./routes/capacity.routes";
import verificationRouter from "./routes/verification.routes";
import { initializeDatabase } from "./config/database";
import logger from "./config/logger";
import { BookingService } from "./services/BookingService";

const app: Application = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req: Request, res: Response, next: NextFunction) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.get("User-Agent"),
  });
  next();
});

app.use("/api", bookingRouter);
app.use("/api", capacityRouter);
app.use("/api", verificationRouter);

app.get("/health", (req: Request, res: Response) => {
  res.status(200).json({
    status: "ok",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  logger.error("Unhandled error", {
    error: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
  });

  res.status(err.statusCode || 500).json({
    code: err.code || "INTERNAL_ERROR",
    message: err.message || "Internal server error",
  });
});

let bookingService: BookingService;
let expirationInterval: NodeJS.Timeout;

async function startServer(): Promise<void> {
  try {
    await initializeDatabase();

    bookingService = new BookingService();

    expirationInterval = setInterval(async () => {
      try {
        const expired = await bookingService.expireBookings();
        if (expired > 0) {
          logger.info(`Expired ${expired} bookings`);
        }
      } catch (error) {
        logger.error("Error expiring bookings", { error });
      }
    }, 60 * 1000);

    app.listen(PORT, () => {
      logger.info(`Server is running on port ${PORT}`);
      console.log(`🚀 Lounge Booking System running on http://localhost:${PORT}`);
      console.log(`📊 Health check: http://localhost:${PORT}/health`);
    });
  } catch (error) {
    logger.error("Failed to start server", { error });
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

process.on("SIGTERM", () => {
  logger.info("SIGTERM received, shutting down gracefully");
  if (expirationInterval) {
    clearInterval(expirationInterval);
  }
  process.exit(0);
});

process.on("SIGINT", () => {
  logger.info("SIGINT received, shutting down gracefully");
  if (expirationInterval) {
    clearInterval(expirationInterval);
  }
  process.exit(0);
});

startServer();

export default app;
