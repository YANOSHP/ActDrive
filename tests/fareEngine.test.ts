/**
 * Final Fare Engine Test Suite (Node Native Runner)
 * Verifies all 11 core scenarios, mathematical edge-cases, and invariants.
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
  it('1. 1-day local, daytime: own 1367 (pay 1300), t_board 1067 (pay 1000)', () => {
    const ownRes = computeFare({
      tripType: 'local',
      boardType: 'own',
      startDatetime: '2026-10-29T10:00:00+05:30',
      durationDays: 1,
    })
    assert.strictEqual(ownRes.isNightPickup, false)
    assert.strictEqual(ownRes.nightAllowance, 0)
    assert.strictEqual(ownRes.driverBase, 1300)
    assert.strictEqual(ownRes.driverPay, 1300)
    assert.strictEqual(ownRes.totalPayable, 1367)

    const tRes = computeFare({
      tripType: 'local',
      boardType: 't_board',
      startDatetime: '2026-10-29T10:00:00+05:30',
      durationDays: 1,
    })
    assert.strictEqual(tRes.isNightPickup, false)
    assert.strictEqual(tRes.nightAllowance, 0)
    assert.strictEqual(tRes.driverBase, 1000)
    assert.strictEqual(tRes.driverPay, 1000)
    assert.strictEqual(tRes.totalPayable, 1067)
  })

  // Scenario 2: 1-day local, night pickup
  it('2. 1-day local, night pickup: own 1867 (pay 1800), t_board 1567 (pay 1500)', () => {
    const ownRes = computeFare({
      tripType: 'local',
      boardType: 'own',
      startDatetime: '2026-10-29T22:00:00+05:30',
      durationDays: 1,
    })
    assert.strictEqual(ownRes.isNightPickup, true)
    assert.strictEqual(ownRes.nightAllowance, 500)
    assert.strictEqual(ownRes.driverBase, 1300)
    assert.strictEqual(ownRes.driverPay, 1800)
    assert.strictEqual(ownRes.totalPayable, 1867)

    const tRes = computeFare({
      tripType: 'local',
      boardType: 't_board',
      startDatetime: '2026-10-29T22:00:00+05:30',
      durationDays: 1,
    })
    assert.strictEqual(tRes.isNightPickup, true)
    assert.strictEqual(tRes.nightAllowance, 500)
    assert.strictEqual(tRes.driverBase, 1000)
    assert.strictEqual(tRes.driverPay, 1500)
    assert.strictEqual(tRes.totalPayable, 1567)
  })

  // Scenario 3: Outstation, pickup 22:00 day 1, return 18:00 day 2
  it('3. Outstation, pickup 22:00 day 1, return 18:00 day 2: billedDays 1, driverPay own 2000 / t_board 1700, totalPayable own 2067 / t_board 1767', () => {
    const ownRes = computeFare({
      tripType: 'long',
      boardType: 'own',
      startDatetime: '2026-10-29T22:00:00+05:30',
      endDatetime: '2026-10-30T18:00:00+05:30',
    })
    assert.strictEqual(ownRes.isNightPickup, true)
    assert.strictEqual(ownRes.nightAllowance, 500)
    assert.strictEqual(ownRes.billedDays, 1)
    assert.strictEqual(ownRes.driverBase, 1500)
    assert.strictEqual(ownRes.driverPay, 2000)
    assert.strictEqual(ownRes.totalPayable, 2067)

    const tRes = computeFare({
      tripType: 'long',
      boardType: 't_board',
      startDatetime: '2026-10-29T22:00:00+05:30',
      endDatetime: '2026-10-30T18:00:00+05:30',
    })
    assert.strictEqual(tRes.isNightPickup, true)
    assert.strictEqual(tRes.nightAllowance, 500)
    assert.strictEqual(tRes.billedDays, 1)
    assert.strictEqual(tRes.driverBase, 1200)
    assert.strictEqual(tRes.driverPay, 1700)
    assert.strictEqual(tRes.totalPayable, 1767)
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
    assert.strictEqual(res.driverPay, 2000)
    assert.strictEqual(res.totalPayable, 2067)
  })

  // Scenario 5: Outstation, pickup 08:00 day 1, end 20:00 day 2 (36h)
  it('5. Outstation, pickup 08:00 day 1, end 20:00 day 2 (36h): billedDays 2, no night allowance, own 3067 / t_board 2467', () => {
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
    assert.strictEqual(ownRes.driverPay, 3000)
    assert.strictEqual(ownRes.totalPayable, 3067)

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
    assert.strictEqual(tRes.driverPay, 2400)
    assert.strictEqual(tRes.totalPayable, 2467)
  })

  // Scenario 6: 4h local one-way at night
  it('6. 4h local one-way at night: own 1000, t_board 900', () => {
    const ownRes = computeFare({
      tripType: 'one_way',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T22:00:00+05:30',
      durationHours: 4,
    })
    // 4h own: round(4 * 1300 / 12) = 433. Night: 500. driverPay = 933. Total = 933 + 67 = 1000.
    assert.strictEqual(ownRes.driverBase, 433)
    assert.strictEqual(ownRes.nightAllowance, 500)
    assert.strictEqual(ownRes.driverPay, 933)
    assert.strictEqual(ownRes.totalPayable, 1000)

    const tRes = computeFare({
      tripType: 'one_way',
      subTripMode: 'one_way',
      boardType: 't_board',
      startDatetime: '2026-10-29T22:00:00+05:30',
      durationHours: 4,
    })
    // 4h t_board: round(4 * 1000 / 12) = 333. Night: 500. driverPay = 833. Total = 833 + 67 = 900.
    assert.strictEqual(tRes.driverBase, 333)
    assert.strictEqual(tRes.nightAllowance, 500)
    assert.strictEqual(tRes.driverPay, 833)
    assert.strictEqual(tRes.totalPayable, 900)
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

  // Scenario 8: Multi-day trip with night pickup: night allowance exactly 500, never multiplied
  it('8. Pickup 22:00 on a multi-day trip: night allowance exactly 500, never multiplied', () => {
    const res = computeFare({
      tripType: 'long',
      boardType: 'own',
      startDatetime: '2026-10-29T22:00:00+05:30',
      endDatetime: '2026-11-03T18:00:00+05:30', // 5-day trip
    })
    assert.strictEqual(res.isNightPickup, true)
    assert.strictEqual(res.nightAllowance, 500)
    assert.strictEqual(res.billedDays, 5)
    // 5 * 1500 = 7500. Night = 500. driverPay = 8000. Total = 8067.
    assert.strictEqual(res.driverBase, 7500)
    assert.strictEqual(res.driverPay, 8000)
    assert.strictEqual(res.totalPayable, 8067)
  })

  // Scenario 9: Rounding happens once (4h at own board = 433)
  it('9. Rounding happens once (4h at own board = 433)', () => {
    const res = computeFare({
      tripType: 'one_way',
      subTripMode: 'one_way',
      boardType: 'own',
      startDatetime: '2026-10-29T14:00:00+05:30', // daytime
      durationHours: 4,
    })
    // 4 * 1300 / 12 = 433.3333333333333 -> round once to 433
    assert.strictEqual(res.driverBase, 433)
    assert.strictEqual(res.driverPay, 433)
    assert.strictEqual(res.totalPayable, 433 + 67)
  })

  // Scenario 10: Different device time zone gives the same result
  it('10. Different device time zone gives the same result', () => {
    // If a string without offset is passed (e.g. from an HTML input "2026-10-29T21:00")
    // It should be consistently evaluated as 21:00 Asia/Kolkata
    const res = computeFare({
      tripType: 'local',
      boardType: 'own',
      startDatetime: '2026-10-29T21:00',
      durationDays: 1,
    })
    assert.strictEqual(res.isNightPickup, true)
    assert.strictEqual(res.nightAllowance, 500)
    assert.strictEqual(res.driverPay, 1800)
    assert.strictEqual(res.totalPayable, 1867)
  })

  // Scenario 11: Invariant totalPayable = driverPay + 67 in every case
  it('11. totalPayable = driverPay + 67 in every case', () => {
    const testCases: any[] = [
      { tripType: 'local', boardType: 'own', startDatetime: '2026-10-29T12:00:00+05:30', durationDays: 1 },
      { tripType: 'local', boardType: 't_board', startDatetime: '2026-10-29T23:00:00+05:30', durationDays: 2 },
      { tripType: 'one_way', subTripMode: 'one_way', boardType: 'own', startDatetime: '2026-10-29T03:00:00+05:30', durationHours: 7 },
      { tripType: 'long', boardType: 'own', startDatetime: '2026-10-29T22:00:00+05:30', endDatetime: '2026-10-31T20:00:00+05:30' },
      { tripType: 'long', boardType: 't_board', startDatetime: '2026-10-29T08:00:00+05:30', endDatetime: '2026-10-30T10:00:00+05:30' },
    ]

    for (const tc of testCases) {
      const res = computeFare(tc)
      assert.strictEqual(
        res.totalPayable,
        res.driverPay + 67,
        `Failed invariant for ${JSON.stringify(tc)}: totalPayable=${res.totalPayable}, driverPay=${res.driverPay}`
      )
    }
  })
})
