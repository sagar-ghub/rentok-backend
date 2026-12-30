/**
 * Normalize phone numbers to E.164 (+91XXXXXXXXXX for Indian numbers) so a
 * caretaker created as "9876543210" can log in from an app that sends
 * "+91 98765 43210". Applied everywhere a phone is stored or matched.
 */
export const normalizePhone = (raw: string): string => {
  const cleaned = raw.replace(/[\s\-().]/g, "").trim();
  if (/^\+\d{8,15}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^91\d{10}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^0\d{10}$/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }
  if (/^\d{10}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  return cleaned;
};
