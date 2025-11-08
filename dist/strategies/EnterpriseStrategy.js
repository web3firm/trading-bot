import { BaseStrategy } from './BaseStrategy.js';
import { logger } from '../utils/logger.js';
export class EnterpriseStrategy extends BaseStrategy {
    contractScanner;
    minSafetyScore;
    maxBuyTax;
    maxSellTax;
    constructor(priceOracle, contractScanner, minSafetyScore = 70, maxBuyTax = 8, maxSellTax = 8) {
        super(priceOracle, 'Enterprise');
        this.contractScanner = contractScanner;
        this.minSafetyScore = minSafetyScore;
        this.maxBuyTax = maxBuyTax;
        this.maxSellTax = maxSellTax;
    }
    async analyze(tokenIn, tokenOut) {
        // Perform comprehensive contract analysis
        const contractAnalysis = await this.contractScanner.analyzeContract(tokenOut);
        const signal = {
            action: 'HOLD',
            strength: 0,
            indicators: {},
            contractScore: contractAnalysis.score,
            riskLevel: this.calculateRiskLevel(contractAnalysis),
            warnings: contractAnalysis.warnings,
            shouldTrade: false,
        };
        // CRITICAL CHECKS - Immediate rejection
        if (contractAnalysis.isHoneypot) {
            signal.riskLevel = 'CRITICAL';
            signal.warnings.push('🚨 HONEYPOT DETECTED - CANNOT TRADE');
            return signal;
        }
        if (!contractAnalysis.canSell) {
            signal.riskLevel = 'CRITICAL';
            signal.warnings.push('🚨 CANNOT SELL - BLOCKED');
            return signal;
        }
        if (!contractAnalysis.hasLiquidity) {
            signal.riskLevel = 'CRITICAL';
            signal.warnings.push('🚨 NO LIQUIDITY');
            return signal;
        }
        // HIGH RISK CHECKS
        if (contractAnalysis.buyTax > this.maxBuyTax) {
            signal.riskLevel = 'HIGH';
            signal.warnings.push(`⚠️ Buy tax too high: ${contractAnalysis.buyTax}%`);
            return signal;
        }
        if (contractAnalysis.sellTax > this.maxSellTax) {
            signal.riskLevel = 'HIGH';
            signal.warnings.push(`⚠️ Sell tax too high: ${contractAnalysis.sellTax}%`);
            return signal;
        }
        if (contractAnalysis.score < this.minSafetyScore) {
            signal.riskLevel = 'HIGH';
            signal.warnings.push(`⚠️ Safety score too low: ${contractAnalysis.score}/100`);
            return signal;
        }
        // MEDIUM RISK CHECKS
        if (!contractAnalysis.ownershipRenounced) {
            signal.riskLevel = 'MEDIUM';
            signal.warnings.push('⚠️ Ownership not renounced');
        }
        if (!contractAnalysis.liquidityLocked) {
            signal.riskLevel = signal.riskLevel === 'MEDIUM' ? 'MEDIUM' : 'MEDIUM';
            signal.warnings.push('⚠️ Liquidity not locked');
        }
        if (contractAnalysis.hasMintFunction) {
            signal.warnings.push('⚠️ Has mint function');
        }
        if (contractAnalysis.topHoldersPercentage > 50) {
            signal.warnings.push('⚠️ Concentrated ownership');
        }
        // Technical analysis
        const priceHistory = this.priceOracle.getPriceHistory(tokenIn, tokenOut);
        if (priceHistory.length >= 10) {
            const prices = priceHistory.map(h => h.price);
            // Calculate momentum
            const recentAvg = this.calculateSMA(prices.slice(-5), 5);
            const olderAvg = this.calculateSMA(prices.slice(-10, -5), 5);
            const momentum = ((recentAvg - olderAvg) / olderAvg) * 100;
            // Calculate volatility
            const volatility = this.calculateStandardDeviation(prices, prices.length);
            const avgPrice = this.calculateSMA(prices, prices.length);
            const volatilityPercent = (volatility / avgPrice) * 100;
            signal.indicators = {
                contractScore: contractAnalysis.score,
                buyTax: contractAnalysis.buyTax,
                sellTax: contractAnalysis.sellTax,
                momentum,
                volatility: volatilityPercent,
                holderCount: contractAnalysis.holderCount,
            };
            // BUY SIGNAL CONDITIONS
            if (contractAnalysis.score >= this.minSafetyScore &&
                contractAnalysis.buyTax <= this.maxBuyTax &&
                contractAnalysis.sellTax <= this.maxSellTax &&
                !contractAnalysis.isHoneypot &&
                contractAnalysis.canSell &&
                contractAnalysis.hasLiquidity &&
                momentum > 5 && // Positive momentum
                volatilityPercent < 50 // Not too volatile
            ) {
                signal.action = 'BUY';
                signal.strength = Math.min(95, contractAnalysis.score + momentum);
                signal.shouldTrade = true;
                signal.riskLevel = 'LOW';
            }
            // SELL SIGNAL CONDITIONS (for existing position)
            if (momentum < -3 || // Negative momentum
                volatilityPercent > 100 // High volatility
            ) {
                signal.action = 'SELL';
                signal.strength = Math.abs(momentum) + volatilityPercent / 2;
            }
        }
        logger.info(`Enterprise Strategy: ${signal.action}, Strength: ${signal.strength.toFixed(0)}, ` +
            `Risk: ${signal.riskLevel}, Score: ${contractAnalysis.score}/100`);
        return signal;
    }
    calculateRiskLevel(analysis) {
        if (analysis.isHoneypot || !analysis.canSell || !analysis.hasLiquidity) {
            return 'CRITICAL';
        }
        if (analysis.score < 50 || analysis.buyTax > 10 || analysis.sellTax > 10) {
            return 'HIGH';
        }
        if (analysis.score < 70 || !analysis.ownershipRenounced || !analysis.liquidityLocked) {
            return 'MEDIUM';
        }
        return 'LOW';
    }
    updateSafetyParams(minScore, maxBuyTax, maxSellTax) {
        this.minSafetyScore = minScore;
        this.maxBuyTax = maxBuyTax;
        this.maxSellTax = maxSellTax;
        logger.info(`Safety params updated: Score ${minScore}, BuyTax ${maxBuyTax}%, SellTax ${maxSellTax}%`);
    }
}
//# sourceMappingURL=EnterpriseStrategy.js.map