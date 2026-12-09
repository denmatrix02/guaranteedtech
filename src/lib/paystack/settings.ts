import prisma from "@/lib/prisma";
import { nairaToKobo } from "@/lib/money";

export interface PaystackOperationsConfig {
  checkoutEnabled: boolean;
  allowedChannels: string[];
  allowSavedCards: boolean;
  transfersEnabled: boolean;
  singleTransferLimitKobo: number;
  dualApprovalThresholdKobo: number;
  refundsEnabled: boolean;
  notifyCustomerEmails: boolean;
  notifyAdminEmails: boolean;
}

export const DEFAULT_PAYSTACK_OPERATIONS: PaystackOperationsConfig = {
  checkoutEnabled: true,
  allowedChannels: ["card", "bank_transfer", "ussd"],
  allowSavedCards: false,
  transfersEnabled: false, // Explicitly disabled until verified on Paystack Dashboard
  singleTransferLimitKobo: 50_000_000, // ₦500,000
  dualApprovalThresholdKobo: 10_000_000, // ₦100,000
  refundsEnabled: true,
  notifyCustomerEmails: true,
  notifyAdminEmails: true,
};

export async function getPaystackOperationalSettings(): Promise<PaystackOperationsConfig> {
  try {
    const row = await prisma.businessSetting.findUnique({
      where: { key: "paystack_operations" },
    });
    if (!row?.valueJson) return { ...DEFAULT_PAYSTACK_OPERATIONS };
    const parsed = JSON.parse(row.valueJson);
    return {
      ...DEFAULT_PAYSTACK_OPERATIONS,
      ...parsed,
      allowedChannels: Array.isArray(parsed.allowedChannels) && parsed.allowedChannels.length > 0
        ? parsed.allowedChannels
        : DEFAULT_PAYSTACK_OPERATIONS.allowedChannels,
    };
  } catch {
    return { ...DEFAULT_PAYSTACK_OPERATIONS };
  }
}

export async function getDeliveryPricingRules(): Promise<{
  deliveryFeeKobo: bigint;
  freeDeliveryThresholdKobo: bigint;
}> {
  try {
    const row = await prisma.businessSetting.findUnique({ where: { key: "general" } });
    if (row?.valueJson) {
      const gen = JSON.parse(row.valueJson);
      const feeNaira = Number(gen.defaultDeliveryFee);
      const thresholdNaira = Number(gen.freeDeliveryThreshold);
      return {
        deliveryFeeKobo: nairaToKobo(Number.isFinite(feeNaira) && feeNaira >= 0 ? feeNaira : 5000),
        freeDeliveryThresholdKobo: nairaToKobo(
          Number.isFinite(thresholdNaira) && thresholdNaira > 0 ? thresholdNaira : 1000000
        ),
      };
    }
  } catch {
    // Fallback below
  }
  return {
    deliveryFeeKobo: nairaToKobo(5000),
    freeDeliveryThresholdKobo: nairaToKobo(1000000),
  };
}
