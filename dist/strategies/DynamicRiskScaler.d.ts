import { PriceOracle } from '../core/PriceOracle.js';
export interface VolatilityMetrics {
    atr: number;
    volatility: number;
    momentum: number;
    volume: number;
}
export interface PositionSizeConfig {
    baseSize: number;
    maxMultiplier: number;
    minMultiplier: number;
    volatilityWeight: number;
    confidenceWeight: number;
    momentumWeight: number;
}
export declare class DynamicRiskScaler {
    private priceOracle;
    private config;
    private priceHistory;
    private volumeHistory;
    constructor(priceOracle: PriceOracle, config?: Partial<PositionSizeConfig>);
    /**
     * Calculate optimal position size based on market conditions and signal confidence
     */
    calculatePositionSize(tokenIn: string, tokenOut: string, signalConfidence: number, maxRiskAmount: number): Promise<number>;
    private calculateVolatilityMetrics;
    private calculateATR;
    private calculateConfidenceMultiplier;
    private calculateVolatilityMultiplier;
    private calculateMomentumMultiplier;
    private assessMarketCondition;
    private calculateMarketMultiplier;
    /**
     * Update risk parameters based on recent performance
     */
    updateRiskParameters(winRate: number, recentPnL: number): void;
    /**
     * Get current risk metrics for monitoring
     */
    getRiskMetrics(): any;
}
//# sourceMappingURL=DynamicRiskScaler.d.ts.map