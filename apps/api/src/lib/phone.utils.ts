/**
 * Normalize and validate Kenyan phone numbers.
 * Supports formats: 07XXXXXXXX, 7XXXXXXXX, +2547XXXXXXXX, 01XXXXXXXX, 1XXXXXXXX, +2541XXXXXXXX.
 * Returns the normalized 12-digit string: 2547XXXXXXXX or 2541XXXXXXXX.
 * Throws an Error if the format is invalid.
 */
export function normalizeKenyanPhoneNumber(phone: string): string {
  // Remove all spaces, dashes, and leading plus signs
  let cleaned = phone.replace(/[\s\-+]/g, '');

  // Convert 07... or 01... prefix to 254
  if (/^0[17]\d{8}$/.test(cleaned)) {
    cleaned = '254' + cleaned.substring(1);
  }
  // Convert 7... or 1... (missing leading zero) prefix to 254
  else if (/^[17]\d{8}$/.test(cleaned)) {
    cleaned = '254' + cleaned;
  }

  // Strict validation for 2547XXXXXXXX or 2541XXXXXXXX format
  if (!/^254[17]\d{8}$/.test(cleaned)) {
    throw new Error('Invalid Kenyan phone number format');
  }
  return cleaned;
}
