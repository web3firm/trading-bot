import { WalletManager } from './WalletManager.js';
import { PriceOracle } from './PriceOracle.js';
export interface RiskLimits {
    maxTradeSize: number;
    maxDailyLoss: number;
    maxDrawdown: number;
    minBalanceReserve: number;
    stopLossPercentage: number;
    takeProfitPercentage: number;
    trailingStopLoss: number;
    maxSlippage: number;
    minLiquidityBNB: number;
}
export interface TradeStats {
    totalTrades: number;
    winningTrades: number;
    losingTrades: number;
    totalProfit: number;
    totalLoss: number;
    dailyPnL: number;
    lastResetTime: number;
}
export declare class RiskManager {
    private wallet;
    private priceOracle;
    private limits;
    private stats;
    private entryPrices;
    private highestPrice;
    constructor(wallet: WalletManager, priceOracle: PriceOracle, limits: RiskLimits);
    canExecuteTrade(tradeSize: number): Promise<{
        allowed: boolean;
        reason?: string;
    }>;
    shouldStopLoss(tokenIn: string, tokenOut: string, entryPrice: number): boolean;
    shouldTakeProfit(tokenIn: string, tokenOut: string, entryPrice: number): boolean;
    shouldTrailingStopLoss(tokenIn: string, tokenOut: string, entryPrice: number): boolean;
    resetHighestPrice(pair: string): void;
    recordTrade(profit: number): void;
    setEntryPrice(pair: string, price: number): void;
    getEntryPrice(pair: string): number | undefined;
    private calculateDrawdown;
    private resetDailyStatsIfNeeded;
    getStats(): TradeStats;
    getWinRate(): number;
    getRiskLimits(): RiskLimits;
    updateRiskLimits(newLimits: Partial<RiskLimits>): void;
}
//# sourceMappingURL=RiskManager.d.ts.map