export class BaseStrategy {
    priceOracle;
    name;
    constructor(priceOracle, name) {
        this.priceOracle = priceOracle;
        this.name = name;
    }
    calculateSMA(prices, period) {
        if (prices.length < period)
            return 0;
        const relevantPrices = prices.slice(-period);
        const sum = relevantPrices.reduce((a, b) => a + b, 0);
        return sum / period;
    }
    calculateEMA(prices, period) {
        if (prices.length < period)
            return 0;
        const multiplier = 2 / (period + 1);
        let ema = this.calculateSMA(prices.slice(0, period), period);
        for (let i = period; i < prices.length; i++) {
            ema = (prices[i] - ema) * multiplier + ema;
        }
        return ema;
    }
    calculateStandardDeviation(prices, period) {
        if (prices.length < period)
            return 0;
        const relevantPrices = prices.slice(-period);
        const mean = this.calculateSMA(relevantPrices, period);
        const squaredDiffs = relevantPrices.map(price => Math.pow(price - mean, 2));
        const avgSquaredDiff = squaredDiffs.reduce((a, b) => a + b, 0) / period;
        return Math.sqrt(avgSquaredDiff);
    }
}
//# sourceMappingURL=BaseStrategy.js.map