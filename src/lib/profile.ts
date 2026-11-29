/** Riders can use Airbuddy once they have a photo, a name, a gender and have accepted the terms. */
export function isProfileComplete(
  profile: { full_name?: string | null; gender?: string | null; photo_url?: string | null; terms_accepted_at?: string | null } | null,
) {
  return Boolean(profile?.full_name?.trim() && profile.gender && profile.photo_url && profile.terms_accepted_at);
}

export const PROFILE_FIELDS = "full_name, gender, photo_url, terms_accepted_at";

/** "+91 98xxx xx210" from "+919876543210" or "9876543210". */
export function maskPhone(phone: string) {
  const digits = phone.replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) return phone;
  return `+91 ${digits.slice(0, 2)}xxx xx${digits.slice(7)}`;
}

/** Path inside the avatars bucket for a photo URL we uploaded, or null for other photos (like Google's). */
export function avatarPath(url: string | null, userId: string) {
  const m = url?.match(/\/storage\/v1\/object\/public\/avatars\/(.+)$/);
  return m && m[1].startsWith(`${userId}/`) ? m[1] : null;
}
