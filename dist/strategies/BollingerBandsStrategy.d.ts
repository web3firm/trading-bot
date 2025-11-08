import { BaseStrategy, Signal } from './BaseStrategy.js';
import { PriceOracle } from '../core/PriceOracle.js';
export declare class BollingerBandsStrategy extends BaseStrategy {
    private period;
    private stdDevMultiplier;
    constructor(priceOracle: PriceOracle, period?: number, stdDevMultiplier?: number);
    analyze(tokenIn: string, tokenOut: string): Promise<Signal>;
    private calculateBollingerBands;
}
//# sourceMappingURL=BollingerBandsStrategy.d.ts.map