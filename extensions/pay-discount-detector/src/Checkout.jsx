import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState, useEffect, useRef } from "preact/hooks";

// ===== CONFIG =====
const DISCOUNT_PAYMENT_TYPES = ["payfast", "offsite","basic-PAYFAST(Pay via Debit/Credit/Wallet/Bank Account)","PAYFAST(Pay via Debit/Credit/Wallet/Bank Account)","basic-PAYFAST"];
const DISCOUNT_CODE = "SPECIAL10";

export default async () => {
  render(<Extension />, document.body);
};

function Extension() {
  const [debugInfo, setDebugInfo] = useState({
    decision: null,
    hasCode: false,
    paymentText: "",
  });

  const isProcessingRef = useRef(false);

  useEffect(() => {
    // Poll every second to catch manual discount entries or payment switches
    const interval = setInterval(checkAndSync, 1000);
    
    // Subscribe to state changes for faster reactivity
    const unsubscribers = [];
    const stateTargets = [
      shopify?.selectedPaymentOptions, 
      shopify?.discountCodes, 
      shopify?.cartLines
    ];

    stateTargets.forEach(target => {
      if (target?.subscribe) {
        unsubscribers.push(target.subscribe(() => {
          // Small delay allows Shopify's internal state to settle before we read it
          setTimeout(checkAndSync, 200);
        }));
      }
    });

    return () => {
      clearInterval(interval);
      unsubscribers.forEach(unsub => typeof unsub === "function" && unsub());
    };
  }, []);

  async function checkAndSync() {
    if (isProcessingRef.current) return;

    const snapshot = getSnapshot();
    
    // 1. Determine if the current payment method allows the discount
    const isDesiredMethod = DISCOUNT_PAYMENT_TYPES.some((key) =>
      snapshot.paymentText.includes(String(key).toLowerCase())
    );

    // 2. Determine if the discount code is currently on the cart (case-insensitive)
    const hasCode = snapshot.appliedCodes.some(
      (c) => c.toUpperCase() === DISCOUNT_CODE.toUpperCase()
    );

    setDebugInfo({
      decision: isDesiredMethod,
      hasCode: hasCode,
      paymentText: snapshot.paymentText,
    });

    // --- THE LOGIC GATE ---
    const needsAdd = isDesiredMethod && !hasCode;
    const needsRemove = !isDesiredMethod && hasCode;

    if (!needsAdd && !needsRemove) return;

    isProcessingRef.current = true;
    
    try {
      if (needsAdd) {
        await shopify.applyDiscountCodeChange({
          type: "addDiscountCode",
          code: DISCOUNT_CODE,
        });
      } 
      else if (needsRemove) {
        // This triggers if they switch away OR if they manually type the code on Credit Card
        await shopify.applyDiscountCodeChange({
          type: "removeDiscountCode",
          code: DISCOUNT_CODE,
        });
      }
      
      // Wait for backend calculation to finish
      await new Promise(r => setTimeout(r, 1000));
    } catch (error) {
      console.error("Discount Sync Error:", error);
    } finally {
      isProcessingRef.current = false;
    }
  }

  // --- UI RENDERING ---
  // return (
  //   <s-stack gap="base">

  //     <s-divider />
        
  //       <s-text size="small"><strong>Selected Payment Raw Data:</strong></s-text>
  //       <s-text size="small">
  //         {JSON.stringify(debugInfo.paymentRaw) || "No payment selected"}
  //       </s-text>

  //     {/* CASE 1: User tried to "cheat" or code remained after switch */}
  //     {(!debugInfo.decision && debugInfo.hasCode) && (
  //       <s-banner status="critical" heading="Payment Method Restriction">
  //         <s-text>
  //           The discount <strong>{DISCOUNT_CODE}</strong> is only available for 
  //           Cash on Delivery. It has been removed.
  //         </s-text>
  //       </s-banner>
  //     )}

  //     {/* CASE 2: Normal Info Banner */}
  //     <s-banner 
  //       status={debugInfo.decision ? "success" : "info"} 
  //       heading="Payment Discount"
  //     >
  //       <s-text>
  //         {debugInfo.decision 
  //           ? `✅ ${DISCOUNT_CODE} applied for your payment method.` 
  //           : `💡 Select Cash on Delivery to automatically get a 10% discount!`}
  //       </s-text>
  //     </s-banner>
  //   </s-stack>
  // );
}

/**
 * Robustly captures the current state of the checkout
 */
function getSnapshot() {
  // Capture payment selection
  const paymentObj = shopify?.selectedPaymentOptions?.current ?? 
                     shopify?.selectedPaymentOptions ?? 
                     "";
  const paymentText = JSON.stringify(paymentObj).toLowerCase();

  // Capture current discounts
  const rawCodes = shopify?.discountCodes?.current ?? 
                   shopify?.discountCodes ?? 
                   [];
  
  let appliedCodes = [];
  if (Array.isArray(rawCodes)) {
    appliedCodes = rawCodes.map(c => {
      if (typeof c === 'string') return c;
      return c.code || "";
    });
  }

  return { paymentText, appliedCodes };
}