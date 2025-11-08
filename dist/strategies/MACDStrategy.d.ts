import { BaseStrategy, Signal } from './BaseStrategy.js';
import { PriceOracle } from '../core/PriceOracle.js';
export declare class MACDStrategy extends BaseStrategy {
    private fastPeriod;
    private slowPeriod;
    private signalPeriod;
    constructor(priceOracle: PriceOracle, fastPeriod?: number, slowPeriod?: number, signalPeriod?: number);
    analyze(tokenIn: string, tokenOut: string): Promise<Signal>;
    private calculateMACD;
}
//# sourceMappingURL=MACDStrategy.d.ts.map