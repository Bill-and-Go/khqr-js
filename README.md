# @bill-and-go/khqr

KHQR, Cambodia's payment QR, for JavaScript and TypeScript: make the text a bank app scans, read one
back with its checksum verified, the md5 Bakong knows it by, and an image of it. Ask NBC's Bakong
whether it was paid.

- **The core imports nothing and uses no Node API**: Node, browsers, React Native, edge workers.
- Writes exactly what NBC's own `bakong-khqr` SDK writes, checked against the SDK's test strings.
- Money in **integer minor units** with a currency code: riel whole, dollars in cents.
- ES modules and CommonJS, with types.

Made by bill&go for [BasilBook](https://billandgo.app), MIT. The PHP twin is
[`bill-and-go/khqr`](https://packagist.org/packages/bill-and-go/khqr) on Packagist, with **the same
calls**: `encodeKhqr` here is `Khqr::encode` there, and every call below is in both (see
[the same calls in PHP](#the-same-calls-in-php)).

## Install

```sh
npm install @bill-and-go/khqr
```

`pnpm add` and `yarn add` work the same. Node 18 or later. The image library
([`qrcode`](https://www.npmjs.com/package/qrcode)) comes with the package, so images work out of
the box; only `@bill-and-go/khqr/image` loads it, so the core stays free of it.

## Quick start

```ts
import { encodeKhqr, decodeKhqr, khqrMd5 } from '@bill-and-go/khqr';

const now = Date.now();
const input = {
  accountId: 'lotus_lime@aclb', // the Bakong account the money lands in
  merchantName: 'Lotus & Lime',
  merchantCity: 'Siem Reap',
  amount: 450, // $4.50, in cents
  currency: 'USD',
  billNumber: '20261115-0007',
  createdAt: now,
  expiresAt: now + 5 * 60_000, // bank apps refuse it after five minutes
};
const qr = encodeKhqr(input);

decodeKhqr(qr).amount; // 450
khqrMd5(qr); // what Bakong's check_transaction_by_md5 takes
```

## A string or an image

The text is the payment; the image is the text drawn as a QR code. Show either.

```ts
import { khqrImage } from '@bill-and-go/khqr/image';

const dataUrl = await khqrImage(qr); // PNG data URL, 512 px: <img src={dataUrl}>
const svg = await khqrImage(qr, { type: 'svg', as: 'bytes' }); // an SVG file's bytes
const png = await khqrImage(input, { type: 'png', as: 'bytes', size: 300, margin: 2 }); // made from the input first
```

SVG works everywhere. PNG is drawn by `qrcode`'s renderer in Node and by a canvas in a browser;
React Native has neither, so draw SVG there (for example with `react-native-svg`).

## Has it been paid? (Bakong)

```ts
import { BakongClient } from '@bill-and-go/khqr/bakong';
import { khqrMd5 } from '@bill-and-go/khqr';

const bakong = new BakongClient({
  token: process.env.BAKONG_TOKEN!, // from api-bakong.nbc.gov.kh
  email: 'you@example.com', // a refused token is renewed for it
  onTokenRenewed: (token) => saveSomewhere(token),
});

await bakong.check(khqrMd5(qr), { accountId: 'lotus_lime@aclb', amount: 450, currency: 'USD' });
// 'paid' | 'failed' | 'pending'
```

`check` says `paid` only when the account, the amount and the money all match what the QR asked
for; real money that does not match is `pending`, for a person to look at. It never throws.

## API

Every call, with its PHP twin. A TypeScript options object is PHP named arguments with the same
names; `Promise<T>` is `T` in PHP.

| TypeScript | PHP (`BasilBook\Khqr\`) | Returns | Throws |
|---|---|---|---|
| `encodeKhqr(input)` | `Khqr::encode($input)` | The KHQR text | `KhqrInputError`: `problem` `currency`, `account`, `amount` or `lifetime` |
| `decodeKhqr(text)` | `Khqr::decode($text)` | `KhqrDecoded` | `KhqrDecodeError`: `problem` `format`, `crc` or `field` |
| `readKhqrFields(text)` | `Khqr::readFields($text)` | Tag to value | `KhqrDecodeError` (`format`) |
| `khqrField(tag, value)` | `Khqr::field($tag, $value)` | One field: tag, two-digit length, value | |
| `khqrAmount(minor, currency)` | `Khqr::amount($minor, $currency)` | `20900`, `5`, `4.50` | `KhqrInputError` (`amount`, then `currency`) |
| `khqrMinor(amount, currency)` | `Khqr::minor($amount, $currency)` | Minor units, or null | |
| `khqrDecimals(currency)` | `Khqr::decimals($currency)` | 0 for riel, 2 for dollars | `KhqrInputError` (`currency`) |
| `khqrTakes(currency)` | `Khqr::takes($currency)` | `KHR` or `USD` | |
| `isBakongAccountId(id)` | `Khqr::isBakongAccountId($id)` | `name@bank`, up to 32 | |
| `khqrMd5(text)` | `Khqr::md5($text)` | 32 lower-case hex | |
| `crc16(text)` | `Khqr::crc16($text)` | Four upper-case hex, over the UTF-8 bytes | |
| `khqrImage(source, options?)` (`/image`) | `Khqr::image($source, type:, as:, size:, margin:, errorCorrection:)` | A data URL, or the file's bytes | `KhqrImageError` |
| `new BakongClient(config)` (`/bakong`) | `new Bakong\BakongClient($config, $http?)` | | |
| `bakong.check(md5, { accountId, amount, currency })` | `->check($md5, accountId:, amount:, currency:)` | `'paid'`, `'failed'` or `'pending'` | never |
| `bakong.accountExists(accountId)` | `->accountExists($accountId)` | true, false, or null when it could not be asked | never |
| `bakong.renewToken()` | `->renewToken()` | Whether a new token came | never |
| `bakong.configured`, `bakong.token` | `->configured()`, `->token()` | A token is held; the one in use | |
| `KHQR_CURRENCY`, `KHQR_CURRENCY_CODE`, `KHQR_MAX`, `BAKONG_URL` | `Khqr::CURRENCY`, `Khqr::CURRENCY_CODE`, `Khqr::MAX`, `BakongClient::URL` | ISO numbers both ways; field limits; Bakong's address | |

### `encodeKhqr(input: KhqrInput): string`

The KHQR text for one payment: dynamic (the amount on it), an individual's account (tag 29), with a
lifetime (tag 99) and a CRC-16 at the end.

| `KhqrInput` | | |
|---|---|---|
| `accountId` | string | Bakong account, `name@bank`, up to 32 characters (trimmed) |
| `merchantName` | string | Who the payer pays. Latin only (accents folded, the rest dropped), cut to 25; `Shop` when nothing is left |
| `merchantCity` | string? | Cut to 15; `Phnom Penh` when not given |
| `amount` | number | Integer minor units, above zero |
| `currency` | string | `KHR` or `USD` |
| `billNumber` | string? | On the payer's receipt (tag 62/01), cut to 25 |
| `storeLabel` | string? | The store's name on the receipt (tag 62/03), cut to 25 |
| `createdAt`, `expiresAt` | number | Epoch milliseconds; `expiresAt` after `createdAt` |

### `decodeKhqr(text: string): KhqrDecoded`

Reads a KHQR back, exactly as the PHP twin reads it. Spaces and line breaks around the code are
dropped; field lengths count characters; the checksum (over the UTF-8 bytes, or the UTF-16 units a
JavaScript encoder may have counted for Khmer in tag 64) is verified first. It throws
`KhqrDecodeError` with a `problem`:

- `format`: the fields do not read as tag, length, value; a tag is written twice; the code does not
  start with `000201`, end with its checksum (tag 63), or name a Bakong account (tag 29 or 30);
- `crc`: the checksum is not the one its fields make (the code was changed or damaged);
- `field`: a money other than riel or dollars, an amount that is not above zero or has too many
  decimals, a lifetime that is not milliseconds.

`KhqrDecoded`: `tags` (every top-level field), `pointOfInitiation` (`12` amount on the code, `11`
payer types it), `accountType` (`individual` tag 29, `merchant` tag 30), `accountId`, `account` (the
account tag's fields), `acquiringBank`, `merchantId` (merchant codes only), `merchantCategoryCode`,
`merchantName`, `merchantCity`, `countryCode`, `currency` (`KHR` or `USD`), `amount` (minor units,
null when none), `billNumber`, `mobileNumber`, `storeLabel`, `terminalLabel`, `purpose`,
`additional` (tag 62's fields), `alternateLanguage` (tag 64's fields), `createdAt`, `expiresAt`
(epoch ms or null), `crc`. Fields a code does not carry are `null`.

`khqrMd5` is pure JavaScript, the same as Node's `createHash('md5')` over the UTF-8 text. MD5 is for
this lookup only; never for passwords or signatures.

### `@bill-and-go/khqr/image`

`khqrImage(source: string | KhqrInput, options?): Promise<string | Uint8Array>`. The image is
always drawn from the text, so it scans as exactly that text.

| option | default | |
|---|---|---|
| `type` | `'png'` | `'png'` or `'svg'` |
| `as` | `'dataUrl'` | `'dataUrl'` (a string) or `'bytes'` (a `Uint8Array`) |
| `size` | `512` | The whole image's width and height, pixels |
| `margin` | `4` | Quiet zone, in modules |
| `errorCorrection` | `'M'` | `L`, `M`, `Q` or `H` |

An empty text, an option out of range, or a text too long for a QR code throws `KhqrImageError`.

### `@bill-and-go/khqr/bakong`

| `BakongConfig` | |
|---|---|
| `token` | Bakong Open API token. Empty: nothing is asked |
| `email?` | The email the token was made for; a 401 renews the token once |
| `baseUrl?` | `https://api-bakong.nbc.gov.kh` unless given |
| `timeoutMs?` | 8000 |
| `onTokenRenewed?(token)` | Told the new token, to keep it |
| `log?(level, message)` | `info`, `warn`, `error`; never a secret |
| `fetch?` | Your `fetch`; the global one otherwise (PHP: a PSR-18 client) |

`check` takes `amount` in minor units. It asks `/v1/check_transaction_by_md5`, `accountExists` asks
`/v1/check_bakong_account`; a no answer, an HTTP error or an answer it cannot read is `pending`
(or `null`), never a throw.

## Errors

| Class (PHP: `…Exception`) | Extends | When |
|---|---|---|
| `KhqrInputError` | `RangeError` | `encodeKhqr`, `khqrAmount`, `khqrDecimals` cannot make what a bank app would take |
| `KhqrDecodeError` | `RangeError` | `decodeKhqr`, `readKhqrFields` were given something that is not a KHQR |
| `KhqrImageError` | `Error` | `khqrImage` could not draw it |

## The same calls in PHP

`composer require bill-and-go/khqr` gives the same calls, the same results and the same errors, checked
by tests that run this package's own answers (`tests/fixtures/ts-vectors.json`). What differs is
only each language's own way:

- a function here is a static method of `Khqr` there, without the word KHQR (`khqrMd5` → `Khqr::md5`);
- an options object here is named arguments there (`khqrImage(qr, { size: 300 })` → `Khqr::image($qr, size: 300)`);
- `Promise` here, a plain return there; `Uint8Array` bytes here, a binary string there;
- a getter here (`bakong.token`) is a method there (`->token()`);
- `fetch` here, a PSR-18 HTTP client there (Guzzle when none is given);
- `…Error` here, `…Exception` there, with the same properties (`problem`).

## Sandbox and production

KHQR itself has no sandbox: a code is a code. NBC's test accounts end in `@devb` (as in the SDK's
examples); a real shop's ends in its bank's code (`@aclb`, `@abaa`…). Bakong's API is the
production one unless you give `baseUrl`.

## Contributing and tests

The package lives in BasilBook's BasilBook repository at `packages/khqr`; its PHP twin at
`packages/php/khqr`. A change to one is made to both: build, then run `node packages/php-vectors.mjs`
to write the PHP tests' vectors from this package, and run both test suites.

```sh
pnpm --filter @bill-and-go/khqr build
pnpm --filter @bill-and-go/khqr test
pnpm --filter @bill-and-go/khqr typecheck
```

Report a security issue privately through GitHub's *Report a vulnerability* on the repository, not
in a public issue.

## License

MIT © BasilBook. See [LICENSE](./LICENSE).
