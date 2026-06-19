import Joi from "joi";

export const createBookingSchema = Joi.object({
  userId: Joi.string().required(),
  loungeId: Joi.string().required(),
  timeSlotId: Joi.string().required(),
  flightDetails: Joi.object({
    pnr: Joi.string().required(),
    firstName: Joi.string().required(),
    lastName: Joi.string().required(),
    flightNumber: Joi.string().required(),
    airlineCode: Joi.string().required(),
    cabinClass: Joi.string().valid("first", "business", "premium_economy", "economy").required(),
    departureAirport: Joi.string().required(),
    arrivalAirport: Joi.string().required(),
    departureTime: Joi.date().required(),
    arrivalTime: Joi.date().required(),
  }).optional(),
  cardDetails: Joi.object({
    cardNumber: Joi.string().required(),
    cardHolderName: Joi.string().required(),
    cardBrand: Joi.string().required(),
    cardLevel: Joi.string().required(),
    cardIssuer: Joi.string().required(),
  }).optional(),
  benefitType: Joi.string().optional(),
  companionCount: Joi.number().integer().min(0).default(0),
  childCount: Joi.number().integer().min(0).default(0),
  childAges: Joi.array().items(Joi.number().integer().min(0)).default([]),
  useWaitlist: Joi.boolean().default(true),
});

export const verifyBookingSchema = Joi.object({
  bookingId: Joi.string().required(),
  verifierId: Joi.string().required(),
  verificationMethod: Joi.string().required(),
  pnrVerified: Joi.boolean().default(false),
  cardVerified: Joi.boolean().default(false),
  idVerified: Joi.boolean().default(false),
  boardingPassVerified: Joi.boolean().default(false),
});

export const cancelBookingSchema = Joi.object({
  bookingId: Joi.string().required(),
  reason: Joi.string().optional(),
});

export const eligibilityCheckSchema = Joi.object({
  userId: Joi.string().required(),
  loungeId: Joi.string().required(),
  timeSlotId: Joi.string().required(),
  flightDetails: Joi.object().optional(),
  cardDetails: Joi.object().optional(),
  companionCount: Joi.number().integer().min(0).default(0),
  childCount: Joi.number().integer().min(0).default(0),
  childAges: Joi.array().items(Joi.number()).default([]),
});
