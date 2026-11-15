/**
 * What can go wrong making or reading a KHQR, as classes a caller can tell apart. Both extend
 * `RangeError`, so code that caught the old `RangeError` still catches them.
 */

/** Why a KHQR could not be made from what was given. */
export type KhqrInputProblem = 'currency' | 'account' | 'amount' | 'lifetime';

/** The input cannot make a KHQR a bank app would take: wrong money, account, amount or lifetime. */
export class KhqrInputError extends RangeError {
  override readonly name = 'KhqrInputError';
  constructor(
    readonly problem: KhqrInputProblem,
    message: string,
  ) {
    super(message);
  }
}

/** Why a text could not be read as a KHQR. */
export type KhqrDecodeProblem = 'format' | 'crc' | 'field';

/**
 * The text is not a KHQR: its fields do not read as tag, length, value, or it lacks a part every
 * KHQR has (`format`); its checksum is not the one its fields make (`crc`); or a field holds what it
 * may not, such as a money other than riel or dollars or a bad amount (`field`). A bank app would
 * refuse it.
 */
export class KhqrDecodeError extends RangeError {
  override readonly name = 'KhqrDecodeError';
  constructor(
    readonly problem: KhqrDecodeProblem,
    message: string,
  ) {
    super(message);
  }
}

/** A KHQR could not be drawn: nothing to draw, an option out of range, or the QR library refused the text. */
export class KhqrImageError extends Error {
  override readonly name = 'KhqrImageError';
}
