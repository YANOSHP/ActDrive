import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildUpiPayUrl,
  commissionAmount,
  commissionPlan,
  driverCommissionPercent,
  formatUpiAmount,
  isValidUpiId,
  isValidUtr,
  normalizeUtr,
} from '../src/lib/commission.ts'
import { isTrustedSender, parseBankCredit } from '../supabase/functions/_shared/bankCredit.ts'

describe('commission rules', () => {
  test('owner pays upfront: driver pays only their own 3%', () => {
    assert.equal(driverCommissionPercent('owner_upfront', true), 3)
  })

  test('owner does not pay upfront: driver pays both shares, 6%', () => {
    assert.equal(driverCommissionPercent('driver_full', false), 6)
  })

  test('an upfront booking whose payment was never verified charges the driver both shares', () => {
    assert.equal(driverCommissionPercent('owner_upfront', false), 6)
  })

  test('bookings from before the change keep the driver-only commission', () => {
    assert.equal(driverCommissionPercent(undefined, false), 3)
  })

  test('nobody is charged twice: the two options collect the same total', () => {
    const upfront = commissionPlan('owner_upfront', 1500, 1500)
    const later = commissionPlan('driver_full', 1500, 1500)
    assert.equal(upfront.ownerPaysActDriveNow, 45)
    assert.equal(upfront.driverPaysActDrive, 45)
    assert.equal(later.ownerPaysActDriveNow, 0)
    assert.equal(later.driverPaysActDrive, 90)
    assert.equal(upfront.ownerPaysActDriveNow + upfront.driverPaysActDrive, later.driverPaysActDrive)
  })

  test('the driver keeps the same either way: the owner hands over their share with the fare', () => {
    const upfront = commissionPlan('owner_upfront', 1500, 1700)
    const later = commissionPlan('driver_full', 1500, 1700)
    assert.equal(upfront.ownerPaysDriver, 1700)
    assert.equal(later.ownerPaysDriver, 1745)
    assert.equal(upfront.driverKeeps, 1655)
    assert.equal(later.driverKeeps, 1655)
  })

  test('commission rounds up to whole rupees and the owner pays at least ₹1', () => {
    assert.equal(commissionAmount(1517, 3), 46) // 45.51 rounds up to nearest whole rupee
    assert.equal(commissionAmount(1510, 3), 46) // 45.30 rounds up to 46
    assert.equal(commissionAmount(10, 3, 1), 1)
    assert.equal(commissionAmount(0, 3), 0)
  })
})

describe('UPI payment links', () => {
  const payment = { upiId: 'actdrive@okhdfcbank', payeeName: 'ActDrive Services', amount: 45.17, note: 'ActDrive booking 1042' }

  test('fills in payee, exact amount and note', () => {
    const url = buildUpiPayUrl(payment)
    assert.equal(url, 'upi://pay?pa=actdrive@okhdfcbank&pn=ActDrive%20Services&am=45.17&cu=INR&tn=ActDrive%20booking%201042')
  })

  test('opens Google Pay directly on Android and iOS', () => {
    assert.ok(buildUpiPayUrl(payment, 'gpay-android').startsWith('tez://upi/pay?pa=actdrive@okhdfcbank&'))
    assert.ok(buildUpiPayUrl(payment, 'gpay-ios').startsWith('gpay://upi/pay?'))
    assert.match(buildUpiPayUrl(payment, 'gpay-android-web'), /^intent:\/\/pay\?.*#Intent;scheme=upi;package=com\.google\.android\.apps\.nbu\.paisa\.user;end$/)
  })

  test('amounts always have two decimals', () => {
    assert.equal(formatUpiAmount(45), '45.00')
    assert.equal(formatUpiAmount(45.1), '45.10')
    assert.equal(formatUpiAmount(45.175), '45.18')
  })

  test('UPI IDs and reference numbers are checked', () => {
    assert.ok(isValidUpiId('actdrive@okhdfcbank'))
    assert.ok(isValidUpiId('9876543210@ybl'))
    assert.ok(!isValidUpiId('actdrive'))
    assert.ok(!isValidUpiId('act drive@ok'))
    assert.ok(isValidUtr('4345 1234 5678'))
    assert.equal(normalizeUtr('4345-1234-5678'), '434512345678')
    assert.ok(!isValidUtr('12345'))
  })
})

describe('bank credit alerts', () => {
  const samples: [string, string, number, string | null][] = [
    ['HDFC', 'Money Received - INR 45.17 in your HDFC Bank A/c xx1234 on 07-12-26 from VPA ravi@okicici (UPI 434512345678)', 45.17, '434512345678'],
    ['HDFC (old)', 'Rs.45.17 credited to a/c XXXXXX1234 on 07-12-26 by a/c linked to VPA ravi@okaxis (UPI Ref No 434512345678).', 45.17, '434512345678'],
    ['SBI', 'Dear UPI user A/C X1234 credited by Rs45.17 on date 07Dec26 trf from RAVI KUMAR Refno 434512345678. If not u? call 1800111109. -SBI', 45.17, '434512345678'],
    ['SBI (no Rs)', 'Dear UPI user A/C X2796 credited by 44.83 on date 07Dec26 trf from RAVI KUMAR Refno 633393718921 If not u? call-1800111109 for other services-18001234-SBI', 44.83, '633393718921'],
    ['SBI (UPI user)', 'Dear SBI UPI User, ur A/cX2796 credited by Rs44.83 on 07Dec26 by  (Ref no 633393718921)', 44.83, '633393718921'],
    ['ICICI', 'ICICI Bank Account XX234 credited:Rs. 45.17 on 07-Dec-26. Info UPI-434512345678-RAVI. Available Balance is Rs. 1,234.00.', 45.17, '434512345678'],
    ['Axis', 'INR 1,045.17 credited to A/c no. XX1234 on 07-12-26 at 10:11:12 IST. Info- UPI/P2A/434512345678/RAVI KUMAR/HDFC BANK', 1045.17, '434512345678'],
    ['Kotak', 'Received Rs.45.17 in your Kotak Bank A/c X1234 from ravi@okhdfc on 07-12-26.UPI Ref:434512345678.', 45.17, '434512345678'],
  ]

  for (const [bank, text, amount, utr] of samples) {
    test(`reads a ${bank} credit alert`, () => {
      const c = parseBankCredit(text)
      assert.ok(c, 'should parse')
      assert.equal(c.amount, amount)
      assert.equal(c.utr, utr)
    })
  }

  test('ignores the available balance when finding the amount', () => {
    const c = parseBankCredit('Available Bal Rs 9,999.00. A/c XX1234 credited with Rs 45.17 UPI Ref 434512345678')
    assert.equal(c?.amount, 45.17)
  })

  test('debits, OTPs and collect requests are not credits', () => {
    assert.equal(parseBankCredit('Rs.45.17 debited from A/c XX1234 to VPA x@ybl UPI Ref 434512345678'), null)
    assert.equal(parseBankCredit('123456 is your OTP for a payment of Rs 45.17. Do not share.'), null)
    assert.equal(parseBankCredit('ravi@okicici has requested money of Rs 45.17 from you. Collect request will be credited on approval'), null)
    assert.equal(parseBankCredit('Hello, how are you?'), null)
    // A real SBI debit alert
    assert.equal(parseBankCredit('Dear UPI user A/C X2796 debited by 10.00 on date 29Nov26 trf to Saranya Manikand Refno 633393718921 If not u? call-1800111109 for other services-18001234-SBI'), null)
  })

  test('only registered bank senders are trusted', () => {
    const trusted = ['HDFCBK', 'alerts@hdfcbank.net']
    assert.ok(isTrustedSender('AD-HDFCBK', trusted))
    assert.ok(isTrustedSender('VM-HDFCBK-S', trusted))
    assert.ok(isTrustedSender('HDFC Bank <alerts@hdfcbank.net>', trusted))
    assert.ok(!isTrustedSender('+919876543210', trusted))
    assert.ok(!isTrustedSender('AD-HDFCBX', trusted))
    assert.ok(!isTrustedSender('alerts@hdfcbank.net.evil.com', trusted))
    assert.ok(!isTrustedSender('', trusted))
    assert.ok(isTrustedSender('JD-CBSSBI', ['CBSSBI', 'SBIUPI']))
    assert.ok(isTrustedSender('AD-SBIUPI-S', ['CBSSBI', 'SBIUPI']))
    assert.ok(!isTrustedSender('JD-CBSSBX', ['CBSSBI', 'SBIUPI']))
  })
})
