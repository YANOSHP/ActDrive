export interface Timestamp {
  toDate(): Date
  toMillis(): number
  seconds: number
  nanoseconds: number
}

export type FieldValue = any

export type UserRole = 'owner' | 'driver' | 'admin'

export type BookingStatus =
  | 'open'
  | 'booked'
  | 'started'
  | 'completed'
  | 'cancelled'
  | 'cancel_requested'
  | 'expired'

export type BookingPriority = 'normal' | 'high' | 'urgent'

export type TripType = 'local' | 'long' | 'one_way' | 'round_trip'

export type BoardType = 'own' | 't_board'

export interface RateTier {
  own: number
  t: number
}

export interface RateConfig {
  local: RateTier
  long: RateTier
  currency: string
  dayHours: number
  overtimeRatePerHour: number | null
  overtimeAfterHours: number
  updatedAt?: Timestamp | FieldValue | string
  updatedBy?: string
  updatedByName?: string
}

export type FeeCalculationType = 'fixed' | 'percentage'
export type FeeAppliesTo = 'all' | 'local' | 'long'

export interface FeeItem {
  id: string
  label: string
  description?: string
  type: FeeCalculationType // 'fixed' (in ₹) or 'percentage' (in %)
  value: number
  enabled: boolean
  appliesTo: FeeAppliesTo // 'all' | 'local' | 'long'
  isOptional?: boolean // user can toggle (e.g. optional insurance)
  asActual?: boolean // marked "as actual", 0 ₹ charged upfront
}

export interface FeeSettingsConfig {
  gstRate: number // percentage e.g. 18
  gstEnabled: boolean
  nightAllowancePerNight: number // e.g. ₹300 per night
  longTripFoodStayPerDay: number // e.g. ₹500 per day if applicable
  fees: FeeItem[]
  updatedAt?: Timestamp | FieldValue | string
  updatedBy?: string
  updatedByName?: string
}

export interface FareBreakdownItem {
  key: string
  label: string
  amount: number
  asActual?: boolean
  percentage?: number
  isDeduction?: boolean
  optional?: boolean
  selected?: boolean
}

export interface FareConfig {
  localOwnDay: number
  localTDay: number
  longOwnDay: number
  longTDay: number
  nightCharge: number
  nightStart: string
  nightEnd: string
  timezone: string
  appFee: number
  secureFee: number
  convenienceFee: number
}

export interface FareSummary {
  driverBase: number
  nightAllowance: number
  isNightPickup: boolean
  billedDays: number
  driverFare: number
  driverPay: number
  applicationFee: number
  secureFee: number
  convenienceFee: number
  totalPayable: number
  price: number
  formula: string
  isBoosted?: boolean
  boostedAt?: string
  driverAllowance?: number
  baseFare?: number
}

export interface FareCalculationInput {
  tripType: TripType
  subTripMode?: 'one_way' | 'round_trip'
  boardType?: BoardType
  startDatetime: string | Date
  endDatetime?: string | Date
  estimatedEndDatetime?: string | Date
  durationHours?: number
  durationDays?: number
  customConfig?: Partial<FareConfig>
}

export interface FareCalculationOutput {
  driverBase: number
  nightAllowance: number
  isNightPickup: boolean
  billedDays: number
  driverFare: number
  driverPay: number
  applicationFee: number
  secureFee: number
  convenienceFee: number
  totalPayable: number
  price: number
  formula: string
  fareSummary: FareSummary
}

export interface FareCalculationResult {
  baseFare: number
  driverPay: number
  driverAllowance: number
  platformFee: number
  safetyFee: number
  convenienceFee: number
  insuranceFee: number
  gstPercentage: number
  gstAmount: number
  tollParkingNote: string
  discountAmount: number
  totalPayable: number
  items: FareBreakdownItem[]
}

export type CarType =
  | 'micro'
  | 'hatchback'
  | 'crossover'
  | 'sedan'
  | 'coupe'
  | 'coupe_suv'
  | 'suv'
  | 'off_roader'
  | 'pickup'
  | 'muv'
  | 'wagon'
  | 'van'
  | 'mpv'
  | 'luxury'

export type FuelType = 'petrol' | 'diesel' | 'cng' | 'hybrid' | 'electric' | 'other'

export type Transmission = 'manual' | 'automatic'

export interface LocationPoint {
  lat: number
  lng: number
  address: string
  landmark?: string
}

export interface CarDetails {
  type: CarType
  name: string
  fuelType: FuelType
  transmission: Transmission
}

export interface SavedCar extends CarDetails {
  id: string
}

export interface TripExtension {
  id: string
  oldEnd: string
  newEnd: string
  extraFare: number
  extraDriverPay: number
  requestedBy: 'owner' | 'driver' | 'admin'
  createdAt: string
  reason?: string
  acknowledgedByDriver?: boolean
}

export type DriverStatus = 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected'
export type DocumentStatus = 'pending' | 'approved' | 'rejected'

export interface UserSettings {
  language: string
  theme: 'light' | 'dark' | 'system'
  notifications: {
    sms: boolean
    push: boolean
    email: boolean
    categories: {
      bookings: boolean
      payments: boolean
      verification: boolean
      promotions: boolean
    }
  }
  // Driver extras
  driverAvailability?: boolean
  preferredCity?: string
}

export interface UserDoc {
  uid: string
  name: string
  phone: string
  email?: string
  avatarUrl?: string
  role: UserRole
  roles?: UserRole[]
  city: string
  state?: string
  alsoServesCities?: string[]
  currentCity?: string
  currentCityUpdatedAt?: string
  homeCityUpdatedAt?: string
  whatsappOptIn?: boolean
  smsOptIn?: boolean
  sandboxJoined?: boolean
  fcmToken?: string
  savedCars?: SavedCar[]
  businessDetails?: {
    companyName?: string
    address?: string
    state?: string
    pincode?: string
    gstNumber?: string
  }
  createdAt: Timestamp
  lastLoginAt?: Timestamp
  dpdpConsentGiven?: boolean
  dpdpConsentTimestamp?: string
}

export interface DriverPersonalDetails {
  fullName: string
  dob: string
  address: string
  city: string
  state: string
  pincode: string
  emergencyName: string
  emergencyPhone: string
}

export interface DriverIdentityDetails {
  aadhaarLast4: string // Only last 4 digits stored!
  panNumber: string
}

export interface DriverLicenceDetails {
  dlNumber: string
  issueDate: string
  expiryDate: string
  vehicleClasses: string[]
}

export interface DriverVehicleDetails {
  vehicleNumber: string
  vehicleType: string
  insuranceExpiry: string
  fitnessExpiry?: string
  pucExpiry?: string
}

export interface DriverPayoutDetails {
  payoutType: 'bank' | 'upi'
  accountNumber?: string
  accountNumberMasked?: string
  ifsc?: string
  accountHolderName?: string
  upiId?: string
}

export interface DriverDoc {
  uid: string
  currentStep?: number
  status: DriverStatus
  approved: boolean
  online: boolean
  rating: number
  totalRides: number
  city?: string
  alsoServesCities?: string[]
  currentCity?: string
  currentCityUpdatedAt?: string
  homeCityUpdatedAt?: string
  whatsappOptIn?: boolean
  smsOptIn?: boolean
  sandboxJoined?: boolean

  // Legacy fields for backward compatibility
  licenceNumber?: string
  licencePhotoUrl?: string
  idPhotoUrl?: string

  personal?: DriverPersonalDetails
  identity?: DriverIdentityDetails
  licence?: DriverLicenceDetails
  hasVehicle?: boolean
  vehicle?: DriverVehicleDetails
  payout?: DriverPayoutDetails

  dpdpConsentGiven?: boolean
  dpdpConsentTimestamp?: string
  submittedAt?: Timestamp | null
  reviewedAt?: Timestamp | null
  reviewedBy?: string | null
  rejectionReason?: string | null
  createdAt?: Timestamp
  updatedAt?: Timestamp
}

export type DocumentType =
  | 'aadhaar_front'
  | 'aadhaar_back'
  | 'pan'
  | 'selfie'
  | 'dl_front'
  | 'dl_back'
  | 'rc'
  | 'insurance'
  | 'permit'
  | 'fitness'
  | 'puc'

export interface DriverDocumentItem {
  docType: DocumentType
  storagePath: string
  fileName: string
  fileSize?: number
  fileType?: string
  downloadUrl?: string
  uploadedAt: Timestamp | string
  expiryDate?: string
  status: DocumentStatus
  reviewerComment?: string
}

export interface AdminAuditLog {
  id?: string
  adminUid: string
  adminNameOrEmail: string
  action: string
  targetUid: string
  details?: Record<string, any>
  timestamp: Timestamp | string
}

export interface Booking {
  id: string
  ownerId: string
  ownerName: string
  ownerPhone?: string
  driverId: string | null
  driverName: string | null
  driverPhone: string | null
  city: string
  dropCity?: string
  estimatedEndDatetime?: string
  state?: string

  // Trip details
  tripType: TripType
  durationDays: number
  durationHours: number

  pickup: LocationPoint
  drop: LocationPoint | null // null or returns to pickup for round trip

  startDatetime: string
  endDatetime: string
  date: string // YYYY-MM-DD
  time: string // HH:mm

  car: CarDetails

  // Backwards compatibility / convenience
  pickupArea: string
  dropoffArea: string
  carType: CarType
  transmission: Transmission

  // Rate structure & vehicle board type
  subTripMode?: 'one_way' | 'round_trip'
  boardType?: BoardType // 'own' | 't_board'
  days?: number // Total days booked
  ratePerDay?: number // Snapshot of rate per day
  totalPay?: number // Total driver pay calculated: ratePerDay * days
  mealsAcknowledged?: boolean // True if owner agreed to provide meals
  returnTransportAcknowledged?: boolean // True if owner agreed to arrange return transport for one-way trips
  shelterNoteShown?: boolean // True if shelter recommendation was shown
  overtimeRuleApplied?: string // Overtime rule description

  // Detailed Fare Summary & Breakdown
  fareSummary?: FareCalculationResult
  fareBreakdown?: FareBreakdownItem[]
  insuranceOpted?: boolean

  notes: string
  price: number
  driverPay: number
  status: BookingStatus

  // Priority & Cancellation flow
  isUrgent?: boolean
  priority?: BookingPriority
  escalationLevel?: number
  reopenedAt?: string
  reopenedFromDriver?: string
  excludedDriverIds?: string[]

  // Cancellation attribution
  cancelledBy?: 'owner' | 'driver' | 'admin' | null
  cancelledById?: string | null
  cancelledAt?: string | null
  cancelReason?: string | null

  extensions?: TripExtension[]
  isExtended?: boolean

  // Modifications by Owner
  lastModifiedByOwnerAt?: string
  lastModifiedChanges?: string[]

  // Payment & Settlement
  paymentMethod?: 'cash' | 'upi'
  paymentStatus?: 'pending' | 'collected'
  collectedAmount?: number
  collectedAt?: string
  paymentSettlement?: PaymentSettlement

  createdAt: Timestamp
  updatedAt: Timestamp
  rating?: number
}

export type CancelRequestStatus = 'pending' | 'approved' | 'rejected' | 'escalated' | 'expired'

export interface CancelRequest {
  id: string
  bookingId: string
  driverId: string
  ownerId: string
  reason: string
  status: CancelRequestStatus
  requestedAt: string
  respondBy: string
  decidedAt?: string | null
  decidedBy?: string | null
  createdAt: string

  // Joined/decorated fields for convenient UI display
  driverName?: string
  driverPhone?: string
  ownerName?: string
  booking?: Booking
}

export interface PaymentSettlement {
  method: 'cash' | 'upi'
  amount: number
  collectedAt: string
  collectedByDriverId?: string
  collectedByDriverName?: string
  driverUpiId?: string
  notes?: string
}

export interface BookingPrivate {
  pickupAddress: string
  dropoffAddress: string
  ownerPhone: string
  landmark?: string
}

export type NotificationType =
  | 'booking_created'
  | 'driver_accepted'
  | 'ride_started'
  | 'ride_completed'
  | 'ride_cancelled'
  | 'urgent_booking'
  | 'reopened_booking'
  | 'cancel_requested'
  | 'cancel_approved'
  | 'cancel_rejected'
  | 'driver_delay_alert'
  | 'cancel_escalated'
  | 'booking_updated'
  | 'booking_expired'
  | 'booking_escalated'
  | 'high_priority_ride'
  | 'booking_extended'
  | 'system'

export interface AppNotification {
  id: string
  userId: string // Specific user ID, 'all_drivers', or 'all_owners'
  title: string
  message: string
  type: NotificationType
  bookingId?: string
  read: boolean
  createdAt: string
  data?: {
    ownerId?: string
    ownerName?: string
    driverId?: string
    driverName?: string
    driverPhone?: string
    pickupArea?: string
    dropoffArea?: string
    city?: string
    price?: number
    driverPay?: number
    date?: string
    time?: string
  }
}

export interface City {
  id: string
  name: string
  state: string
  lat: number
  lng: number
  active: boolean
}

export interface CityPairDuration {
  fromCity: string
  toCity: string
  minutes: number
  km: number
}

export interface DriverCityChange {
  id?: number
  driverId: string
  oldCity: string | null
  newCity: string
  changedAt: string
  changedBy: string
}

export interface BookingNotification {
  id?: number
  bookingId: string
  driverId: string
  round: number // 1, 2, 3
  channel: 'push' | 'whatsapp' | 'sms'
  status: 'pending' | 'sent' | 'delivered' | 'failed' | 'skipped'
  providerMessageId?: string | null
  error?: string | null
  createdAt?: string
}

export interface NotificationTemplate {
  id: string
  templateKey: string
  channel: 'whatsapp' | 'sms' | 'push'
  providerTemplateId?: string | null
  contentTemplate: string
  active: boolean
}

