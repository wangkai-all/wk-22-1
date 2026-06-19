import { Router } from "express";
import { BookingController } from "../controllers/BookingController";

const bookingRouter = Router();
const bookingController = new BookingController();

bookingRouter.post("/bookings", bookingController.createBooking.bind(bookingController));
bookingRouter.delete("/bookings/:id", bookingController.cancelBooking.bind(bookingController));
bookingRouter.get("/bookings/:id", bookingController.getBooking.bind(bookingController));
bookingRouter.get("/bookings", bookingController.getUserBookings.bind(bookingController));
bookingRouter.post("/eligibility", bookingController.checkEligibility.bind(bookingController));
bookingRouter.get("/users/:userId/benefits", bookingController.getUserBenefits.bind(bookingController));

export default bookingRouter;
