export interface Timestamp {
  toDate(): Date
  toMillis(): number
  seconds: number
  nanoseconds: number
}

export type FieldValue = any

export type UserRole = 'owner' | 'driver' | 'admin'

export type BookingStatus =
  | 'awaiting_payment'
  | 'open'
  | 'booked'
  | 'driver_arrived'
  | 'start_pending'
  | 'started'
  | 'complete_pending'
  | 'completed'
  | 'cancelled'
  | 'cancel_requested'
  | 'expired'

export type BookingPriority = 'normal' | 'high' | 'urgent'

export type TripType = 'local' | 'long' | 'one_way' | 'round_trip' | 'airport'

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
  localOwnerFeePercent?: number
  localDriverFeePercent?: number
  longOwnerFeePercent?: number
  longDriverFeePercent?: number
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
  nightAllowancePerNight: number // e.g. ₹500 for long trips
  localNightAllowancePerNight?: number // e.g. ₹200 for local trips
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

export type PaymentMode = 'mode_a_full' | 'mode_b_cash'

export type { CommissionOption } from '@/lib/commission'

export type CommissionPaymentStatus = 'pending' | 'submitted' | 'verified' | 'rejected' | 'expired' | 'cancelled'

/** A commission paid straight to ActDrive's bank account over UPI, for one booking. */
export interface CommissionPayment {
  id: string
  bookingId: string
  payerId: string
  payerRole: 'owner' | 'driver'
  baseFare: number
  commissionPercent: number
  commissionAmount: number
  /** What the payer sends: the commission minus a few paise that identify this payment. */
  amountDue: number
  includesOwnerShare: boolean
  status: CommissionPaymentStatus
  utr?: string
  proofPath?: string
  submittedAt?: string
  expiresAt?: string
  verifiedAt?: string
  verifiedVia?: 'bank_alert' | 'admin'
  rejectionReason?: string
  adminNote?: string
  createdAt: string
  updatedAt?: string
}

export interface PaymentSettings {
  upiId: string
  payeeName: string
  /** ActDrive's own Google Pay / UPI QR code (a URL or data URL). Empty: only the generated QR is shown. */
  qrImageUrl: string
  ownerCommissionPercent: number
  driverCommissionPercent: number
  paymentWindowMinutes: number
}

/** A credit alert from ActDrive's bank account (admins only). */
export interface BankCreditAlert {
  id: string
  amount: number
  utr?: string
  creditedAt: string
  sender?: string
  source: string
  trusted: boolean
  rawText?: string
  status: 'unmatched' | 'matched' | 'ambiguous' | 'ignored'
  paymentId?: string
  note?: string
  createdAt: string
}

export type PaymentLifecycleStatus =
  | 'pending'
  | 'held_in_escrow'
  | 'paid'
  | 'settled'
  | 'refunded'
  | 'partially_refunded'

export interface DriverWallet {
  driverId: string
  balance: number
  dues: number
  outstandingFees: number
  totalCredits: number
  totalDebits: number
  minRequiredBalance: number
  canAcceptBookings: boolean
  updatedAt?: string
}

export interface WalletTransaction {
  id: string
  driverId: string
  bookingId?: string
  amount: number
  type: 'credit' | 'debit' | 'fee_due' | 'fee_paid'
  status?: 'completed' | 'pending' | 'failed'
  reason: string
  paymentReference?: string
  createdAt: string
}

export interface PlatformFeePayment {
  id: string
  driverId: string
  bookingId: string
  amount: number
  feePercent: number
  status: 'pending' | 'submitted' | 'paid' | 'failed'
  paymentGateway?: string
  gatewayOrderId?: string
  gatewayPaymentId?: string
  failureReason?: string
  paidAt?: string
  createdAt: string
  updatedAt?: string
}

export interface InvoiceDetails {
  invoiceNumber: string
  bookingId: string
  date: string
  ownerName: string
  driverName: string
  pickupArea: string
  dropoffArea: string
  hours: number
  ratePerHour: number
  baseFare: number
  nightAllowance: number
  ownerFee: number
  gstEnabled: boolean
  gstRate: number
  gstAmount: number
  totalPaid: number
  paymentMode: PaymentMode
  paymentStatus: PaymentLifecycleStatus
}

export interface FareConfig {
  // Rates per trip type & vehicle category
  localOwnDay: number // e.g. Rs 1300 / 12h
  localTDay: number // e.g. Rs 1000 / 12h
  longOwnDay: number // e.g. Rs 1500 / 12h
  longTDay: number // e.g. Rs 1200 / 12h

  // Specific hourly rates
  ratePerHour: number // Long trip Private Car hourly rate: default 125 (Rs 1500 / 12)
  tBoardRatePerHour?: number // Long trip Commercial Car hourly rate: default 100 (Rs 1200 / 12)
  localRatePerHour?: number // Local trip Private Car hourly rate: default 108.33 (Rs 1300 / 12)
  localTBoardRatePerHour?: number // Local trip Commercial Car hourly rate: default 83.33 (Rs 1000 / 12)

  // Separate Platform Fee Percentages for Local vs Long trips
  localOwnerFeePercent: number // default 3 (%)
  localDriverFeePercent: number // default 3 (%)
  longOwnerFeePercent: number // default 3 (%) (or 5%)
  longDriverFeePercent: number // default 3 (%) (or 5%)

  // Fallback fee percentages
  ownerFeePercent: number // default 3 (%)
  driverFeePercent: number // default 3 (%)

  // Minimum fee per side
  minFeeEnabled: boolean // default true
  minFee: number // default 10 (Rs 10 per side)

  // GST
  gstEnabled: boolean // default false
  gstRate: number // default 18 (%)

  // Driver wallet
  walletMinBalance: number // default 100 (Rs 100)

  // Cancellation
  cancellationFeePercent: number // default 10 (%)
  cancellationFeeCap: number // default 100 (Rs 100)

  // Night charges
  nightCharge: number // Long trip night charge (default ₹500)
  localNightCharge?: number // Local trip night charge (default ₹200)
  nightStart: string
  nightEnd: string
  timezone: string

  // Legacy compatibility
  appFee: number
  secureFee: number
  convenienceFee: number
}

export interface FareSummary {
  driverBase: number
  nightAllowance: number
  isNightPickup: boolean
  isOvernightRoundTrip?: boolean
  billedDays: number
  driverFare: number
  driverPay: number
  totalHours?: number
  ratePerHour?: number
  ownerFee: number
  driverFee: number
  ownerFeePercent?: number
  driverFeePercent?: number
  minFeeApplied?: boolean
  gstEnabled?: boolean
  ownerGst?: number
  driverGst?: number
  totalGst?: number
  platformRevenue?: number
  modeAPayable?: number
  modeBPayable?: number
  modeBCashFare?: number
  cancellationFee?: number
  refundAmountFull?: number
  refundAmountVoluntary?: number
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
  isOvernightRoundTrip?: boolean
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
  address?: string
  gender?: string
  emergencyPhone?: string
  profileCompleted?: boolean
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
  accountStatus?: 'active' | 'suspended'
  suspendedReason?: string | null
  suspendedAt?: string | null
}

export interface SupportTicket {
  id: string
  userId: string
  userRole: UserRole
  userName: string
  userPhone: string
  bookingId?: string
  subject: string
  message: string
  status: 'open' | 'in_progress' | 'resolved'
  adminResponse?: string
  resolvedBy?: string
  resolvedAt?: string
  createdAt: string
  updatedAt?: string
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
  upiQrUrl?: string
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

  // Personal Payment QR Code
  upiQrUrl?: string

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
  | 'upi_qr'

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

  // Rate structure & vehicle category
  subTripMode?: 'one_way' | 'round_trip'
  boardType?: BoardType // 'own' | 't_board'
  flightNumber?: string
  airportTransferType?: 'pickup' | 'drop'
  days?: number // Total days booked
  ratePerDay?: number // Snapshot of rate per day
  totalPay?: number // Total pay calculated: ratePerDay * days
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
  paymentStatus?: 'pending' | 'collected' | 'held_in_escrow' | 'paid' | 'settled' | 'refunded' | 'partially_refunded'
  paymentMode?: PaymentMode
  /** owner_upfront: owner pays their commission before the booking is confirmed; driver_full: the driver pays both shares after the ride. */
  commissionOption?: import('@/lib/commission').CommissionOption
  paidAmount?: number
  refundAmount?: number
  cancellationFeeCharged?: number
  ownerFee?: number
  driverFee?: number
  gstAmount?: number
  collectedAmount?: number
  collectedAt?: string
  paymentSettlement?: PaymentSettlement

  // On-Demand Handshake OTP (revealed only upon driver action)
  startOtp?: string
  endOtp?: string
  startOtpRequested?: boolean
  startOtpRequestedAt?: string
  startOtpVerified?: boolean
  completeOtpRequested?: boolean
  completeOtpRequestedAt?: string
  completeOtpVerified?: boolean

  // GPS-verified trip lifecycle timestamps & coordinates
  driverArrivedAt?: string | null
  driverArrivedLat?: number | null
  driverArrivedLng?: number | null
  tripStartedAt?: string | null
  tripStartedLat?: number | null
  tripStartedLng?: number | null
  tripCompletedAt?: string | null
  tripCompletedLat?: number | null
  tripCompletedLng?: number | null
  startOtpExpiresAt?: string | null
  startOtpAttempts?: number
  endOtpExpiresAt?: string | null
  endOtpAttempts?: number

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

export interface DriverLocation {
  driverId: string
  bookingId?: string | null
  lat: number
  lng: number
  accuracy?: number | null
  heading?: number | null
  speed?: number | null
  timestamp: string
  updatedAt?: string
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
  | 'driver_arrived'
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

