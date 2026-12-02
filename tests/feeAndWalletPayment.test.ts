import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  computeFare,
  computeCancellationFee,
  computeRefundAmount,
  DEFAULT_FARE_CONFIG,
} from '../src/lib/fareEngine.ts'
import {
  getDriverWallet,
  checkDriverCanAccept,
  recordTripPlatformFee,
  verifyAndSettlePlatformFee,
  getDriverPlatformFeePayments,
  settleDriverPayout,
  rechargeDriverWallet,
  _resetMockWalletStore,
} from '../src/services/walletService.ts'

describe('ActDrive Fare, 3% Fees, Dual Payment Modes & Wallet Tests', () => {
  const daytimeStart = '2026-11-01T10:00:00+05:30'

  it('1. 3-Hour Trip (Long One-Way @ Rs 125/hr): Base Rs 375, 3% fees, Full Payment & Fee Only, Cancellation', () => {
    const res = computeFare({
      tripType: 'long',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: daytimeStart,
      durationHours: 3,
    })

    // Fare: 3h x 125 = Rs 375 (37,500 paise)
    assert.strictEqual(res.driverBase, 375)
    // 3% Owner Fee: 37,500 * 0.03 = 1,125 paise = Rs 11.25 -> Rs 11
    assert.strictEqual(res.fareSummary.ownerFee, 11)
    // 3% Driver Fee: Rs 11
    assert.strictEqual(res.fareSummary.driverFee, 11)
    // App keeps: 11 + 11 = Rs 22
    assert.strictEqual(res.fareSummary.platformRevenue, 22)

    // Owner pays full amount online (375 + 11 = 386)
    assert.strictEqual(res.totalPayable, 386)
    // Driver receives net payout (375 - 11 = 364)
    assert.strictEqual(res.driverPay, 364)

    // Owner pays only platform fee online (Rs 11)
    assert.strictEqual(res.fareSummary.modeBPayable, 11)
    // Owner pays cash to driver at drop (Rs 375)
    assert.strictEqual(res.fareSummary.modeBCashFare, 375)
    // Driver net after wallet fee deduction (375 - 11 = Rs 364)
    assert.strictEqual(res.fareSummary.modeBCashFare! - res.fareSummary.driverFee, 364)

    // Cancellation: 10% of 375 = Rs 38 (< Rs 100 cap)
    const cancelFee = computeCancellationFee(res.driverBase)
    assert.strictEqual(cancelFee, 38)

    // Owner voluntary cancel refund: 386 - 38 = Rs 348
    const voluntaryRefund = computeRefundAmount(res.totalPayable, res.driverBase, false)
    assert.strictEqual(voluntaryRefund.cancellationFee, 38)
    assert.strictEqual(voluntaryRefund.refundAmount, 348)

    // Driver cancel / no-show refund: 100% full refund
    const fullRefund = computeRefundAmount(res.totalPayable, res.driverBase, true)
    assert.strictEqual(fullRefund.cancellationFee, 0)
    assert.strictEqual(fullRefund.refundAmount, 386)
  })

  it('2. 6-Hour Trip (Long One-Way @ Rs 125/hr): Base Rs 750, 3% fees, Full Payment & Fee Only, Cancellation', () => {
    const res = computeFare({
      tripType: 'long',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: daytimeStart,
      durationHours: 6,
    })

    // Fare: 6h x 125 = Rs 750 (75,000 paise)
    assert.strictEqual(res.driverBase, 750)
    // 3% Owner Fee: 75,000 * 0.03 = 2,250 paise -> Rs 23
    assert.strictEqual(res.fareSummary.ownerFee, 23)
    // 3% Driver Fee: Rs 23
    assert.strictEqual(res.fareSummary.driverFee, 23)

    // Owner pays full amount online (75,000 + 2,250 = 77,250 paise -> Rs 773)
    assert.strictEqual(res.totalPayable, 773)
    // Driver gets net payout (75,000 - 2,250 = 72,750 paise -> Rs 728)
    assert.strictEqual(res.driverPay, 728)

    // Owner pays fee online (Rs 23)
    assert.strictEqual(res.fareSummary.modeBPayable, 23)
    // Cash fare (Rs 750)
    assert.strictEqual(res.fareSummary.modeBCashFare, 750)

    // Cancellation: 10% of 750 = Rs 75 (< Rs 100 cap)
    const cancelFee = computeCancellationFee(res.driverBase)
    assert.strictEqual(cancelFee, 75)

    const voluntaryRefund = computeRefundAmount(res.totalPayable, res.driverBase, false)
    assert.strictEqual(voluntaryRefund.refundAmount, 773 - 75) // Rs 698
  })

  it('3. 8-Hour Trip (Long Trip @ Rs 125/hr): Base Rs 1,000, 3% fees, Full Payment & Fee Only, Cancellation cap reached', () => {
    const res = computeFare({
      tripType: 'long',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: daytimeStart,
      durationHours: 8,
    })

    // Fare: 8h x 125 = Rs 1,000
    assert.strictEqual(res.driverBase, 1000)
    // 3% Owner Fee: 1,000 * 0.03 = Rs 30
    assert.strictEqual(res.fareSummary.ownerFee, 30)
    // 3% Driver Fee: Rs 30
    assert.strictEqual(res.fareSummary.driverFee, 30)
    // App earns: 30 + 30 = Rs 60
    assert.strictEqual(res.fareSummary.platformRevenue, 60)

    // Owner pays 1,000 + 30 = Rs 1,030
    assert.strictEqual(res.totalPayable, 1030)
    // Driver net payout: 1,000 - 30 = Rs 970
    assert.strictEqual(res.driverPay, 970)

    // Owner pays fee Rs 30 online, Rs 1,000 in cash
    assert.strictEqual(res.fareSummary.modeBPayable, 30)
    assert.strictEqual(res.fareSummary.modeBCashFare, 1000)

    // Cancellation: 10% of 1,000 = Rs 100 (exactly matches Rs 100 cap)
    const cancelFee = computeCancellationFee(res.driverBase)
    assert.strictEqual(cancelFee, 100)

    const voluntaryRefund = computeRefundAmount(res.totalPayable, res.driverBase, false)
    assert.strictEqual(voluntaryRefund.refundAmount, 1030 - 100) // Rs 930
  })

  it('4. 12-Hour Trip (Exact User Specification): Fare Rs 1,500, Owner pays Rs 1,545, Driver gets Rs 1,455, App earns Rs 90', () => {
    const res = computeFare({
      tripType: 'round_trip',
      subTripMode: 'round_trip',
      boardType: 'own',
      startDatetime: daytimeStart,
      durationHours: 12,
    })

    // Driver fare = 1500 / 12 x 12 = Rs 1,500
    assert.strictEqual(res.driverBase, 1500)
    // Owner fee: 3% of 1500 = Rs 45
    assert.strictEqual(res.fareSummary.ownerFee, 45)
    // Driver fee: 3% of 1500 = Rs 45
    assert.strictEqual(res.fareSummary.driverFee, 45)
    // App earns: 45 + 45 = Rs 90
    assert.strictEqual(res.fareSummary.platformRevenue, 90)

    // Owner pays Rs 1,545
    assert.strictEqual(res.totalPayable, 1545)
    // Driver gets Rs 1,455
    assert.strictEqual(res.driverPay, 1455)

    // Owner pays Rs 45 online, pays Rs 1,500 in cash
    assert.strictEqual(res.fareSummary.modeBPayable, 45)
    assert.strictEqual(res.fareSummary.modeBCashFare, 1500)

    // Cancellation: 10% of 1500 = 150, capped at Rs 100!
    const cancelFee = computeCancellationFee(res.driverBase)
    assert.strictEqual(cancelFee, 100)

    // Voluntary refund: 1545 - 100 = Rs 1,445
    const voluntaryRefund = computeRefundAmount(res.totalPayable, res.driverBase, false)
    assert.strictEqual(voluntaryRefund.refundAmount, 1445)

    // Driver cancel: 100% full refund = Rs 1,545
    const fullRefund = computeRefundAmount(res.totalPayable, res.driverBase, true)
    assert.strictEqual(fullRefund.refundAmount, 1545)
  })

  it('5. GST Configuration Toggle: When gstEnabled = true, applies 18% GST to platform fees only', () => {
    const resGstOn = computeFare(
      {
        tripType: 'round_trip',
        subTripMode: 'round_trip',
        boardType: 'own',
        startDatetime: daytimeStart,
        durationHours: 12,
      },
      { gstEnabled: true, gstRate: 18 }
    )

    assert.strictEqual(resGstOn.driverBase, 1500)
    assert.strictEqual(resGstOn.fareSummary.ownerFee, 45)
    assert.strictEqual(resGstOn.fareSummary.driverFee, 45)
    // 18% on ownerFee (4,500 paise * 0.18 = 810 paise -> Rs 8)
    assert.strictEqual(resGstOn.fareSummary.ownerGst, 8)
    // 18% on driverFee (Rs 8)
    assert.strictEqual(resGstOn.fareSummary.driverGst, 8)
    assert.strictEqual(resGstOn.fareSummary.totalGst, 16)

    // Owner pays fare + fee + GST = 1500 + 45 + 8 = Rs 1,553
    assert.strictEqual(resGstOn.totalPayable, 1553)
    // Driver gets fare - fee - GST = 1500 - 45 - 8 = Rs 1,447
    assert.strictEqual(resGstOn.driverPay, 1447)
  })

  it('6. Driver Wallet: Starts at Rs 0 (no fake Rs 200) and blocks next ride until platform fee is paid', async () => {
    const testDriverId = 'test-driver-wallet-check'
    _resetMockWalletStore(testDriverId)

    // Driver starts with verified Rs 0 balance and 0 outstanding fees
    const wallet = await getDriverWallet(testDriverId)
    assert.strictEqual(wallet.balance, 0)
    assert.strictEqual(wallet.outstandingFees, 0)
    assert.strictEqual(wallet.canAcceptBookings, true)

    const canAccept1 = await checkDriverCanAccept(testDriverId)
    assert.strictEqual(canAccept1.ok, true)

    // Complete a trip -> Rs 45 platform fee recorded as outstanding due
    const afterTrip = await recordTripPlatformFee(testDriverId, 'b_test_1', 45, 3)
    assert.strictEqual(afterTrip.outstandingFees, 45)
    assert.strictEqual(afterTrip.canAcceptBookings, false)

    // Next ride acceptance is now strictly BLOCKED
    const canAcceptBlocked = await checkDriverCanAccept(testDriverId)
    assert.strictEqual(canAcceptBlocked.ok, false)
    assert.match(canAcceptBlocked.reason || '', /outstanding platform fee of ₹45/i)

    // Pay platform fee via verified gateway settlement -> unblocked!
    const pending = await getDriverPlatformFeePayments(testDriverId)
    assert.strictEqual(pending.length, 1)
    const settleRes = await verifyAndSettlePlatformFee({
      driverId: testDriverId,
      paymentIds: [pending[0].id],
      gateway: 'upi',
      gatewayPaymentId: 'UTR123456789',
      idempotencyKey: 'idem_test_1',
    })
    assert.strictEqual(settleRes.success, true)
    assert.strictEqual(settleRes.wallet?.outstandingFees, 0)
    assert.strictEqual(settleRes.wallet?.canAcceptBookings, true)

    const canAcceptAfterPay = await checkDriverCanAccept(testDriverId)
    assert.strictEqual(canAcceptAfterPay.ok, true)
  })

  it('7. Driver Wallet: verified credit top-up and net trip payout settlement', async () => {
    const testDriverId = 'test-driver-modes'
    _resetMockWalletStore(testDriverId)

    const topup = await rechargeDriverWallet(testDriverId, 50) // Balance = 50
    assert.strictEqual(topup.balance, 50)

    // Trip complete -> Rs 1,455 net payout credited
    const afterModeA = await settleDriverPayout(testDriverId, 'b_mode_a', 1455)
    assert.strictEqual(afterModeA.balance, 1505)
    assert.strictEqual(afterModeA.totalCredits, 1505)
  })

  it('8. Local vs Long Trip Rate Isolation: Local 12h is Rs 1,300 (Own) / Rs 1,000 (T-Board), Long 12h is Rs 1,500 (Own) / Rs 1,200 (T-Board)', () => {
    // Local 12h duty Own Board
    const localOwn = computeFare({
      tripType: 'local',
      boardType: 'own',
      startDatetime: daytimeStart,
      durationDays: 1,
    })
    assert.strictEqual(localOwn.driverBase, 1300)
    assert.strictEqual(localOwn.fareSummary.ownerFee, 39) // 3% of 1300
    assert.strictEqual(localOwn.fareSummary.driverFee, 39)
    assert.strictEqual(localOwn.totalPayable, 1339)
    assert.strictEqual(localOwn.driverPay, 1261)
    assert.strictEqual(localOwn.fareSummary.ratePerHour, 108.33)

    // Local 12h duty T-Board
    const localT = computeFare({
      tripType: 'local',
      boardType: 't_board',
      startDatetime: daytimeStart,
      durationDays: 1,
    })
    assert.strictEqual(localT.driverBase, 1000)
    assert.strictEqual(localT.fareSummary.ownerFee, 30) // 3% of 1000
    assert.strictEqual(localT.fareSummary.driverFee, 30)
    assert.strictEqual(localT.totalPayable, 1030)
    assert.strictEqual(localT.driverPay, 970)
    assert.strictEqual(localT.fareSummary.ratePerHour, 83.33)

    // Long 12h duty Own Board
    const longOwn = computeFare({
      tripType: 'long',
      boardType: 'own',
      startDatetime: daytimeStart,
      durationDays: 1,
    })
    assert.strictEqual(longOwn.driverBase, 1500)
    assert.strictEqual(longOwn.fareSummary.ownerFee, 45) // 3% of 1500
    assert.strictEqual(longOwn.fareSummary.driverFee, 45)
    assert.strictEqual(longOwn.totalPayable, 1545)
    assert.strictEqual(longOwn.driverPay, 1455)
    assert.strictEqual(longOwn.fareSummary.ratePerHour, 125)

    // Long 12h duty T-Board
    const longT = computeFare({
      tripType: 'long',
      boardType: 't_board',
      startDatetime: daytimeStart,
      durationDays: 1,
    })
    assert.strictEqual(longT.driverBase, 1200)
    assert.strictEqual(longT.fareSummary.ownerFee, 36) // 3% of 1200
    assert.strictEqual(longT.fareSummary.driverFee, 36)
    assert.strictEqual(longT.totalPayable, 1236)
    assert.strictEqual(longT.driverPay, 1164)
    assert.strictEqual(longT.fareSummary.ratePerHour, 100)
  })

  it('9. Separate Configurable Fee Percentages for Local vs Long Trips', () => {
    const customConfig = {
      localOwnerFeePercent: 4.0, // 4% for local trips
      localDriverFeePercent: 4.0,
      longOwnerFeePercent: 5.5, // 5.5% for long trips
      longDriverFeePercent: 5.5,
    }

    // Local trip applies 4%
    const localRes = computeFare(
      {
        tripType: 'local',
        boardType: 'own',
        startDatetime: daytimeStart,
        durationDays: 1,
      },
      customConfig
    )
    assert.strictEqual(localRes.driverBase, 1300)
    assert.strictEqual(localRes.fareSummary.ownerFeePercent, 4.0)
    assert.strictEqual(localRes.fareSummary.driverFeePercent, 4.0)
    // 4% of 1300 = Rs 52
    assert.strictEqual(localRes.fareSummary.ownerFee, 52)
    assert.strictEqual(localRes.fareSummary.driverFee, 52)
    assert.strictEqual(localRes.totalPayable, 1352) // 1300 + 52
    assert.strictEqual(localRes.driverPay, 1248) // 1300 - 52
    assert.strictEqual(localRes.fareSummary.platformRevenue, 104) // 52 + 52

    // Long trip applies 5.5%
    const longRes = computeFare(
      {
        tripType: 'long',
        boardType: 'own',
        startDatetime: daytimeStart,
        durationDays: 1,
      },
      customConfig
    )
    assert.strictEqual(longRes.driverBase, 1500)
    assert.strictEqual(longRes.fareSummary.ownerFeePercent, 5.5)
    assert.strictEqual(longRes.fareSummary.driverFeePercent, 5.5)
    // 5.5% of 1500 = 8,250 paise -> Rs 83 (82.50 rounded to 83)
    assert.strictEqual(longRes.fareSummary.ownerFee, 83)
    assert.strictEqual(longRes.fareSummary.driverFee, 83)
    assert.strictEqual(longRes.totalPayable, 1583) // 1500 + 83
    assert.strictEqual(longRes.driverPay, 1418) // (150,000 - 8,250) / 100 = 1,417.50 -> Rs 1418
    assert.strictEqual(longRes.fareSummary.platformRevenue, 166) // 83 + 83
  })
})
