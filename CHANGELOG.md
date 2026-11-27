# Changelog

Every version of `@bill-and-go/khqr`, newest first. The PHP twin `bill-and-go/khqr` carries the same
version for the same change: the same calls, checked against the same test vectors. Versions follow
[semantic versioning](https://semver.org).


## Renamed

Published as `@bill-and-go/khqr`, from `github.com/Bill-and-Go/khqr-js`, made by bill&go;
`@basilbook/khqr` is deprecated for it. The calls and their behavior are unchanged.
## 0.1.0 — unreleased

The first release, taken out of BasilBook.

- `encodeKhqr`: the KHQR text for one payment, as NBC’s `bakong-khqr` SDK writes it, with `crc16` (over the UTF-8 bytes), `khqrAmount`, `khqrMinor`, `khqrDecimals`, `khqrTakes`, `isBakongAccountId`, `khqrField` and `KHQR_CURRENCY`, `KHQR_CURRENCY_CODE`, `KHQR_MAX`.
- `decodeKhqr`: a KHQR read back into its fields (`KhqrDecoded`), its checksum verified; `readKhqrFields`. `KhqrDecodeError` names the problem: `format`, `crc` or `field`.
- `khqrMd5`: the md5 Bakong knows a KHQR by, in pure JavaScript.
- `@bill-and-go/khqr/image`: `khqrImage`, a KHQR as PNG or SVG, bytes or a data URL (`KhqrImageError`). Drawn with `qrcode`, a dependency of the package; only this subpath loads it.
- `@bill-and-go/khqr/bakong`: `BakongClient`, whether a KHQR was paid (`check`), whether an account exists, token renewal.
- Typed errors: `KhqrInputError`, `KhqrDecodeError`, `KhqrImageError`.
