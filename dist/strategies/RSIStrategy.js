import { BaseStrategy } from './BaseStrategy.js';
import { logger } from '../utils/logger.js';
export class RSIStrategy extends BaseStrategy {
    period;
    oversold;
    overbought;
    constructor(priceOracle, period = 14, oversold = 30, overbought = 70) {
        super(priceOracle, 'RSI');
        this.period = period;
        this.oversold = oversold;
        this.overbought = overbought;
    }
    async analyze(tokenIn, tokenOut) {
        const history = this.priceOracle.getPriceHistory(tokenIn, tokenOut);
        const prices = history.map(h => h.price);
        if (prices.length < this.period + 1) {
            return {
                action: 'HOLD',
                strength: 0,
                indicators: { rsi: 50 },
            };
        }
        const rsi = this.calculateRSI(prices, this.period);
        let action = 'HOLD';
        let strength = 0;
        if (rsi < this.oversold) {
            action = 'BUY';
            strength = Math.min(100, (this.oversold - rsi) * 2);
        }
        else if (rsi > this.overbought) {
            action = 'SELL';
            strength = Math.min(100, (rsi - this.overbought) * 2);
        }
        else {
            strength = Math.abs(50 - rsi);
        }
        logger.debug(`RSI Strategy: RSI=${rsi.toFixed(2)}, Action=${action}, Strength=${strength.toFixed(0)}`);
        return {
            action,
            strength,
            indicators: { rsi },
        };
    }
    calculateRSI(prices, period) {
        const changes = [];
        for (let i = 1; i < prices.length; i++) {
            changes.push(prices[i] - prices[i - 1]);
        }
        const recentChanges = changes.slice(-period);
        let gains = 0;
        let losses = 0;
        for (const change of recentChanges) {
            if (change > 0) {
                gains += change;
            }
            else {
                losses += Math.abs(change);
            }
        }
        const avgGain = gains / period;
        const avgLoss = losses / period;
        if (avgLoss === 0)
            return 100;
        const rs = avgGain / avgLoss;
        const rsi = 100 - (100 / (1 + rs));
        return rsi;
    }
}
//# sourceMappingURL=RSIStrategy.js.map