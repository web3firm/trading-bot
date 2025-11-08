import { BaseStrategy, Signal } from './BaseStrategy.js';
import { PriceOracle } from '../core/PriceOracle.js';
export declare class RSIStrategy extends BaseStrategy {
    private period;
    private oversold;
    private overbought;
    constructor(priceOracle: PriceOracle, period?: number, oversold?: number, overbought?: number);
    analyze(tokenIn: string, tokenOut: string): Promise<Signal>;
    private calculateRSI;
}
//# sourceMappingURL=RSIStrategy.d.ts.map