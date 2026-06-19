import { Router } from "express";
import { VerificationController } from "../controllers/VerificationController";

const verificationRouter = Router();
const verificationController = new VerificationController();

verificationRouter.post("/verify", verificationController.verifyBooking.bind(verificationController));
verificationRouter.post("/verify/walk-in", verificationController.walkInVerification.bind(verificationController));
verificationRouter.post("/verify/revoke", verificationController.revokeVerification.bind(verificationController));
verificationRouter.post("/verify/companion", verificationController.verifyCompanion.bind(verificationController));
verificationRouter.get("/verifications", verificationController.getVerificationHistory.bind(verificationController));
verificationRouter.get("/verifications/summary", verificationController.getVerificationSummary.bind(verificationController));
verificationRouter.get("/settlements/summary", verificationController.getSettlementSummary.bind(verificationController));
verificationRouter.post("/settlements/reconcile", verificationController.performReconciliation.bind(verificationController));
verificationRouter.post("/reports", verificationController.generateReport.bind(verificationController));
verificationRouter.get("/reports", verificationController.getReports.bind(verificationController));
verificationRouter.get("/reports/:id", verificationController.getReport.bind(verificationController));
verificationRouter.post("/settlements/:id/settle", verificationController.markSettled.bind(verificationController));

export default verificationRouter;
