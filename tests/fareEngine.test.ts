/**
 * Final Fare Engine Test Suite (Node Native Runner)
 * Verifies all 13 core scenarios, 3% platform fees, mathematical edge-cases, and invariants.
 */

import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  computeFare,
  isNightPickupTime,
  parseToKolkataDate,
  DEFAULT_FARE_CONFIG,
} from '../src/lib/fareEngine.ts'

describe('ActDrive Final Fare Engine Tests', () => {
  // Scenario 1: 1-day local, daytime
  it('1. 1-day local, daytime: own 1339 (pay 1261), t_board 1030 (pay 970)', () => {
    const ownRes = computeFare({
      tripType: 'local',
      boardType: 'own',
      startDatetime: '2026-10-29T10:00:00+05:30',
      durationDays: 1,
    })
    assert.strictEqual(ownRes.isNightPickup, false)
    assert.strictEqual(ownRes.nightAllowance, 0)
    assert.strictEqual(ownRes.driverBase, 1300)
    assert.strictEqual(ownRes.fareSummary.ownerFee, 39)
    assert.strictEqual(ownRes.fareSummary.driverFee, 39)
    assert.strictEqual(ownRes.driverPay, 1261)
    assert.strictEqual(ownRes.totalPayable, 1339)

    const tRes = computeFare({
      tripType: 'local',
      boardType: 't_board',
      startDatetime: '2026-10-29T10:00:00+05:30',
      durationDays: 1,
    })
    assert.strictEqual(tRes.isNightPickup, false)
    assert.strictEqual(tRes.nightAllowance, 0)
    assert.strictEqual(tRes.driverBase, 1000)
    assert.strictEqual(tRes.fareSummary.ownerFee, 30)
    assert.strictEqual(tRes.fareSummary.driverFee, 30)
    assert.strictEqual(tRes.driverPay, 970)
    assert.strictEqual(tRes.totalPayable, 1030)
  })

  // Scenario 2: 1-day local, night drive (Local night allowance = ₹200)
  it('2. 1-day local, night pickup: own 1539 (pay 1461), t_board 1230 (pay 1170)', () => {
    const ownRes = computeFare({
      tripType: 'local',
      boardType: 'own',
      startDatetime: '2026-10-29T22:00:00+05:30',
      durationDays: 1,
    })
    assert.strictEqual(ownRes.isNightPickup, true)
    assert.strictEqual(ownRes.nightAllowance, 200)
    assert.strictEqual(ownRes.driverBase, 1300)
    assert.strictEqual(ownRes.fareSummary.ownerFee, 39)
    assert.strictEqual(ownRes.driverPay, 1461) // (1300 - 39) + 200
    assert.strictEqual(ownRes.totalPayable, 1539) // (1300 + 39) + 200

    const tRes = computeFare({
      tripType: 'local',
      boardType: 't_board',
      startDatetime: '2026-10-29T22:00:00+05:30',
      durationDays: 1,
    })
    assert.strictEqual(tRes.isNightPickup, true)
    assert.strictEqual(tRes.nightAllowance, 200)
    assert.strictEqual(tRes.driverBase, 1000)
    assert.strictEqual(tRes.fareSummary.ownerFee, 30)
    assert.strictEqual(tRes.driverPay, 1170) // (1000 - 30) + 200
    assert.strictEqual(tRes.totalPayable, 1230) // (1000 + 30) + 200
  })

  // Scenario 3: Outstation, pickup 22:00 day 1, return 18:00 day 2
  it('3. Outstation, pickup 22:00 day 1, return 18:00 day 2: 2-day trip (₹3,000 for Own, ₹2,400 for T-Board, 0 night allowance)', () => {
    const ownRes = computeFare({
      tripType: 'long',
      boardType: 'own',
      startDatetime: '2026-10-29T22:00:00+05:30',
      endDatetime: '2026-10-30T18:00:00+05:30',
    })
    assert.strictEqual(ownRes.isNightPickup, false)
    assert.strictEqual(ownRes.nightAllowance, 0)
    assert.strictEqual(ownRes.isOvernightRoundTrip, true)
    assert.strictEqual(ownRes.billedDays, 2)
    assert.strictEqual(ownRes.driverBase, 3000)
    assert.strictEqual(ownRes.driverPay, 2910) // (3000 - 90)
    assert.strictEqual(ownRes.totalPayable, 3090) // (3000 + 90)

    const tRes = computeFare({
      tripType: 'long',
      boardType: 't_board',
      startDatetime: '2026-10-29T22:00:00+05:30',
      endDatetime: '2026-10-30T18:00:00+05:30',
    })
    assert.strictEqual(tRes.isNightPickup, false)
    assert.strictEqual(tRes.nightAllowance, 0)
    assert.strictEqual(tRes.isOvernightRoundTrip, true)
    assert.strictEqual(tRes.billedDays, 2)
    assert.strictEqual(tRes.driverBase, 2400)
    assert.strictEqual(tRes.driverPay, 2328) // (2400 - 72)
    assert.strictEqual(tRes.totalPayable, 2472) // (2400 + 72)
  })

  // Scenario 4: Outstation, pickup 02:00, end 20:00 same day
  it('4. Outstation, pickup 02:00, end 20:00 same day: effectiveStart 06:00, billedDays 1', () => {
    const res = computeFare({
      tripType: 'long',
      boardType: 'own',
      startDatetime: '2026-10-29T02:00:00+05:30',
      endDatetime: '2026-10-29T20:00:00+05:30',
    })
    assert.strictEqual(res.isNightPickup, true)
    assert.strictEqual(res.nightAllowance, 500)
    assert.strictEqual(res.billedDays, 1)
    assert.strictEqual(res.driverBase, 1500)
    assert.strictEqual(res.driverPay, 1955)
    assert.strictEqual(res.totalPayable, 2045)
  })

  // Scenario 5: Outstation, pickup 08:00 day 1, end 20:00 day 2 (36h)
  it('5. Outstation, pickup 08:00 day 1, end 20:00 day 2 (36h): billedDays 2, no night allowance, own 3090 / t_board 2472', () => {
    const ownRes = computeFare({
      tripType: 'long',
      boardType: 'own',
      startDatetime: '2026-10-29T08:00:00+05:30',
      endDatetime: '2026-10-30T20:00:00+05:30',
    })
    assert.strictEqual(ownRes.isNightPickup, false)
    assert.strictEqual(ownRes.nightAllowance, 0)
    assert.strictEqual(ownRes.billedDays, 2)
    assert.strictEqual(ownRes.driverBase, 3000)
    assert.strictEqual(ownRes.fareSummary.ownerFee, 90)
    assert.strictEqual(ownRes.driverPay, 2910)
    assert.strictEqual(ownRes.totalPayable, 3090)

    const tRes = computeFare({
      tripType: 'long',
      boardType: 't_board',
      startDatetime: '2026-10-29T08:00:00+05:30',
      endDatetime: '2026-10-30T20:00:00+05:30',
    })
    assert.strictEqual(tRes.isNightPickup, false)
    assert.strictEqual(tRes.nightAllowance, 0)
    assert.strictEqual(tRes.billedDays, 2)
    assert.strictEqual(tRes.driverBase, 2400)
    assert.strictEqual(tRes.fareSummary.ownerFee, 72)
    assert.strictEqual(tRes.driverPay, 2328)
    assert.strictEqual(tRes.totalPayable, 2472)
  })

  // Scenario 6: 4h local one-way at night (Local night allowance = ₹200)
  it('6. 4h local one-way at night: own 646 (pay 620), t_board 543 (pay 523)', () => {
    const ownRes = computeFare({
      tripType: 'one_way',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T22:00:00+05:30',
      durationHours: 4,
    })
    // 4h own: 4 * (1300 / 12) = 433. 3% fee = 13. Night = 200.
    // driverPay = (433 - 13) + 200 = 620. Total = (433 + 13) + 200 = 646.
    assert.strictEqual(ownRes.driverBase, 433)
    assert.strictEqual(ownRes.nightAllowance, 200)
    assert.strictEqual(ownRes.fareSummary.ownerFee, 13)
    assert.strictEqual(ownRes.driverPay, 620)
    assert.strictEqual(ownRes.totalPayable, 646)

    const tRes = computeFare({
      tripType: 'one_way',
      subTripMode: 'one_way',
      boardType: 't_board',
      startDatetime: '2026-10-29T22:00:00+05:30',
      durationHours: 4,
    })
    // 4h t_board: 4 * (1000 / 12) = 333. 3% fee = 10. Night = 200.
    // driverPay = (333 - 10) + 200 = 523. Total = (333 + 10) + 200 = 543.
    assert.strictEqual(tRes.driverBase, 333)
    assert.strictEqual(tRes.nightAllowance, 200)
    assert.strictEqual(tRes.fareSummary.ownerFee, 10)
    assert.strictEqual(tRes.driverPay, 523)
    assert.strictEqual(tRes.totalPayable, 543)
  })

  // Scenario 7: Night boundaries
  it('7. Night boundaries: 20:59 = 0, 21:00 = 500, 23:30 = 500, 02:00 = 500, 05:59 = 500, 06:00 = 0', () => {
    const b1 = isNightPickupTime(parseToKolkataDate('2026-10-29T20:59:00+05:30'))
    assert.strictEqual(b1, false)

    const b2 = isNightPickupTime(parseToKolkataDate('2026-10-29T21:00:00+05:30'))
    assert.strictEqual(b2, true)

    const b3 = isNightPickupTime(parseToKolkataDate('2026-10-29T23:30:00+05:30'))
    assert.strictEqual(b3, true)

    const b4 = isNightPickupTime(parseToKolkataDate('2026-10-29T02:00:00+05:30'))
    assert.strictEqual(b4, true)

    const b5 = isNightPickupTime(parseToKolkataDate('2026-10-29T05:59:00+05:30'))
    assert.strictEqual(b5, true)

    const b6 = isNightPickupTime(parseToKolkataDate('2026-10-29T06:00:00+05:30'))
    assert.strictEqual(b6, false)
  })

  // Scenario 8: Multi-day trip with early morning night pickup: night allowance exactly 500, never multiplied
  it('8. Pickup 03:00 on a multi-day trip: night allowance exactly 500, never multiplied', () => {
    const res = computeFare({
      tripType: 'long',
      boardType: 'own',
      startDatetime: '2026-10-30T03:00:00+05:30',
      endDatetime: '2026-11-03T18:00:00+05:30', // 5-day trip
    })
    assert.strictEqual(res.isNightPickup, true)
    assert.strictEqual(res.nightAllowance, 500)
    assert.strictEqual(res.billedDays, 5)
    // 5 * 1500 = 7500. 3% fee = 225. Night = 500.
    // driverPay = (7500 - 225) + 500 = 7775. Total = (7500 + 225) + 500 = 8225.
    assert.strictEqual(res.driverBase, 7500)
    assert.strictEqual(res.fareSummary.ownerFee, 225)
    assert.strictEqual(res.driverPay, 7775)
    assert.strictEqual(res.totalPayable, 8225)
  })

  // Scenario 9: Exact hourly prorating for long trip (4h at own board = 500)
  it('9. Exact hourly prorating (4h at own board = 500)', () => {
    const res = computeFare({
      tripType: 'long',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T14:00:00+05:30', // daytime
      durationHours: 4,
    })
    // 4 * 125 = 500. 3% fee = 15.
    assert.strictEqual(res.driverBase, 500)
    assert.strictEqual(res.fareSummary.ownerFee, 15)
    assert.strictEqual(res.driverPay, 485)
    assert.strictEqual(res.totalPayable, 515)
  })

  // Scenario 10: Different device time zone gives the same result
  it('10. Different device time zone gives the same result', () => {
    const res = computeFare({
      tripType: 'local',
      boardType: 'own',
      startDatetime: '2026-10-29T21:00',
      durationDays: 1,
    })
    assert.strictEqual(res.isNightPickup, true)
    assert.strictEqual(res.nightAllowance, 200)
    assert.strictEqual(res.driverBase, 1300)
    assert.strictEqual(res.driverPay, 1461)
    assert.strictEqual(res.totalPayable, 1539)
  })

  // Scenario 11: Invariant: totalPayable === driverPay + platformRevenue in every case
  it('11. Invariant: totalPayable = driverPay + platformRevenue in every case', () => {
    const testCases: any[] = [
      { tripType: 'local', boardType: 'own', startDatetime: '2026-10-29T12:00:00+05:30', durationDays: 1 },
      { tripType: 'local', boardType: 't_board', startDatetime: '2026-10-29T23:00:00+05:30', durationDays: 2 },
      { tripType: 'one_way', subTripMode: 'one_way', boardType: 'own', startDatetime: '2026-10-29T03:00:00+05:30', durationHours: 7 },
      { tripType: 'long', boardType: 'own', startDatetime: '2026-10-29T22:00:00+05:30', endDatetime: '2026-10-31T20:00:00+05:30' },
      { tripType: 'long', boardType: 't_board', startDatetime: '2026-10-29T08:00:00+05:30', endDatetime: '2026-10-30T10:00:00+05:30' },
    ]

    for (const tc of testCases) {
      const res = computeFare(tc)
      const expectedRevenue = res.fareSummary.ownerFee + res.fareSummary.driverFee
      assert.strictEqual(
        res.totalPayable - res.driverPay,
        expectedRevenue,
        `Failed invariant for ${JSON.stringify(tc)}: totalPayable=${res.totalPayable}, driverPay=${res.driverPay}`
      )
    }
  })

  // Scenario 12: Distinct night allowance rules (₹500 for long trip, ₹200 for local trip)
  it('12. Night drive allowance distinguishes trip type: ₹500 for long, ₹200 for local', () => {
    const localNight = computeFare({
      tripType: 'local',
      boardType: 'own',
      startDatetime: '2026-10-29T23:00:00+05:30',
      durationDays: 1,
    })
    assert.strictEqual(localNight.isNightPickup, true)
    assert.strictEqual(localNight.nightAllowance, 200)

    const localOneWayNight = computeFare({
      tripType: 'one_way',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T23:00:00+05:30',
      durationHours: 3,
    })
    assert.strictEqual(localOneWayNight.isNightPickup, true)
    assert.strictEqual(localOneWayNight.nightAllowance, 200)

    const longNight = computeFare({
      tripType: 'long',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T23:00:00+05:30',
      durationHours: 6,
    })
    assert.strictEqual(longNight.isNightPickup, true)
    assert.strictEqual(longNight.nightAllowance, 500)
  })

  // Scenario 14: Pickup after 6:00 PM (18:30) returning next day is billed as 2-day trip (₹3,000 for Own, ₹2,400 for T-Board) with 0 night allowance
  it('14. Pickup after 6:00 PM (18:30) returning next day is billed as 2-day trip (₹3,000 for Own, ₹2,400 for T-Board) with 0 night allowance', () => {
    const ownRes = computeFare({
      tripType: 'long',
      boardType: 'own',
      startDatetime: '2026-10-29T18:30:00+05:30',
      endDatetime: '2026-10-30T17:00:00+05:30',
    })
    assert.strictEqual(ownRes.isOvernightRoundTrip, true)
    assert.strictEqual(ownRes.isNightPickup, false)
    assert.strictEqual(ownRes.nightAllowance, 0)
    assert.strictEqual(ownRes.billedDays, 2)
    assert.strictEqual(ownRes.driverBase, 3000)
    assert.strictEqual(ownRes.driverPay, 2910)
    assert.strictEqual(ownRes.totalPayable, 3090)

    const tRes = computeFare({
      tripType: 'long',
      boardType: 't_board',
      startDatetime: '2026-10-29T18:30:00+05:30',
      endDatetime: '2026-10-30T17:00:00+05:30',
    })
    assert.strictEqual(tRes.isOvernightRoundTrip, true)
    assert.strictEqual(tRes.isNightPickup, false)
    assert.strictEqual(tRes.nightAllowance, 0)
    assert.strictEqual(tRes.billedDays, 2)
    assert.strictEqual(tRes.driverBase, 2400)
    assert.strictEqual(tRes.driverPay, 2328)
    assert.strictEqual(tRes.totalPayable, 2472)
  })

  // Scenario 13: Long trip booking (one-way) hourly prorating
  it('13. Long trip booking (one-way): (1500 ÷ 12) × hours = ₹125/hr (e.g. 6-hour one-way trip costs 125 × 6 = 750)', () => {
    // 6-hour one-way long trip on Own Board (Daytime)
    const own6h = computeFare({
      tripType: 'long',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T10:00:00+05:30',
      durationHours: 6,
    })
    assert.strictEqual(own6h.isNightPickup, false)
    assert.strictEqual(own6h.nightAllowance, 0)
    assert.strictEqual(own6h.driverBase, 750)
    assert.strictEqual(own6h.fareSummary.ownerFee, 23)
    assert.strictEqual(own6h.fareSummary.driverFee, 23)
    assert.strictEqual(own6h.driverPay, 728)
    assert.strictEqual(own6h.totalPayable, 773)
    assert.strictEqual(own6h.billedDays, 1)
    assert.ok(own6h.formula.includes('750'))

    // 6-hour one-way long trip on T-Board (Daytime): 100 * 6 = 600
    const t6h = computeFare({
      tripType: 'long',
      subTripMode: 'one_way',
      boardType: 't_board',
      startDatetime: '2026-10-29T10:00:00+05:30',
      durationHours: 6,
    })
    assert.strictEqual(t6h.isNightPickup, false)
    assert.strictEqual(t6h.nightAllowance, 0)
    assert.strictEqual(t6h.driverBase, 600)
    assert.strictEqual(t6h.fareSummary.ownerFee, 18)
    assert.strictEqual(t6h.driverPay, 582)
    assert.strictEqual(t6h.totalPayable, 618)

    // 3-hour one-way long trip on Own Board: 125 * 3 = 375
    const own3h = computeFare({
      tripType: 'long',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T10:00:00+05:30',
      durationHours: 3,
    })
    assert.strictEqual(own3h.driverBase, 375)
    assert.strictEqual(own3h.fareSummary.ownerFee, 11)
    assert.strictEqual(own3h.driverPay, 364)
    assert.strictEqual(own3h.totalPayable, 386)

    // 6-hour one-way long trip with Night drive (starts at 22:00 IST): (750 - 23) + 500 = 1228 driver pay
    const own6hNight = computeFare({
      tripType: 'long',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T22:00:00+05:30',
      durationHours: 6,
    })
    assert.strictEqual(own6hNight.isNightPickup, true)
    assert.strictEqual(own6hNight.nightAllowance, 500)
    assert.strictEqual(own6hNight.driverBase, 750)
    assert.strictEqual(own6hNight.driverPay, 1228)
    assert.strictEqual(own6hNight.totalPayable, 1273)
  })

  // Scenario 15: Airport Transfer (local hourly rate, default 3h, night ₹200)
  it('15. Airport Transfer computes local hourly fare and ₹200 night allowance', () => {
    const dayAirport = computeFare({
      tripType: 'airport',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T10:00:00+05:30',
      durationHours: 3,
    })
    assert.strictEqual(dayAirport.driverBase, 325)
    assert.strictEqual(dayAirport.nightAllowance, 0)
    assert.strictEqual(dayAirport.fareSummary.ownerFee, 10)
    assert.strictEqual(dayAirport.fareSummary.driverFee, 10)
    assert.strictEqual(dayAirport.driverPay, 315)
    assert.strictEqual(dayAirport.totalPayable, 335)

    const nightAirport = computeFare({
      tripType: 'airport',
      subTripMode: 'one_way',
      boardType: 't_board',
      startDatetime: '2026-10-29T23:00:00+05:30',
      durationHours: 3,
    })
    assert.strictEqual(nightAirport.isNightPickup, true)
    assert.strictEqual(nightAirport.nightAllowance, 200)
    assert.strictEqual(nightAirport.driverBase, 250)
    assert.strictEqual(nightAirport.driverPay, 442)
    assert.strictEqual(nightAirport.totalPayable, 458)
  })
})
