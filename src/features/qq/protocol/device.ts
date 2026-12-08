import type { AndroidDevice } from './upstream/services/auth/androidDevice';

async function deviceBytes(id: string, length: number) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(id), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new Uint8Array(),
    info: encoder.encode('qq-music-api/v1/derived-device'),
  }, key, length * 8));
}

const DERIVED_BYTES = 64;

/** Consumes the derived stream in fixed-size bites so field order alone fixes the whole device. */
const createReader = (bytes: Uint8Array) => {
  let cursor = 0;
  const take = (count: number): Uint8Array => {
    // The stream is sized for every field below with room to spare; wrapping keeps a future field
    // from silently reading zeroes if that ever stops being true.
    const slice = new Uint8Array(count);
    for (let index = 0; index < count; index += 1)
      slice[index] = bytes[(cursor + index) % bytes.length];
    cursor += count;
    return slice;
  };
  return {
    hex: (length: number): string =>
      Array.from(take(Math.ceil(length / 2)), (byte) => byte.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, length),
    digits: (length: number): string =>
      Array.from(take(length), (byte) => String(byte % 10)).join(''),
  };
};

/** Same Luhn check digit the random generator applies, so the value stays a well-formed IMEI. */
const imeiFrom = (fourteenDigits: string): string => {
  const digits = fourteenDigits.split('').map(Number);
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = digits[index];
    if (index % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  digits.push((10 - (sum % 10)) % 10);
  return digits.join('');
};

// A browser keeps the same upstream device identity across reloads.
export const deriveAndroidDevice = async (id: string): Promise<AndroidDevice> => {
  const read = createReader(await deviceBytes(id, DERIVED_BYTES));
  return {
    display: `QMAPI.${read.digits(6)}.001`,
    product: 'iarim',
    device: 'sagit',
    board: 'eomam',
    model: 'MI 6',
    fingerprint: `xiaomi/iarim/sagit:10/eomam.200122.001/${read.digits(7)}:user/release-keys`,
    procVersion: `Linux 5.4.0-54-generic-${read.hex(8)} (android-build@google.com)`,
    imei: imeiFrom(read.digits(14)),
    brand: 'Xiaomi',
    androidId: read.hex(16),
    openUdid: read.hex(32),
    osRelease: '10',
    sdk: 29,
  };
};
