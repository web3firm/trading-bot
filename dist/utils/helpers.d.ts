import { TradeStats } from '../core/RiskManager.js';
export declare function calculateSharpeRatio(stats: TradeStats, riskFreeRate?: number): number;
export declare function calculateMaxDrawdown(profitHistory: number[]): number;
export declare function calculateProfitFactor(stats: TradeStats): number;
export declare function calculateExpectedValue(stats: TradeStats): number;
export declare function isVolatile(prices: number[], threshold?: number): boolean;
export declare function detectTrend(prices: number[], period?: number): 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
//# sourceMappingURL=helpers.d.ts.map