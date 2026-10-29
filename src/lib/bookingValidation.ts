
import { z } from 'zod'

/**
 * Driver cancellation request validation schema.
 * Requires a reason between 3 and 500 characters.
 */
export const driverCancellationSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Please provide a reason with at least 3 characters.')
    .max(500, 'Reason cannot exceed 500 characters.'),
})

export type DriverCancellationInput = z.infer<typeof driverCancellationSchema>

/**
 * Owner booking form validation schema fragment for urgency.
 */
export const urgentBookingSchema = z.object({
  is_urgent: z.boolean().default(false),
})

export type UrgentBookingInput = z.infer<typeof urgentBookingSchema>

/**
 * Full booking form validation schema with urgent toggle.
 */
export const bookingFormSchema = z.object({
  is_urgent: z.boolean().default(false),
  pickupArea: z.string().min(1, 'Pickup area is required'),
  dropoffArea: z.string().min(1, 'Dropoff area is required'),
  city: z.string().min(1, 'City is required'),
  date: z.string().min(1, 'Date is required'),
  time: z.string().min(1, 'Time is required'),
  notes: z.string().default(''),
})

export type BookingFormInput = z.infer<typeof bookingFormSchema>
