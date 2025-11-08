import { BaseStrategy } from './BaseStrategy.js';
import { RSIStrategy } from './RSIStrategy.js';
import { MACDStrategy } from './MACDStrategy.js';
import { BollingerBandsStrategy } from './BollingerBandsStrategy.js';
import { logger } from '../utils/logger.js';
import axios from 'axios';
export class AIHybridStrategy extends BaseStrategy {
    rsiStrategy;
    macdStrategy;
    bbStrategy;
    aiServerUrl;
    useAI;
    constructor(priceOracle, aiServerUrl = 'http://localhost:5001') {
        super(priceOracle, 'AIHybrid');
        this.rsiStrategy = new RSIStrategy(priceOracle);
        this.macdStrategy = new MACDStrategy(priceOracle);
        this.bbStrategy = new BollingerBandsStrategy(priceOracle);
        this.aiServerUrl = aiServerUrl;
        this.useAI = true;
    }
    async analyze(tokenIn, tokenOut) {
        // Get signals from all technical indicators
        const [rsiSignal, macdSignal, bbSignal] = await Promise.all([
            this.rsiStrategy.analyze(tokenIn, tokenOut),
            this.macdStrategy.analyze(tokenIn, tokenOut),
            this.bbStrategy.analyze(tokenIn, tokenOut),
        ]);
        // Get AI prediction if available
        let aiSignal = null;
        if (this.useAI) {
            aiSignal = await this.getAIPrediction(tokenIn, tokenOut);
        }
        // Combine signals with weighted voting
        const combinedSignal = this.combineSignals([
            { signal: rsiSignal, weight: 0.25 },
            { signal: macdSignal, weight: 0.25 },
            { signal: bbSignal, weight: 0.25 },
            { signal: aiSignal, weight: 0.25 },
        ]);
        logger.info(`Hybrid Strategy: Action=${combinedSignal.action}, Strength=${combinedSignal.strength.toFixed(0)}, ` +
            `RSI=${rsiSignal.action}, MACD=${macdSignal.action}, BB=${bbSignal.action}, AI=${aiSignal?.action || 'N/A'}`);
        return combinedSignal;
    }
    async getAIPrediction(tokenIn, tokenOut) {
        try {
            const history = this.priceOracle.getPriceHistory(tokenIn, tokenOut);
            if (history.length < 10) {
                return null;
            }
            const prices = history.map(h => h.price);
            const response = await axios.post(`${this.aiServerUrl}/predict`, { prices: prices.slice(-50) }, { timeout: 5000 });
            const prediction = response.data;
            let action = 'HOLD';
            let strength = 0;
            if (prediction.direction === 'up' && prediction.confidence > 0.6) {
                action = 'BUY';
                strength = prediction.confidence * 100;
            }
            else if (prediction.direction === 'down' && prediction.confidence > 0.6) {
                action = 'SELL';
                strength = prediction.confidence * 100;
            }
            return {
                action,
                strength,
                indicators: {
                    aiConfidence: prediction.confidence,
                    aiDirection: prediction.direction,
                    predictedPrice: prediction.predicted_price,
                },
            };
        }
        catch (error) {
            logger.warn('AI prediction unavailable, using technical indicators only');
            return null;
        }
    }
    combineSignals(weightedSignals) {
        let buyScore = 0;
        let sellScore = 0;
        let totalWeight = 0;
        const combinedIndicators = {};
        for (const { signal, weight } of weightedSignals) {
            if (!signal)
                continue;
            totalWeight += weight;
            if (signal.action === 'BUY') {
                buyScore += signal.strength * weight;
            }
            else if (signal.action === 'SELL') {
                sellScore += signal.strength * weight;
            }
            // Merge indicators
            Object.assign(combinedIndicators, signal.indicators);
        }
        const normalizedBuyScore = totalWeight > 0 ? buyScore / totalWeight : 0;
        const normalizedSellScore = totalWeight > 0 ? sellScore / totalWeight : 0;
        let action = 'HOLD';
        let strength = 0;
        const threshold = 30; // Minimum strength to trigger action
        if (normalizedBuyScore > normalizedSellScore && normalizedBuyScore > threshold) {
            action = 'BUY';
            strength = normalizedBuyScore;
        }
        else if (normalizedSellScore > normalizedBuyScore && normalizedSellScore > threshold) {
            action = 'SELL';
            strength = normalizedSellScore;
        }
        else {
            strength = Math.max(normalizedBuyScore, normalizedSellScore);
        }
        return {
            action,
            strength,
            indicators: combinedIndicators,
        };
    }
    setUseAI(useAI) {
        this.useAI = useAI;
        logger.info(`AI prediction ${useAI ? 'enabled' : 'disabled'}`);
    }
}
//# sourceMappingURL=AIHybridStrategy.js.map