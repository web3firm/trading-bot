import { logger } from '../utils/logger.js';
export class RiskManager {
    wallet;
    priceOracle;
    limits;
    stats;
    entryPrices = new Map();
    highestPrice = new Map();
    constructor(wallet, priceOracle, limits) {
        this.wallet = wallet;
        this.priceOracle = priceOracle;
        this.limits = limits;
        this.stats = {
            totalTrades: 0,
            winningTrades: 0,
            losingTrades: 0,
            totalProfit: 0,
            totalLoss: 0,
            dailyPnL: 0,
            lastResetTime: Date.now(),
        };
    }
    async canExecuteTrade(tradeSize) {
        // Check trade size limit
        if (tradeSize > this.limits.maxTradeSize) {
            return {
                allowed: false,
                reason: `Trade size ${tradeSize} exceeds maximum ${this.limits.maxTradeSize}`,
            };
        }
        // Check wallet balance
        const balance = parseFloat(await this.wallet.getBalance());
        if (balance - tradeSize < this.limits.minBalanceReserve) {
            return {
                allowed: false,
                reason: `Insufficient balance. Would leave less than ${this.limits.minBalanceReserve} ETH reserve`,
            };
        }
        // Check daily loss limit
        this.resetDailyStatsIfNeeded();
        if (this.stats.dailyPnL <= -this.limits.maxDailyLoss) {
            return {
                allowed: false,
                reason: `Daily loss limit reached: ${this.stats.dailyPnL.toFixed(4)} ETH`,
            };
        }
        // Check drawdown
        const drawdown = this.calculateDrawdown();
        if (drawdown >= this.limits.maxDrawdown) {
            return {
                allowed: false,
                reason: `Maximum drawdown reached: ${drawdown.toFixed(2)}%`,
            };
        }
        return { allowed: true };
    }
    shouldStopLoss(tokenIn, tokenOut, entryPrice) {
        const currentPrice = this.priceOracle.getLatestPrice(tokenIn, tokenOut);
        if (!currentPrice)
            return false;
        const priceChange = ((currentPrice - entryPrice) / entryPrice) * 100;
        if (priceChange <= -this.limits.stopLossPercentage) {
            logger.warn(`Stop loss triggered: ${priceChange.toFixed(2)}% loss`);
            return true;
        }
        return false;
    }
    shouldTakeProfit(tokenIn, tokenOut, entryPrice) {
        const currentPrice = this.priceOracle.getLatestPrice(tokenIn, tokenOut);
        if (!currentPrice)
            return false;
        const priceChange = ((currentPrice - entryPrice) / entryPrice) * 100;
        if (priceChange >= this.limits.takeProfitPercentage) {
            logger.info(`Take profit triggered: ${priceChange.toFixed(2)}% gain`);
            return true;
        }
        return false;
    }
    shouldTrailingStopLoss(tokenIn, tokenOut, entryPrice) {
        const currentPrice = this.priceOracle.getLatestPrice(tokenIn, tokenOut);
        if (!currentPrice)
            return false;
        const pair = `${tokenIn}-${tokenOut}`;
        // Track highest price
        const highest = this.highestPrice.get(pair) || entryPrice;
        if (currentPrice > highest) {
            this.highestPrice.set(pair, currentPrice);
        }
        // Check if price dropped from highest by trailing stop percentage
        const dropFromHighest = ((highest - currentPrice) / highest) * 100;
        if (dropFromHighest >= this.limits.trailingStopLoss) {
            logger.warn(`Trailing stop loss triggered: ${dropFromHighest.toFixed(2)}% drop from peak`);
            this.highestPrice.delete(pair);
            return true;
        }
        return false;
    }
    resetHighestPrice(pair) {
        this.highestPrice.delete(pair);
    }
    recordTrade(profit) {
        this.stats.totalTrades++;
        if (profit > 0) {
            this.stats.winningTrades++;
            this.stats.totalProfit += profit;
            this.stats.dailyPnL += profit;
        }
        else {
            this.stats.losingTrades++;
            this.stats.totalLoss += Math.abs(profit);
            this.stats.dailyPnL += profit;
        }
        logger.info(`Trade recorded: ${profit > 0 ? 'WIN' : 'LOSS'} ${profit.toFixed(6)} ETH`);
    }
    setEntryPrice(pair, price) {
        this.entryPrices.set(pair, price);
    }
    getEntryPrice(pair) {
        return this.entryPrices.get(pair);
    }
    calculateDrawdown() {
        if (this.stats.totalProfit === 0)
            return 0;
        const peak = this.stats.totalProfit;
        const current = this.stats.totalProfit - this.stats.totalLoss;
        return ((peak - current) / peak) * 100;
    }
    resetDailyStatsIfNeeded() {
        const now = Date.now();
        const timeSinceReset = now - this.stats.lastResetTime;
        const oneDayMs = 24 * 60 * 60 * 1000;
        if (timeSinceReset >= oneDayMs) {
            logger.info('Resetting daily statistics');
            this.stats.dailyPnL = 0;
            this.stats.lastResetTime = now;
        }
    }
    getStats() {
        return { ...this.stats };
    }
    getWinRate() {
        if (this.stats.totalTrades === 0)
            return 0;
        return (this.stats.winningTrades / this.stats.totalTrades) * 100;
    }
    getRiskLimits() {
        return { ...this.limits };
    }
    updateRiskLimits(newLimits) {
        this.limits = { ...this.limits, ...newLimits };
        logger.info('Risk limits updated');
    }
}
//# sourceMappingURL=RiskManager.js.map