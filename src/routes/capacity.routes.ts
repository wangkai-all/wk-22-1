import { Router } from "express";
import { CapacityController } from "../controllers/CapacityController";

const capacityRouter = Router();
const capacityController = new CapacityController();

capacityRouter.post("/time-slots", capacityController.createTimeSlot.bind(capacityController));
capacityRouter.get("/time-slots/:id", capacityController.getTimeSlot.bind(capacityController));
capacityRouter.put("/time-slots/:id", capacityController.updateTimeSlot.bind(capacityController));
capacityRouter.get("/capacity/day/:loungeId/:date", capacityController.getDayView.bind(capacityController));
capacityRouter.get("/capacity/week/:loungeId/:startDate", capacityController.getWeekView.bind(capacityController));
capacityRouter.post("/capacity/generate", capacityController.generateTimeSlots.bind(capacityController));
capacityRouter.post("/pnr/validate", capacityController.validatePNR.bind(capacityController));
capacityRouter.post("/pnr/check-conflicts", capacityController.checkFlightConflicts.bind(capacityController));
capacityRouter.get("/capacity/overbooked", capacityController.getOverbookedSlots.bind(capacityController));

export default capacityRouter;
