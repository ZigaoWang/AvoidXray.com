/**
 * The signed token in an email-change confirmation link.
 *
 * The token is the whole pending request, since nothing is stored for it, so
 * everything that protects the account is in how it is read: a token that was
 * altered, signed with another key, expired, or made for the account as it
 * used to be has to be refused, and input that is not a token at all has to
 * be refused without throwing.
 *
 *   npx tsx scripts/test/emailChange.test.ts
 */
import crypto from 'node:crypto'
import {
  EMAIL_CHANGE_TTL_MS,
  emailChangeBinding,
  emailChangeStillBound,
  readEmailChange,
  signEmailChange,
} from '../../src/lib/emailChange'

let pass = 0
let fail = 0

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    pass++
    console.log(`  PASS ${name}`)
  } else {
    fail++
    console.error(`  FAIL ${name}${detail ? `: ${detail}` : ''}`)
  }
}

const SECRET = 'unit-test-secret'
const NOW = Date.UTC(2025, 0, 1)
const account = { id: 'user_1', email: 'old@example.invalid', sessionVersion: 3 }
const NEW_EMAIL = 'new@example.invalid'

const b64 = (value: string) => Buffer.from(value).toString('base64url')
/** Replaces one character with a different one from the same alphabet. */
const flip = (value: string, at: number) => value.slice(0, at) + (value[at] === 'A' ? 'B' : 'A') + value.slice(at + 1)

function main() {
  const token = signEmailChange(SECRET, account, NEW_EMAIL, NOW)
  const [payload, signature] = token.split('.')

  console.log('round trip')
  {
    const request = readEmailChange(SECRET, token, NOW + 1000)
    check('a fresh token reads back', request !== null)
    check('it names the account', request?.userId === account.id)
    check('it names the new address', request?.newEmail === NEW_EMAIL)
    check('it expires an hour after it was made', request?.expiresAt === NOW + EMAIL_CHANGE_TTL_MS)
    check('it is bound to the account as it is', request !== null && emailChangeStillBound(SECRET, request, account))
    check('the new address is stored in lower case',
      readEmailChange(SECRET, signEmailChange(SECRET, account, 'New@Example.Invalid', NOW), NOW)?.newEmail === NEW_EMAIL)
    check('the token is safe in a URL', /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
    check('the old address is not readable in the token',
      !Buffer.from(payload, 'base64url').toString('utf8').includes(account.email))
  }

  console.log('\ntampered payload')
  {
    const forged = b64(JSON.stringify({
      ...JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
      newEmail: 'attacker@example.invalid',
    }))
    check('a rewritten address under the old signature is refused', readEmailChange(SECRET, `${forged}.${signature}`, NOW) === null)
    check('one changed character is refused', readEmailChange(SECRET, `${flip(payload, 5)}.${signature}`, NOW) === null)
    const later = b64(JSON.stringify({
      ...JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
      expiresAt: NOW + 365 * 24 * EMAIL_CHANGE_TTL_MS,
    }))
    check('a pushed-back expiry is refused', readEmailChange(SECRET, `${later}.${signature}`, NOW) === null)
  }

  console.log('\ntampered signature')
  {
    check('one changed character is refused', readEmailChange(SECRET, `${payload}.${flip(signature, 0)}`, NOW) === null)
    check('a truncated signature is refused', readEmailChange(SECRET, `${payload}.${signature.slice(0, 20)}`, NOW) === null)
    check('an empty signature is refused', readEmailChange(SECRET, `${payload}.`, NOW) === null)
    check('a token signed with another secret is refused', readEmailChange('another-secret', token, NOW) === null)
    // The raw site secret must not be the signing key: it signs sessions too.
    const rawKeySignature = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url')
    check('a signature made with the raw secret is refused', readEmailChange(SECRET, `${payload}.${rawKeySignature}`, NOW) === null)
  }

  console.log('\nexpiry')
  {
    check('readable just before the hour is up', readEmailChange(SECRET, token, NOW + EMAIL_CHANGE_TTL_MS - 1) !== null)
    check('refused at the hour', readEmailChange(SECRET, token, NOW + EMAIL_CHANGE_TTL_MS) === null)
    check('refused long after', readEmailChange(SECRET, token, NOW + 30 * 24 * EMAIL_CHANGE_TTL_MS) === null)
  }

  console.log('\nbinding')
  {
    const request = readEmailChange(SECRET, token, NOW)!
    check('dies when the email changes', !emailChangeStillBound(SECRET, request, { ...account, email: NEW_EMAIL }))
    check('dies when the session version changes', !emailChangeStillBound(SECRET, request, { ...account, sessionVersion: 4 }))
    check('does not apply to another account', !emailChangeStillBound(SECRET, request, { ...account, id: 'user_2' }))
    check('another account with the same email and version has a different binding',
      emailChangeBinding(SECRET, account) !== emailChangeBinding(SECRET, { ...account, id: 'user_2' }))
    check('a binding of the wrong length is refused without throwing',
      !emailChangeStillBound(SECRET, { ...request, binding: 'short' }, account))
    check('letter case in the stored email does not matter',
      emailChangeStillBound(SECRET, request, { ...account, email: 'OLD@example.invalid' }))
  }

  console.log('\ngarbage input')
  {
    const garbage: unknown[] = [
      undefined, null, 0, 42, {}, [], true, '', '.', '..', 'a', 'a.b', 'a.b.c', `${payload}`, `.${signature}`,
      `${token}.extra`, 'not a token at all', '%%%.%%%', `${payload}.${'A'.repeat(43)}`, 'x'.repeat(5000),
      `${b64('not json')}.${signature}`,
    ]
    let threw = false
    let accepted = 0
    for (const value of garbage) {
      try {
        if (readEmailChange(SECRET, value, NOW) !== null) accepted++
      } catch {
        threw = true
      }
    }
    check('nothing throws', !threw)
    check('nothing is accepted', accepted === 0, `${accepted} accepted`)

    // Correctly signed, so these reach the payload checks.
    const sign = (body: string) => {
      const key = Buffer.from(crypto.hkdfSync('sha256', SECRET, '', 'avoidxray:email-change:token:v1', 32))
      return `${body}.${crypto.createHmac('sha256', key).update(body).digest('base64url')}`
    }
    check('the test signs the way the module does', readEmailChange(SECRET, sign(payload), NOW) !== null)
    const shapes: unknown[] = [
      'text', 7, null, [], {},
      { userId: 'user_1', newEmail: NEW_EMAIL, binding: 'x' },
      { userId: 'user_1', newEmail: NEW_EMAIL, binding: 'x', expiresAt: 'tomorrow' },
      { userId: 1, newEmail: NEW_EMAIL, binding: 'x', expiresAt: NOW + 1000 },
      { userId: 'user_1', newEmail: '', binding: 'x', expiresAt: NOW + 1000 },
      { userId: 'user_1', newEmail: NEW_EMAIL, binding: null, expiresAt: NOW + 1000 },
    ]
    check('a signed payload of the wrong shape is refused',
      shapes.every(shape => readEmailChange(SECRET, sign(b64(JSON.stringify(shape))), NOW) === null))
    check('signed bytes that are not JSON are refused', readEmailChange(SECRET, sign(b64('{not json')), NOW) === null)
  }
}

main()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)
