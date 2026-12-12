import { AUTH_PERMISSIONS, type AuthUser } from "@/features/auth/model";
import { hasPermission } from "@/features/auth/permissions";
import { getBillingGateway } from "./billing-gateway-provider";
import { discountedUnitPrice } from "./credit-rules";
import { getActiveDiscount } from "./operator-benefits.service";
import type { PayNowTerms } from "./pay-now-rules";
import { getUnitPrice, unitPriceDto } from "./unit-price.service";

/** The price shown before paying now (LFPC 7 Bis: the total, IVA included) and whether this user can pay here. */
export async function payNowTerms(user: AuthUser): Promise<PayNowTerms> {
  const [unit, discount, gateway] = await Promise.all([getUnitPrice(), getActiveDiscount(user.id, user.organizationId), getBillingGateway()]);
  const list = unit ? unitPriceDto(unit) : null;
  const price = list ? (discount ? discountedUnitPrice(list, discount.percent) : list).total : null;
  return { price, canPay: price !== null && gateway !== null && hasPermission(user, AUTH_PERMISSIONS.manageSubscription) };
}
