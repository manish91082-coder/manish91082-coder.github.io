export function normalizePickupPincode(value) {
  const pin = value.trim().replace(/[०-९]/g,digit => String(digit.charCodeAt(0)-0x0966));
  return /^[1-9][0-9]{5}$/.test(pin) ? pin : null;
}
