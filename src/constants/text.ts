// ─── All user-facing strings ───────────────────────────────────────────────
// To translate, replace the English values here.

export const T = {
  // App
  appName: 'ActDrive',
  appTagline: 'Your driver, your car.',

  // Auth
  loginTitle: 'Welcome to ActDrive',
  loginSubtitle: 'Enter your phone number to get started',
  phoneLabel: 'Phone Number',
  phonePlaceholder: '+91 98765 43210',
  sendOTP: 'Send OTP',
  otpTitle: 'Enter OTP',
  otpSubtitle: 'We sent a 6-digit code to',
  otpLabel: 'OTP Code',
  otpPlaceholder: '------',
  verifyOTP: 'Verify',
  resendOTP: 'Resend OTP',
  resendIn: 'Resend in',
  seconds: 's',

  // Role selection
  roleSelectTitle: 'How will you use ActDrive?',
  roleSelectSubtitle: 'Choose your role',
  roleOwner: 'I need a Driver',
  roleOwnerDesc: 'Book a professional driver for my car',
  roleDriver: 'I am a Driver',
  roleDriverDesc: 'Earn by driving customers in their cars',
  continueBtn: 'Continue',

  // Onboarding
  onboardingTitle: 'Driver Profile',
  onboardingSubtitle: 'Complete your profile to start accepting rides',
  nameLabel: 'Full Name',
  namePlaceholder: 'Your full name',
  cityLabel: 'City',
  cityPlaceholder: 'Select your city',
  licenceLabel: 'Licence Number',
  licencePlaceholder: 'DL-XXXXXXXXXX',
  licencePhotoLabel: 'Upload Driving Licence',
  idPhotoLabel: 'Upload Government ID',
  submitProfile: 'Submit for Approval',
  pendingTitle: 'Profile Under Review',
  pendingSubtitle: 'Our team is verifying your documents. We will notify you once approved.',
  pendingNote: 'Usually within 24 hours.',

  // Create booking
  createBookingTitle: 'Book a Driver',
  pickupLabel: 'Pickup Address',
  pickupPlaceholder: '123 Main St, Suburb',
  dropoffLabel: 'Drop-off Address',
  dropoffPlaceholder: 'Office Park, CBD',
  pickupAreaLabel: 'Pickup Area (shown to drivers)',
  pickupAreaPlaceholder: 'e.g., Bandra West',
  dropoffAreaLabel: 'Drop-off Area',
  dropoffAreaPlaceholder: 'e.g., Andheri East',
  dateLabel: 'Date',
  timeLabel: 'Time',
  durationLabel: 'Duration (hours)',
  carTypeLabel: 'Car Type',
  transmissionLabel: 'Transmission',
  notesLabel: 'Notes (optional)',
  notesPlaceholder: 'Any special instructions for the driver...',
  estimatedPrice: 'Estimated Price',
  driverPay: 'Your Salary',
  bookNow: 'Book Now',
  bookingCreated: 'Booking created!',

  // Trip types
  tripTypeTitle: 'Select Trip Type',
  oneWayTitle: 'One Way Trip',
  oneWayDesc: 'Pickup and drop are different locations',
  roundTripTitle: 'Round Trip',
  roundTripDesc: 'Pickup, spend time at destination, and return back',
  tripDurationTitle: 'How long is your round trip?',
  returnToPickup: 'Return to pickup location',
  extendTrip: 'Extend Trip',
  shortenTrip: 'Shorten Trip',
  tripExtended: 'Extended',

  // Car types
  hatchback: 'Hatchback',
  sedan: 'Sedan',
  suv: 'SUV',
  crossover: 'Crossover',
  mpv: 'MPV',
  coupe: 'Coupe',

  // Fuel types
  petrol: 'Petrol',
  diesel: 'Diesel',
  cng: 'CNG',
  hybrid: 'Hybrid',
  electric: 'Electric',
  other: 'Other',

  // Transmission
  manual: 'Manual',
  automatic: 'Automatic',

  // Statuses
  statusOpen: 'Open',
  statusBooked: 'Booked',
  statusStarted: 'Started',
  statusCompleted: 'Completed',
  statusCancelled: 'Cancelled',

  // My bookings
  myBookingsOwner: 'My Bookings',
  myBookingsDriver: 'My Rides',
  noBookingsOwner: 'You have no bookings yet.',
  noBookingsDriver: 'You have no accepted rides yet.',
  createFirst: 'Create your first booking',
  openBookings: 'Available Rides',
  noOpenBookings: 'No rides available in your city right now.',
  refreshing: 'Listening for new rides…',

  // Booking detail
  pickupAddress: 'Pickup',
  dropoffAddress: 'Drop-off',
  dateTime: 'Date & Time',
  duration: 'Duration',
  hours: 'hrs',
  carType: 'Car',
  notes: 'Notes',
  ownerContact: 'Owner Contact',
  driverContact: 'Driver Contact',
  price: 'Total Price',
  earning: 'Your Earning',

  // Actions
  acceptRide: 'Accept Ride',
  cancelBooking: 'Cancel Booking',
  startRide: 'Start Ride',
  completeRide: 'Complete Ride',
  cancelRide: 'Cancel Ride',
  rateDriver: 'Rate Driver',
  submitRating: 'Submit Rating',

  // Alerts
  rideTaken: 'Sorry, this ride was just taken by another driver.',
  confirmCancel: 'Are you sure you want to cancel this booking?',
  confirmCancelDriver: 'Are you sure you want to cancel this ride? The booking will return to the open pool.',
  yes: 'Yes, Cancel',
  no: 'Keep it',

  // Earnings
  earningsTitle: 'Earnings',
  totalEarned: 'Total Earned',
  totalRides: 'Total Rides',
  avgRating: 'Avg Rating',
  noEarnings: 'No completed rides yet.',

  // Admin
  adminDashboard: 'Admin Dashboard',
  pendingDrivers: 'Pending Drivers',
  allBookings: 'All Bookings',
  stats: 'Stats',
  approveDriver: 'Approve',
  rejectDriver: 'Reject',
  noPendingDrivers: 'No pending drivers.',
  licencePhoto: 'Licence',
  idPhoto: 'Government ID',

  // Driver toggle
  online: 'Online',
  offline: 'Offline',
  goOnline: 'Go Online',
  goOffline: 'Go Offline',

  // Errors
  errorGeneric: 'Something went wrong. Please try again.',
  errorPhoneInvalid: 'Enter a valid phone number with country code.',
  errorOTPInvalid: 'Invalid OTP. Please try again.',
  errorRequired: 'This field is required.',
  errorUploading: 'Upload failed. Please retry.',

  // Notifications (in-app)
  notifDriverAccepted: 'A driver has accepted your booking!',
  notifRideStarted: 'Your driver has started the ride.',
  notifRideCompleted: 'Ride completed. Thank you for using ActDrive!',
  notifDriverCancelled: 'Your driver cancelled. We are looking for another driver.',
  notifNewBooking: 'New ride available in your city!',

  // Install prompt
  installPrompt: 'Add ActDrive to your home screen for the best experience.',
  installBtn: 'Install App',
  installLater: 'Not now',

  // Loading
  loading: 'Loading…',
  saving: 'Saving…',
  submitting: 'Submitting…',

  // Vehicle categories
  boardTypeLabel: 'Vehicle Category',
  boardTypeRequired: 'Please select your vehicle category',
  ownBoard: 'Private Car',
  ownBoardDesc: 'Private-plate vehicle (White / Green plate)',
  tBoard: 'Commercial Car',
  tBoardDesc: 'Commercial / Taxi-plate vehicle (Yellow plate)',

  // Trip types (Local & Long Trip)
  tripTypeLocal: 'Local (Inside the city/area)',
  tripTypeLocalDesc: 'City or area travel (12 hours duty per day)',
  tripTypeLong: 'Long Trip',
  tripTypeLongDesc: 'Outstation or multi-day journey with dedicated driver',
  tripTypeAirport: 'Airport Transfer',
  tripTypeAirportDesc: 'Dedicated airport pickup or drop with flight-delay buffer',
  selectTripTypeTitle: 'Select Trip Type & Vehicle Category',

  // Rate card & Duty rules
  rateCardTitle: 'Driver Rate Card',
  rateCardSubtitle: 'Per day rate based on a 12-hour duty day',
  ratePerDay: 'Rate per day',
  totalDriverPay: 'Total Driver Pay',
  dutyNotice: 'A day is calculated as 12 hours of duty.',
  overtimePolicyTitle: 'Overtime Policy',
  overtimeAsPerAgreement: 'As per agreement',
  fareCalculation: 'Fare Summary',

  // Owner Obligations (Meals, Shelter & Return Transport)
  driverMealsObligation: "Breakfast, lunch and dinner must be provided to the driver by the owner.",
  driverShelterRecommendation: 'For trips longer than one day, please provide the driver with a shelter or a fresh-up area if possible.',
  driverShelterNoticeNote: 'Recommendation only — driver shelter is recommended for multi-day trips.',
  mealsAcknowledgementCheckbox: 'I will provide breakfast, lunch and dinner to the driver.',
  mealsAcknowledgementError: 'Please acknowledge the meal obligation to continue.',

  // One-Way Driver Return Transport Obligation
  driverReturnTransportTitle: 'Driver Return Transport (One-Way)',
  driverReturnTransportObligation: "On one-way trips, after the driver drops you at the drop location, the vehicle owner is responsible for booking or arranging the driver's return transport back to their home. This is NOT included in the driver fare.",
  returnTransportCheckbox: "I understand that on a one-way trip, I am responsible for booking/arranging the driver's return transport from the drop location at (not included in the driver fare).",
  returnTransportAcknowledgementError: "Please acknowledge the one-way return transport obligation to continue.",

  // Rates & Terms Page
  ratesAndTermsTitle: 'Rates & Terms',
  ratesAndTermsSubtitle: 'Official ActDrive rate card, duty hours, and owner obligations',
}
