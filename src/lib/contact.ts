import "server-only";

/**
 * How to reach the Zetheon team, from .env. Anything left empty isn't shown.
 */
export function contactDetails() {
  const email = process.env.CONTACT_EMAIL?.trim() || null;
  const phone = process.env.CONTACT_PHONE?.trim() || null;
  const instagram = process.env.CONTACT_INSTAGRAM?.trim().replace(/^@/, "") || null;
  return {
    email,
    phone: phone && { label: phone, href: `tel:${phone.replace(/[^\d+]/g, "")}` },
    instagram: instagram && {
      label: `@${instagram}`,
      href: `https://www.instagram.com/${encodeURIComponent(instagram)}/`,
    },
  };
}
