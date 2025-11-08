import { logger } from '../utils/logger.js';
export class MultiTimeframeAnalyzer {
    priceOracle;
    timeframes = new Map();
    TIMEFRAME_INTERVALS = {
        '1m': 60000, // 1 minute
        '5m': 300000, // 5 minutes
        '15m': 900000, // 15 minutes
        '1h': 3600000, // 1 hour
        '4h': 14400000, // 4 hours
    };
    constructor(priceOracle) {
        this.priceOracle = priceOracle;
        this.initializeTimeframes();
    }
    initializeTimeframes() {
        Object.keys(this.TIMEFRAME_INTERVALS).forEach(tf => {
            this.timeframes.set(tf, {
                prices: [],
                timestamps: [],
                volumes: [],
                rsi: 50,
                macd: { macd: 0, signal: 0, histogram: 0 },
                bollinger: { upper: 0, middle: 0, lower: 0 },
                trend: 'sideways',
                strength: 0
            });
        });
    }
    /**
     * Analyze multiple timeframes and generate a comprehensive signal
     */
    async analyzeMultiTimeframe(tokenIn, tokenOut) {
        try {
            // Update all timeframe data
            await this.updateTimeframeData(tokenIn, tokenOut);
            // Analyze each timeframe
            const timeframeSignals = new Map();
            for (const [tf, data] of this.timeframes) {
                const signal = this.analyzeTimeframe(tf, data);
                timeframeSignals.set(tf, signal);
            }
            // Generate composite signal
            const compositeSignal = this.generateCompositeSignal(timeframeSignals);
            logger.info(`Multi-timeframe analysis for ${tokenIn}/${tokenOut}:`, {
                action: compositeSignal.action,
                confidence: compositeSignal.confidence.toFixed(1),
                alignment: compositeSignal.timeframeAlignment.toFixed(1),
                primary: compositeSignal.primaryTimeframe
            });
            return compositeSignal;
        }
        catch (error) {
            logger.error(`Multi-timeframe analysis error: ${error}`);
            return {
                action: 'HOLD',
                confidence: 0,
                timeframeAlignment: 0,
                primaryTimeframe: '15m',
                supportingTimeframes: [],
                contradictingTimeframes: []
            };
        }
    }
    async updateTimeframeData(tokenIn, tokenOut) {
        const currentPrice = await this.priceOracle.getPrice(tokenIn, tokenOut, '1');
        const currentTime = Date.now();
        for (const [tf, interval] of Object.entries(this.TIMEFRAME_INTERVALS)) {
            const data = this.timeframes.get(tf);
            // Check if we need to add a new candle
            const shouldUpdate = data.timestamps.length === 0 ||
                (currentTime - data.timestamps[data.timestamps.length - 1]) >= interval;
            if (shouldUpdate) {
                data.prices.push(currentPrice);
                data.timestamps.push(currentTime);
                data.volumes.push(Math.random() * 1000000); // Simplified volume
                // Keep only relevant history
                const maxCandles = this.getMaxCandles(tf);
                if (data.prices.length > maxCandles) {
                    data.prices.shift();
                    data.timestamps.shift();
                    data.volumes.shift();
                }
                // Calculate indicators
                if (data.prices.length >= 14) {
                    data.rsi = this.calculateRSI(data.prices);
                    data.macd = this.calculateMACD(data.prices);
                    data.bollinger = this.calculateBollingerBands(data.prices);
                    data.trend = this.determineTrend(data.prices);
                    data.strength = this.calculateTrendStrength(data.prices);
                }
            }
        }
    }
    getMaxCandles(timeframe) {
        const maxCandles = {
            '1m': 200,
            '5m': 288, // 24 hours
            '15m': 96, // 24 hours
            '1h': 168, // 7 days
            '4h': 180 // 30 days
        };
        return maxCandles[timeframe] || 100;
    }
    analyzeTimeframe(timeframe, data) {
        if (data.prices.length < 14) {
            return { action: 'HOLD', strength: 0, signals: [] };
        }
        const signals = [];
        let buyScore = 0;
        let sellScore = 0;
        // RSI Analysis
        if (data.rsi < 30) {
            buyScore += 2;
            signals.push('RSI Oversold');
        }
        else if (data.rsi > 70) {
            sellScore += 2;
            signals.push('RSI Overbought');
        }
        // MACD Analysis
        if (data.macd.histogram > 0 && data.macd.macd > data.macd.signal) {
            buyScore += 2;
            signals.push('MACD Bullish');
        }
        else if (data.macd.histogram < 0 && data.macd.macd < data.macd.signal) {
            sellScore += 2;
            signals.push('MACD Bearish');
        }
        // Bollinger Bands Analysis
        const currentPrice = data.prices[data.prices.length - 1];
        if (currentPrice < data.bollinger.lower) {
            buyScore += 1;
            signals.push('Below BB Lower');
        }
        else if (currentPrice > data.bollinger.upper) {
            sellScore += 1;
            signals.push('Above BB Upper');
        }
        // Trend Analysis
        if (data.trend === 'bullish' && data.strength > 0.6) {
            buyScore += 3;
            signals.push('Strong Uptrend');
        }
        else if (data.trend === 'bearish' && data.strength > 0.6) {
            sellScore += 3;
            signals.push('Strong Downtrend');
        }
        // Determine action
        let action = 'HOLD';
        let strength = 0;
        if (buyScore > sellScore && buyScore >= 3) {
            action = 'BUY';
            strength = Math.min(100, (buyScore / 8) * 100);
        }
        else if (sellScore > buyScore && sellScore >= 3) {
            action = 'SELL';
            strength = Math.min(100, (sellScore / 8) * 100);
        }
        return {
            action,
            strength,
            signals,
            buyScore,
            sellScore,
            timeframe
        };
    }
    generateCompositeSignal(timeframeSignals) {
        const weights = {
            '1m': 0.1, // Short-term noise
            '5m': 0.2, // Entry timing
            '15m': 0.3, // Primary signal
            '1h': 0.3, // Trend confirmation
            '4h': 0.1 // Long-term context
        };
        let totalBuyScore = 0;
        let totalSellScore = 0;
        let totalWeight = 0;
        const supportingTimeframes = [];
        const contradictingTimeframes = [];
        // Calculate weighted scores
        for (const [tf, signal] of timeframeSignals) {
            const weight = weights[tf] || 0.1;
            totalWeight += weight;
            if (signal.action === 'BUY') {
                totalBuyScore += signal.strength * weight;
                supportingTimeframes.push(tf);
            }
            else if (signal.action === 'SELL') {
                totalSellScore += signal.strength * weight;
                supportingTimeframes.push(tf);
            }
        }
        // Determine primary action
        let action = 'HOLD';
        let confidence = 0;
        if (totalBuyScore > totalSellScore && totalBuyScore > 30) {
            action = 'BUY';
            confidence = Math.min(100, totalBuyScore);
        }
        else if (totalSellScore > totalBuyScore && totalSellScore > 30) {
            action = 'SELL';
            confidence = Math.min(100, totalSellScore);
        }
        // Calculate timeframe alignment
        const alignedTimeframes = Array.from(timeframeSignals.values())
            .filter(signal => signal.action === action).length;
        const timeframeAlignment = (alignedTimeframes / timeframeSignals.size) * 100;
        // Find contradicting timeframes
        for (const [tf, signal] of timeframeSignals) {
            if (action === 'BUY' && signal.action === 'SELL') {
                contradictingTimeframes.push(tf);
            }
            else if (action === 'SELL' && signal.action === 'BUY') {
                contradictingTimeframes.push(tf);
            }
        }
        // Set primary timeframe (highest confidence)
        let primaryTimeframe = '15m';
        let maxConfidence = 0;
        for (const [tf, signal] of timeframeSignals) {
            if (signal.strength > maxConfidence) {
                maxConfidence = signal.strength;
                primaryTimeframe = tf;
            }
        }
        return {
            action,
            confidence,
            timeframeAlignment,
            primaryTimeframe,
            supportingTimeframes: supportingTimeframes.filter(tf => tf !== primaryTimeframe),
            contradictingTimeframes
        };
    }
    // Technical Indicator Calculations
    calculateRSI(prices, period = 14) {
        if (prices.length < period + 1)
            return 50;
        let gains = 0;
        let losses = 0;
        for (let i = prices.length - period; i < prices.length; i++) {
            const change = prices[i] - prices[i - 1];
            if (change > 0)
                gains += change;
            else
                losses -= change;
        }
        const avgGain = gains / period;
        const avgLoss = losses / period;
        if (avgLoss === 0)
            return 100;
        const rs = avgGain / avgLoss;
        return 100 - (100 / (1 + rs));
    }
    calculateMACD(prices) {
        if (prices.length < 26)
            return { macd: 0, signal: 0, histogram: 0 };
        const ema12 = this.calculateEMA(prices, 12);
        const ema26 = this.calculateEMA(prices, 26);
        const macd = ema12 - ema26;
        // Calculate signal line (9-period EMA of MACD)
        const macdHistory = [macd]; // Simplified for this example
        const signal = macd * 0.2; // Simplified signal calculation
        return {
            macd,
            signal,
            histogram: macd - signal
        };
    }
    calculateEMA(prices, period) {
        if (prices.length === 0)
            return 0;
        const multiplier = 2 / (period + 1);
        let ema = prices[0];
        for (let i = 1; i < prices.length; i++) {
            ema = (prices[i] * multiplier) + (ema * (1 - multiplier));
        }
        return ema;
    }
    calculateBollingerBands(prices, period = 20, stdDev = 2) {
        if (prices.length < period) {
            const currentPrice = prices[prices.length - 1] || 0;
            return { upper: currentPrice * 1.02, middle: currentPrice, lower: currentPrice * 0.98 };
        }
        const recentPrices = prices.slice(-period);
        const middle = recentPrices.reduce((sum, price) => sum + price, 0) / period;
        const variance = recentPrices.reduce((sum, price) => sum + Math.pow(price - middle, 2), 0) / period;
        const standardDeviation = Math.sqrt(variance);
        return {
            upper: middle + (standardDeviation * stdDev),
            middle,
            lower: middle - (standardDeviation * stdDev)
        };
    }
    determineTrend(prices) {
        if (prices.length < 10)
            return 'sideways';
        const recent = prices.slice(-10);
        const first = recent[0];
        const last = recent[recent.length - 1];
        const change = (last - first) / first;
        if (change > 0.02)
            return 'bullish';
        if (change < -0.02)
            return 'bearish';
        return 'sideways';
    }
    calculateTrendStrength(prices) {
        if (prices.length < 20)
            return 0;
        const recent = prices.slice(-20);
        let upMoves = 0;
        let downMoves = 0;
        for (let i = 1; i < recent.length; i++) {
            if (recent[i] > recent[i - 1])
                upMoves++;
            else if (recent[i] < recent[i - 1])
                downMoves++;
        }
        return Math.abs(upMoves - downMoves) / (recent.length - 1);
    }
    /**
     * Get detailed timeframe analysis for monitoring
     */
    getTimeframeAnalysis() {
        const analysis = {};
        for (const [tf, data] of this.timeframes) {
            analysis[tf] = {
                candles: data.prices.length,
                rsi: data.rsi.toFixed(1),
                trend: data.trend,
                strength: data.strength.toFixed(2),
                currentPrice: data.prices[data.prices.length - 1]?.toFixed(6) || 'N/A'
            };
        }
        return analysis;
    }
}
//# sourceMappingURL=MultiTimeframeAnalyzer.js.map