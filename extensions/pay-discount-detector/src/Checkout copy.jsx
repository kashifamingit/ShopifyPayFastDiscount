import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState, useEffect, useRef } from "preact/hooks";

// ===== CONFIG =====
const DISCOUNT_PAYMENT_TYPES = ["paymentondelivery", "cod", "cash on delivery"];
const DISCOUNT_CODE = "SPECIAL10";

export default async () => {
  render(<Extension />, document.body);
};

function Extension() {
  const [debugInfo, setDebugInfo] = useState({
    decision: null,
    hasCode: false,
    lastAction: "—",
    lastResult: "—",
    paymentText: "",
  });

  const isProcessingRef = useRef(false);

  useEffect(() => {
    // Standard polling + interval to ensure we catch Shopify's slow state updates
    const interval = setInterval(checkAndSync, 1000);
    
    // Subscribe to multiple possible state changes
    const unsubscribers = [];
    [shopify?.selectedPaymentOptions, shopify?.discountCodes, shopify?.cartLines].forEach(target => {
      if (target?.subscribe) {
        unsubscribers.push(target.subscribe(() => setTimeout(checkAndSync, 250)));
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
    
    // 1. Should it be applied based on the current payment method?
    const shouldApply = DISCOUNT_PAYMENT_TYPES.some((key) =>
      snapshot.paymentText.includes(String(key).toLowerCase())
    );

    // 2. Does Shopify currently have it? 
    // We check against the raw text AND the parsed list for maximum reliability
    const hasCode = snapshot.appliedCodes.some(c => c.toUpperCase() === DISCOUNT_CODE.toUpperCase()) || 
                    snapshot.appliedCodesRawText.toUpperCase().includes(DISCOUNT_CODE.toUpperCase());

    setDebugInfo(prev => ({
      ...prev,
      decision: shouldApply,
      hasCode,
      paymentText: snapshot.paymentText,
    }));

    // Logic Gate
    const needsAdd = shouldApply && !hasCode;
    const needsRemove = !shouldApply && hasCode;

    if (!needsAdd && !needsRemove) return;

    isProcessingRef.current = true;
    
    try {
      if (needsAdd) {
        setDebugInfo(p => ({ ...p, lastAction: `ADD ${DISCOUNT_CODE}`, lastResult: "..." }));
        const res = await shopify.applyDiscountCodeChange({
          type: "addDiscountCode",
          code: DISCOUNT_CODE,
        });
        setDebugInfo(p => ({ ...p, lastResult: res.type }));
      } 
      else if (needsRemove) {
        setDebugInfo(p => ({ ...p, lastAction: `REMOVE ${DISCOUNT_CODE}`, lastResult: "..." }));
        const res = await shopify.applyDiscountCodeChange({
          type: "removeDiscountCode",
          code: DISCOUNT_CODE,
        });
        setDebugInfo(p => ({ ...p, lastResult: res.type }));
      }
      
      // Crucial: Wait for Shopify to finish the backend calculation before allowing next sync
      await new Promise(r => setTimeout(r, 1000));
    } catch (error) {
      setDebugInfo(p => ({ ...p, lastResult: "Error" }));
    } finally {
      isProcessingRef.current = false;
    }
  }

  // return (
  //   <s-banner heading="Discount Sync Debug">
  //     <s-stack gap="base">
  //       <s-text>Status: {debugInfo.decision ? "✅ POD Detected" : "❌ Other Payment"}</s-text>
  //       <s-text size="small">Cart Has Code: {debugInfo.hasCode ? "YES" : "NO"}</s-text>
  //       <s-divider />
  //       <s-text size="small">Last Action: {debugInfo.lastAction}</s-text>
  //       <s-text size="small">Result: {debugInfo.lastResult}</s-text>
  //     </s-stack>
  //   </s-banner>
  // );
}

function getSnapshot() {
  // Try to find selected payment in various Shopify API locations
  const paymentObj = shopify?.selectedPaymentOptions?.current ?? 
                     shopify?.selectedPaymentOptions ?? 
                     "";
  
  const paymentText = JSON.stringify(paymentObj).toLowerCase();

  // Robustly extract discount codes
  const rawCodes = shopify?.discountCodes?.current ?? shopify?.discountCodes ?? [];
  
  let appliedCodes = [];
  if (Array.isArray(rawCodes)) {
    appliedCodes = rawCodes.map(c => (typeof c === 'string' ? c : (c.code || "")));
  }

  return { 
    paymentText, 
    appliedCodes, 
    appliedCodesRawText: JSON.stringify(rawCodes) 
  };
}