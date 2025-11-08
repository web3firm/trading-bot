import { BaseStrategy } from './BaseStrategy.js';
import { logger } from '../utils/logger.js';
export class BollingerBandsStrategy extends BaseStrategy {
    period;
    stdDevMultiplier;
    constructor(priceOracle, period = 20, stdDevMultiplier = 2) {
        super(priceOracle, 'BollingerBands');
        this.period = period;
        this.stdDevMultiplier = stdDevMultiplier;
    }
    async analyze(tokenIn, tokenOut) {
        const history = this.priceOracle.getPriceHistory(tokenIn, tokenOut);
        const prices = history.map(h => h.price);
        if (prices.length < this.period) {
            return {
                action: 'HOLD',
                strength: 0,
                indicators: { upper: 0, middle: 0, lower: 0, current: 0 },
            };
        }
        const currentPrice = prices[prices.length - 1];
        const { upper, middle, lower } = this.calculateBollingerBands(prices);
        let action = 'HOLD';
        let strength = 0;
        // Price touches lower band - oversold - BUY
        if (currentPrice <= lower) {
            action = 'BUY';
            strength = Math.min(100, ((lower - currentPrice) / lower) * 500);
        }
        // Price touches upper band - overbought - SELL
        else if (currentPrice >= upper) {
            action = 'SELL';
            strength = Math.min(100, ((currentPrice - upper) / upper) * 500);
        }
        // Price near middle - neutral
        else {
            const distanceFromMiddle = Math.abs(currentPrice - middle) / middle;
            strength = distanceFromMiddle * 50;
        }
        logger.debug(`Bollinger Bands: Upper=${upper.toFixed(6)}, Middle=${middle.toFixed(6)}, Lower=${lower.toFixed(6)}, Current=${currentPrice.toFixed(6)}, Action=${action}`);
        return {
            action,
            strength,
            indicators: { upper, middle, lower, current: currentPrice },
        };
    }
    calculateBollingerBands(prices) {
        const middle = this.calculateSMA(prices, this.period);
        const stdDev = this.calculateStandardDeviation(prices, this.period);
        const upper = middle + (stdDev * this.stdDevMultiplier);
        const lower = middle - (stdDev * this.stdDevMultiplier);
        return { upper, middle, lower };
    }
}
//# sourceMappingURL=BollingerBandsStrategy.js.map