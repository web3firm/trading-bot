import { PriceOracle } from '../core/PriceOracle.js';
export interface TimeframeData {
    prices: number[];
    timestamps: number[];
    volumes: number[];
    rsi: number;
    macd: {
        macd: number;
        signal: number;
        histogram: number;
    };
    bollinger: {
        upper: number;
        middle: number;
        lower: number;
    };
    trend: 'bullish' | 'bearish' | 'sideways';
    strength: number;
}
export interface MultiTimeframeSignal {
    action: 'BUY' | 'SELL' | 'HOLD';
    confidence: number;
    timeframeAlignment: number;
    primaryTimeframe: string;
    supportingTimeframes: string[];
    contradictingTimeframes: string[];
    entryPrice?: number;
    stopLoss?: number;
    takeProfit?: number;
}
export declare class MultiTimeframeAnalyzer {
    private priceOracle;
    private timeframes;
    private readonly TIMEFRAME_INTERVALS;
    constructor(priceOracle: PriceOracle);
    private initializeTimeframes;
    /**
     * Analyze multiple timeframes and generate a comprehensive signal
     */
    analyzeMultiTimeframe(tokenIn: string, tokenOut: string): Promise<MultiTimeframeSignal>;
    private updateTimeframeData;
    private getMaxCandles;
    private analyzeTimeframe;
    private generateCompositeSignal;
    private calculateRSI;
    private calculateMACD;
    private calculateEMA;
    private calculateBollingerBands;
    private determineTrend;
    private calculateTrendStrength;
    /**
     * Get detailed timeframe analysis for monitoring
     */
    getTimeframeAnalysis(): any;
}
//# sourceMappingURL=MultiTimeframeAnalyzer.d.ts.map