/**
 * The limits of the operator's gifts and discounts (docs/COBRO.md). Plain
 * values, without Prisma, so the operator's form checks them too.
 */

/** At most this many Avalúos Disponibles in one gift. */
export const MAX_GIFT_CREDITS = 100;

/** A discount is a whole or half percent, more than 0 and less than 100 (the CHECK of migration 072). */
export function isValidDiscountPercent(percent: number) {
  return Number.isFinite(percent) && percent > 0 && percent < 100 && Number.isInteger(percent * 2);
}
