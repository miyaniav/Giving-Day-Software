export type SupportedCurrency = 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD' | 'JPY' | 'SGD' | 'INR';

export interface CurrencyConfig {
  code: SupportedCurrency;
  name: string;
  symbol: string;
  fxToUsd: number; // 1 unit of donorCurrency = X USD
  zeroDecimal?: boolean;
}

export const SUPPORTED_CURRENCIES: CurrencyConfig[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$', fxToUsd: 1.0 },
  { code: 'EUR', name: 'Euro', symbol: '€', fxToUsd: 1.085 },
  { code: 'GBP', name: 'British Pound', symbol: '£', fxToUsd: 1.272 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', fxToUsd: 0.728 },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', fxToUsd: 0.654 },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', fxToUsd: 0.0066, zeroDecimal: true },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', fxToUsd: 0.746 },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', fxToUsd: 0.0118 },
];

export const CURRENCY_MAP: Record<SupportedCurrency, CurrencyConfig> = SUPPORTED_CURRENCIES.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<SupportedCurrency, CurrencyConfig>
);

export function formatCurrencyAmount(amount: number, currency: SupportedCurrency = 'USD'): string {
  const cfg = CURRENCY_MAP[currency] ?? CURRENCY_MAP.USD;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: cfg.code,
    maximumFractionDigits: cfg.zeroDecimal ? 0 : 2,
    minimumFractionDigits: cfg.zeroDecimal ? 0 : amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function formatUsdCompact(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Low-fee nonprofit international processing calculation:
 * Domestic USD: 1.9% + $0.25
 * International FX: 1.9% + $0.25 + 0.4% transparent FX conversion
 */
export function calculateGiftBreakdown(params: {
  donorAmount: number;
  donorCurrency: SupportedCurrency;
  coverFee: boolean;
  feePercent?: number;
}) {
  const cfg = CURRENCY_MAP[params.donorCurrency] ?? CURRENCY_MAP.USD;
  const fxRateToUsd = cfg.fxToUsd;
  const baseUsd = Number((params.donorAmount * fxRateToUsd).toFixed(2));
  const effectivePct = (params.feePercent ?? 1.9) + (params.donorCurrency === 'USD' ? 0 : 0.4);
  const feeUsd = Number(((baseUsd * effectivePct) / 100 + 0.25).toFixed(2));
  const chargedUsd = params.coverFee ? Number((baseUsd + feeUsd).toFixed(2)) : baseUsd;
  const netUsd = params.coverFee ? baseUsd : Number(Math.max(0.01, baseUsd - feeUsd).toFixed(2));
  const chargedDonorAmount = params.coverFee
    ? Number((chargedUsd / fxRateToUsd).toFixed(cfg.zeroDecimal ? 0 : 2))
    : params.donorAmount;

  return {
    fxRateToUsd,
    baseUsd,
    feeUsd,
    chargedUsd,
    netUsd,
    chargedDonorAmount,
    effectivePct: Number(effectivePct.toFixed(2)),
  };
}
