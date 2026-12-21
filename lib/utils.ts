import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Returns YYYY-MM-DD in the user's LOCAL timezone (avoids UTC shift bugs after 21:00 BRT).
 */
export function getLocalDateIso(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses a birthDate in either DD/MM/YYYY or YYYY-MM-DD format into age in years.
 */
export function parseBirthDateToAge(birthDate?: string): number | null {
  if (!birthDate) return null;
  const trimmed = birthDate.trim();
  if (trimmed.length < 10) return null;

  let day = 0;
  let month = 0;
  let year = 0;

  if (trimmed.includes('/')) {
    const parts = trimmed.split('/');
    if (parts.length !== 3) return null;
    day = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10);
    year = parseInt(parts[2], 10);
  } else if (trimmed.includes('-')) {
    const parts = trimmed.slice(0, 10).split('-');
    if (parts.length !== 3) return null;
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10);
    day = parseInt(parts[2], 10);
  } else {
    return null;
  }

  if (
    isNaN(day) ||
    isNaN(month) ||
    isNaN(year) ||
    year < 1900 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const birth = new Date(year, month - 1, day);
  if (isNaN(birth.getTime())) return null;

  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const mDiff = today.getMonth() - birth.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age >= 0 && age <= 120 ? age : null;
}

/**
 * Normalizes a birthDate from either YYYY-MM-DD or DD/MM/YYYY to DD/MM/YYYY.
 */
export function normalizeBirthDateToBr(value?: string): string {
  if (!value) return '';
  const trimmed = value.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  return trimmed;
}

/**
 * Applies DD/MM/YYYY mask as the user types.
 */
export function formatBirthDateInputMask(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Validates that a URL uses an explicit safe http(s) protocol for anchor hrefs.
 */
export function isSafeHttpUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Validates media URLs (video/img src): allows https://, http://, and safe data:image/ or data:video/ URIs.
 */
export function isSafeMediaUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^data:(image|video)\/[a-zA-Z0-9.+-]+;base64,/i.test(trimmed)) {
    return true;
  }
  return isSafeHttpUrl(trimmed);
}
