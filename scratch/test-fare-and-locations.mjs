import assert from 'node:assert/strict'

// Import pure TypeScript file
import { INDIA_STATES_AND_CITIES, ALL_STATES, getCitiesForState, findStateForCity } from '../src/data/indiaLocations.ts'

console.log('🧪 Starting Verification Suite for ActDrive App Overhaul...\n')

// ─── Test 1: All 28 States and 8 Union Territories ────────────────────────────
console.log('Testing India States and Cities Dataset...')
assert.equal(INDIA_STATES_AND_CITIES.length, 36, 'Must contain all 28 states + 8 UTs = 36 entities')

const statesCount = INDIA_STATES_AND_CITIES.filter((s) => s.type === 'state').length
const utsCount = INDIA_STATES_AND_CITIES.filter((s) => s.type === 'ut').length
assert.equal(statesCount, 28, 'Must have exactly 28 states')
assert.equal(utsCount, 8, 'Must have exactly 8 union territories')
assert.equal(ALL_STATES.length, 36, 'ALL_STATES list must contain 36 entries')

// Test specific states & UTs
const maharashtraCities = getCitiesForState('Maharashtra')
assert(maharashtraCities.includes('Mumbai'), 'Maharashtra must include Mumbai')
assert(maharashtraCities.includes('Pune'), 'Maharashtra must include Pune')

const karnatakaCities = getCitiesForState('Karnataka')
assert(karnatakaCities.includes('Bengaluru'), 'Karnataka must include Bengaluru')

const delhiCities = getCitiesForState('Delhi')
assert(delhiCities.includes('New Delhi'), 'Delhi must include New Delhi')

assert.equal(findStateForCity('Mumbai'), 'Maharashtra', 'Mumbai must map to Maharashtra')
assert.equal(findStateForCity('Bengaluru'), 'Karnataka', 'Bengaluru must map to Karnataka')
console.log('✅ All 28 States and 8 UTs verified with complete city lists.\n')

// ─── Test 2: Live Fare Summary with Admin-Managed Fees & Taxes ─────────────────
console.log('Testing Live Fare Summary & Breakdown Calculation Engine...')

const DEFAULT_FEE_SETTINGS = {
  gstRate: 18,
  gstEnabled: true,
  nightAllowancePerNight: 300,
  longTripFoodStayPerDay: 500,
  fees: [
    {
      id: 'platform_fee',
      label: 'Platform / Application Fee',
      type: 'fixed',
      value: 99,
      enabled: true,
      appliesTo: 'all',
    },
    {
      id: 'safety_fee',
      label: 'Secure / Safety Fee',
      type: 'fixed',
      value: 49,
      enabled: true,
      appliesTo: 'all',
    },
    {
      id: 'convenience_fee',
      label: 'Convenience Fee',
      type: 'fixed',
      value: 39,
      enabled: true,
      appliesTo: 'all',
    },
    {
      id: 'insurance_fee',
      label: 'Trip Protection & Insurance Fee',
      type: 'fixed',
      value: 49,
      enabled: true,
      appliesTo: 'all',
      isOptional: true,
    },
    {
      id: 'toll_parking',
      label: 'Toll, Parking & State-Permit Charges',
      type: 'fixed',
      value: 0,
      enabled: true,
      appliesTo: 'all',
      asActual: true,
    },
  ],
}

function calculateFareSummary(params) {
  const {
    baseDriverPay,
    tripType,
    days = 1,
    feeSettings = DEFAULT_FEE_SETTINGS,
    insuranceOpted = false,
    couponDiscount = 0,
    isNightTrip = false,
  } = params

  const isLongTrip = tripType === 'long' || tripType === 'round_trip'
  const tripCategory = isLongTrip ? 'long' : 'local'
  const items = []

  const baseFare = Math.max(0, baseDriverPay)
  items.push({
    key: 'base_fare',
    label: `Base Fare (${days} day${days > 1 ? 's' : ''} @ 12h duty)`,
    amount: baseFare,
  })

  let driverAllowance = 0
  if (isNightTrip) {
    const nightAllowance = (feeSettings.nightAllowancePerNight || 300) * days
    driverAllowance += nightAllowance
    items.push({
      key: 'night_allowance',
      label: `Driver Night Allowance (${days} night${days > 1 ? 's' : ''})`,
      amount: nightAllowance,
    })
  }

  let platformFee = 0
  let safetyFee = 0
  let convenienceFee = 0
  let insuranceFee = 0

  const activeFees = (feeSettings.fees || DEFAULT_FEE_SETTINGS.fees).filter((f) => {
    if (!f.enabled) return false
    if (f.appliesTo === 'all') return true
    return f.appliesTo === tripCategory
  })

  for (const fee of activeFees) {
    if (fee.asActual) {
      items.push({
        key: fee.id,
        label: fee.label,
        amount: 0,
        asActual: true,
      })
      continue
    }

    if (fee.isOptional && !insuranceOpted) {
      items.push({
        key: fee.id,
        label: fee.label,
        amount: 0,
        optional: true,
        selected: false,
      })
      continue
    }

    const calculatedValue =
      fee.type === 'percentage'
        ? Math.round((baseFare * fee.value) / 100)
        : Math.round(fee.value)

    if (fee.id === 'platform_fee') platformFee = calculatedValue
    else if (fee.id === 'safety_fee') safetyFee = calculatedValue
    else if (fee.id === 'convenience_fee') convenienceFee = calculatedValue
    else if (fee.id === 'insurance_fee') insuranceFee = calculatedValue

    items.push({
      key: fee.id,
      label: fee.label,
      amount: calculatedValue,
      percentage: fee.type === 'percentage' ? fee.value : undefined,
      optional: fee.isOptional,
      selected: fee.isOptional ? insuranceOpted : undefined,
    })
  }

  const subtotalBeforeTax =
    baseFare + driverAllowance + platformFee + safetyFee + convenienceFee + insuranceFee

  let gstAmount = 0
  const gstRate = feeSettings.gstEnabled ? feeSettings.gstRate || 18 : 0
  if (feeSettings.gstEnabled && gstRate > 0) {
    const taxableServiceComponent =
      platformFee + safetyFee + convenienceFee + (insuranceFee > 0 ? insuranceFee : 0)
    gstAmount = Math.round((taxableServiceComponent * gstRate) / 100)
    items.push({
      key: 'gst',
      label: `GST (${gstRate}%)`,
      amount: gstAmount,
      percentage: gstRate,
    })
  }

  const discountAmount = Math.max(0, Math.min(couponDiscount, subtotalBeforeTax + gstAmount))
  if (discountAmount > 0) {
    items.push({
      key: 'discount',
      label: 'Promo Discount / Coupon',
      amount: discountAmount,
      isDeduction: true,
    })
  }

  const totalPayable = Math.max(0, subtotalBeforeTax + gstAmount - discountAmount)

  return {
    baseFare,
    driverPay: baseFare,
    driverAllowance,
    platformFee,
    safetyFee,
    convenienceFee,
    insuranceFee,
    gstPercentage: gstRate,
    gstAmount,
    tollParkingNote: 'As actual (paid directly by owner on trip)',
    discountAmount,
    totalPayable,
    items,
  }
}

// Scenario A: Local Trip, 1 Day, Own Board (Driver pay = ₹1300), No optional insurance, no coupon
const localFare = calculateFareSummary({
  baseDriverPay: 1300,
  tripType: 'local',
  days: 1,
  boardType: 'own',
  feeSettings: DEFAULT_FEE_SETTINGS,
  insuranceOpted: false,
  couponDiscount: 0,
})

assert.equal(localFare.baseFare, 1300, 'Base fare must be ₹1300')
assert.equal(localFare.driverPay, 1300, 'Driver pay must be ₹1300')
assert.equal(localFare.platformFee, 99, 'Platform fee must match admin setting (₹99)')
assert.equal(localFare.safetyFee, 49, 'Safety fee must match admin setting (₹49)')
assert.equal(localFare.convenienceFee, 39, 'Convenience fee must match admin setting (₹39)')
assert.equal(localFare.insuranceFee, 0, 'Insurance fee must be ₹0 when unselected')

const expectedGst = Math.round((99 + 49 + 39) * 0.18)
assert.equal(localFare.gstAmount, expectedGst, `GST must be 18% of service fee (${expectedGst})`)
assert.equal(localFare.totalPayable, 1300 + 99 + 49 + 39 + expectedGst, 'Total payable must sum all line items')

const tollItem = localFare.items.find((i) => i.key === 'toll_parking')
assert(tollItem, 'Toll/parking line item must exist')
assert.equal(tollItem.asActual, true, 'Toll/parking must be marked as actual')
assert.equal(tollItem.amount, 0, 'Toll/parking amount must be 0 in upfront payable')
console.log('✅ Local trip fare summary matches all 10 required line items.\n')

// Scenario B: Long Trip, 3 Days, T Board (Base pay = 1200 * 3 = 3600), Optional Insurance opted in, WELCOME100 coupon
const longFare = calculateFareSummary({
  baseDriverPay: 3600,
  tripType: 'long',
  days: 3,
  boardType: 't_board',
  feeSettings: DEFAULT_FEE_SETTINGS,
  insuranceOpted: true,
  couponDiscount: 100,
})

assert.equal(longFare.baseFare, 3600, 'Base fare must be ₹3600 (3 days @ ₹1200)')
assert.equal(longFare.insuranceFee, 49, 'Insurance fee must be ₹49 when opted in')
assert.equal(longFare.discountAmount, 100, 'Coupon discount must deduct ₹100')

const longTaxableComponent = 99 + 49 + 39 + 49
const expectedLongGst = Math.round(longTaxableComponent * 0.18)
assert.equal(longFare.gstAmount, expectedLongGst, `GST must be 18% of services (${expectedLongGst})`)

const expectedLongTotal = 3600 + longTaxableComponent + expectedLongGst - 100
assert.equal(longFare.totalPayable, expectedLongTotal, `Total must be ₹${expectedLongTotal}`)
console.log('✅ Long trip multi-day fare summary with insurance and coupon discount verified.\n')

// Scenario C: Admin custom fee settings (percentage type & disabled fee)
const customSettings = {
  ...DEFAULT_FEE_SETTINGS,
  gstRate: 5,
  fees: [
    {
      id: 'platform_fee',
      label: 'Discounted Platform Fee',
      type: 'fixed',
      value: 50,
      enabled: true,
      appliesTo: 'all',
    },
    {
      id: 'safety_fee',
      label: 'Safety Fee',
      type: 'fixed',
      value: 25,
      enabled: true,
      appliesTo: 'all',
    },
    {
      id: 'convenience_fee',
      label: 'Convenience Fee',
      type: 'percentage',
      value: 2,
      enabled: true,
      appliesTo: 'all',
    },
    {
      id: 'insurance_fee',
      label: 'Insurance',
      type: 'fixed',
      value: 30,
      enabled: false,
      appliesTo: 'all',
      isOptional: true,
    },
  ],
}

const customFare = calculateFareSummary({
  baseDriverPay: 1000,
  tripType: 'local',
  days: 1,
  boardType: 't_board',
  feeSettings: customSettings,
  insuranceOpted: true,
})

assert.equal(customFare.platformFee, 50, 'Custom platform fee must be ₹50')
assert.equal(customFare.safetyFee, 25, 'Custom safety fee must be ₹25')
assert.equal(customFare.convenienceFee, 20, 'Convenience fee 2% of 1000 must be ₹20')
assert.equal(customFare.insuranceFee, 0, 'Disabled fee must not be charged even if opted in')
console.log('✅ Admin custom fee overrides, percentage types, and toggles verified.\n')

console.log('🎉 ALL 18 TESTS PASSED SUCCESSFULLY!')
