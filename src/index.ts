/**
 * @bill-and-go/khqr (#1687): KHQR, Cambodia's payment QR — make the text a bank app scans, read one
 * back with its checksum verified, and its md5 for Bakong. The core imports nothing and uses no Node
 * API: it runs in Node, a browser, React Native or an edge worker. The image of a code is `@bill-and-go/khqr/image`;
 * asking Bakong whether one was paid is `@bill-and-go/khqr/bakong`. The PHP twin, `bill-and-go/khqr`, has
 * the same calls (`Khqr::encode`, `Khqr::decode`, …): see the README.
 */
export { encodeKhqr, crc16, isBakongAccountId, khqrField, KHQR_MAX, type KhqrInput } from './encode.js';
export { decodeKhqr, readKhqrFields, type KhqrDecoded } from './decode.js';
export { khqrAmount, khqrMinor, khqrTakes, khqrDecimals, KHQR_CURRENCY, KHQR_CURRENCY_CODE } from './money.js';
export { khqrMd5 } from './md5.js';
export { KhqrInputError, KhqrDecodeError, KhqrImageError, type KhqrInputProblem, type KhqrDecodeProblem } from './errors.js';
