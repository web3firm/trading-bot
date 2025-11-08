import { PriceOracle } from '../core/PriceOracle.js';
export interface Signal {
    action: 'BUY' | 'SELL' | 'HOLD';
    strength: number;
    indicators: Record<string, number>;
}
export declare abstract class BaseStrategy {
    protected priceOracle: PriceOracle;
    protected name: string;
    constructor(priceOracle: PriceOracle, name: string);
    abstract analyze(tokenIn: string, tokenOut: string): Promise<Signal>;
    protected calculateSMA(prices: number[], period: number): number;
    protected calculateEMA(prices: number[], period: number): number;
    protected calculateStandardDeviation(prices: number[], period: number): number;
}
//# sourceMappingURL=BaseStrategy.d.ts.map