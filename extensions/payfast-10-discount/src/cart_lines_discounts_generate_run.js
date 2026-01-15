import {
  DiscountClass,
  OrderDiscountSelectionStrategy,
} from "../generated/api";

/**
 * @param {import("../generated/api").CartInput} input
 * @returns {import("../generated/api").CartLinesDiscountsGenerateRunResult}
 */
export function cartLinesDiscountsGenerateRun(input) {
  const flag = input?.cart?.attribute?.value ?? "";

  const hasOrderDiscountClass = input.discount.discountClasses.includes(
    DiscountClass.Order
  );

  // Only apply on PayFast selection
  // if (!hasOrderDiscountClass || flag !== "payfast") {
  //   return { operations: [] };
  // }

  return {
    operations: [
      {
        orderDiscountsAdd: {
          candidates: [
            {
              message: "🎉 10% Card Payment Discount",
              targets: [{ orderSubtotal: { excludedCartLineIds: [] } }],
              value: { percentage: { value: 10 } },
            },
          ],
          selectionStrategy: OrderDiscountSelectionStrategy.First,
        },
      },
    ],
  };
}
