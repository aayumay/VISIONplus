export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function extractPhoneSearchTail(digits: string): string {
  return digits.length > 10 ? digits.slice(-10) : digits;
}
