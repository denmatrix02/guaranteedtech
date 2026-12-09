import { NextResponse } from "next/server";
import { getPublicPaystackConfig } from "@/lib/env";
import { getPaystackOperationalSettings, getDeliveryPricingRules } from "@/lib/paystack/settings";
import { koboToNaira } from "@/lib/money";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [publicCfg, ops, delivery] = await Promise.all([
      Promise.resolve(getPublicPaystackConfig()),
      getPaystackOperationalSettings(),
      getDeliveryPricingRules(),
    ]);

    return NextResponse.json({
      success: true,
      paystack: {
        mode: publicCfg.mode,
        configured: publicCfg.configured,
        publicKey: publicCfg.publicKey,
        checkoutEnabled: ops.checkoutEnabled && publicCfg.configured,
        allowedChannels: ops.allowedChannels,
        allowSavedCards: ops.allowSavedCards,
      },
      delivery: {
        deliveryFeeNaira: koboToNaira(delivery.deliveryFeeKobo),
        freeDeliveryThresholdNaira: koboToNaira(delivery.freeDeliveryThresholdKobo),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
