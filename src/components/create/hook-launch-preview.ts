import { bn, BigNumber } from "../../lib/number";

export const HOOK_TARGET_FDV = 60;
export const HOOK_TICK_SPACING = 60;
export const HOOK_PREVIEW_SLIPPAGE = 1;

const POSITION_TICK_WIDTH = 103080;
const LOG_TICK_BASE = Math.log1p(0.0001);
const RANGE_RATIO = Math.exp(-POSITION_TICK_WIDTH * LOG_TICK_BASE / 2);
const MAX_SUPPLY = ((1n << 127n) - 1n) / 10n ** 18n;

export function hookFeeSplit(input: string) {
  const share = Number(input);
  if (!input.trim() || !Number.isInteger(share) || share < 0 || share > 100) return undefined;
  return { project: share, buyback: 100 - share };
}

export function isHookInitialBuy(input: string) {
  return /^(?:\d+(?:\.\d{0,18})?|\.\d{1,18})$/.test(input);
}

export function previewHookOpening(supplyText: string) {
  if (!/^\d{1,21}$/.test(supplyText)) return undefined;
  const wholeTokens = BigInt(supplyText);
  if (wholeTokens === 0n || wholeTokens > MAX_SUPPLY) return undefined;

  const supply = bn(wholeTokens);
  // PoolManager quotes currency1 per currency0. With native HYPE as currency0,
  // the displayed HYPE-per-token price is the reciprocal of the tick price.
  const targetPrice = bn(HOOK_TARGET_FDV).div(supply);
  const targetTick = Math.log(supply.toNumber() / HOOK_TARGET_FDV) / LOG_TICK_BASE;
  const upperTick = Math.round(targetTick / HOOK_TICK_SPACING) * HOOK_TICK_SPACING;
  const openingPrice = bn(Math.exp(-upperTick * LOG_TICK_BASE));
  const openingFdv = openingPrice.times(supply);
  return { supply, targetPrice, openingPrice, openingFdv };
}

export function previewHookFirstBuy(opening: NonNullable<ReturnType<typeof previewHookOpening>>, input: string, buyFee: number) {
  if (!isHookInitialBuy(input)) return undefined;
  const gross = bn(input);
  const fee = gross.times(buyFee).div(100).decimalPlaces(18, BigNumber.ROUND_DOWN);
  const net = gross.minus(fee);
  // The pool starts at the upper edge of a position funded only with tokens.
  // Use virtual reserves for a continuous estimate before on-chain rounding.
  const rangeFactor = bn(1).minus(RANGE_RATIO);
  const virtualHype = opening.openingFdv.div(rangeFactor);
  if (!net.isFinite() || net.lte(0) || net.gt(opening.openingFdv.div(RANGE_RATIO))) return undefined;

  const output = opening.supply.div(rangeFactor).times(net.div(virtualHype.plus(net))).decimalPlaces(18, BigNumber.ROUND_DOWN);
  const minimum = output.times(100 - HOOK_PREVIEW_SLIPPAGE).div(100).decimalPlaces(18, BigNumber.ROUND_DOWN);
  if (minimum.isZero()) return undefined;
  return { output, minimum };
}
