import { BaseStrategy, Signal } from './BaseStrategy.js';
import { PriceOracle } from '../core/PriceOracle.js';
export declare class AIHybridStrategy extends BaseStrategy {
    private rsiStrategy;
    private macdStrategy;
    private bbStrategy;
    private aiServerUrl;
    private useAI;
    constructor(priceOracle: PriceOracle, aiServerUrl?: string);
    analyze(tokenIn: string, tokenOut: string): Promise<Signal>;
    private getAIPrediction;
    private combineSignals;
    setUseAI(useAI: boolean): void;
}
//# sourceMappingURL=AIHybridStrategy.d.ts.map