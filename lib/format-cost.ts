/** A cost or estimate in dollars. One too small for four decimals is not nothing */
export const formatCost = (usd: number) => (usd > 0 && usd < 0.0001 ? '<$0.0001' : `$${usd.toFixed(4)}`)
