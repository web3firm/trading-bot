import { WalletManager } from './WalletManager.js';
import { PriceOracle } from './PriceOracle.js';
import { logger } from '../utils/logger.js';

export interface RiskLimits {
  maxTradeSize: number;        // Maximum BNB per trade
  maxDailyLoss: number;         // Maximum daily loss in BNB
  maxDrawdown: number;          // Maximum drawdown percentage
  minBalanceReserve: number;    // Minimum BNB to keep in wallet
  stopLossPercentage: number;   // Stop loss trigger percentage (5%)
  takeProfitPercentage: number; // Take profit trigger percentage (10%)
  trailingStopLoss: number;     // Trailing stop loss percentage
  maxSlippage: number;          // Maximum allowed slippage
  minLiquidityBNB: number;      // Minimum liquidity required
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

export class RiskManager {
  private wallet: WalletManager;
  private priceOracle: PriceOracle;
  private limits: RiskLimits;
  private stats: TradeStats;
  private entryPrices: Map<string, number> = new Map();

  private highestPrice: Map<string, number> = new Map();

  constructor(wallet: WalletManager, priceOracle: PriceOracle, limits: RiskLimits) {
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

  async canExecuteTrade(tradeSize: number): Promise<{ allowed: boolean; reason?: string }> {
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

  shouldStopLoss(tokenIn: string, tokenOut: string, entryPrice: number): boolean {
    const currentPrice = this.priceOracle.getLatestPrice(tokenIn, tokenOut);
    
    if (!currentPrice) return false;
    
    const priceChange = ((currentPrice - entryPrice) / entryPrice) * 100;
    
    if (priceChange <= -this.limits.stopLossPercentage) {
      logger.warn(`Stop loss triggered: ${priceChange.toFixed(2)}% loss`);
      return true;
    }
    
    return false;
  }

  shouldTakeProfit(tokenIn: string, tokenOut: string, entryPrice: number): boolean {
    const currentPrice = this.priceOracle.getLatestPrice(tokenIn, tokenOut);
    
    if (!currentPrice) return false;
    
    const priceChange = ((currentPrice - entryPrice) / entryPrice) * 100;
    
    if (priceChange >= this.limits.takeProfitPercentage) {
      logger.info(`Take profit triggered: ${priceChange.toFixed(2)}% gain`);
      return true;
    }
    
    return false;
  }

  shouldTrailingStopLoss(tokenIn: string, tokenOut: string, entryPrice: number): boolean {
    const currentPrice = this.priceOracle.getLatestPrice(tokenIn, tokenOut);
    
    if (!currentPrice) return false;
    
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

  resetHighestPrice(pair: string): void {
    this.highestPrice.delete(pair);
  }

  recordTrade(profit: number): void {
    this.stats.totalTrades++;
    
    if (profit > 0) {
      this.stats.winningTrades++;
      this.stats.totalProfit += profit;
      this.stats.dailyPnL += profit;
    } else {
      this.stats.losingTrades++;
      this.stats.totalLoss += Math.abs(profit);
      this.stats.dailyPnL += profit;
    }
    
    logger.info(`Trade recorded: ${profit > 0 ? 'WIN' : 'LOSS'} ${profit.toFixed(6)} ETH`);
  }

  setEntryPrice(pair: string, price: number): void {
    this.entryPrices.set(pair, price);
  }

  getEntryPrice(pair: string): number | undefined {
    return this.entryPrices.get(pair);
  }

  private calculateDrawdown(): number {
    if (this.stats.totalProfit === 0) return 0;
    
    const peak = this.stats.totalProfit;
    const current = this.stats.totalProfit - this.stats.totalLoss;
    
    return ((peak - current) / peak) * 100;
  }

  private resetDailyStatsIfNeeded(): void {
    const now = Date.now();
    const timeSinceReset = now - this.stats.lastResetTime;
    const oneDayMs = 24 * 60 * 60 * 1000;
    
    if (timeSinceReset >= oneDayMs) {
      logger.info('Resetting daily statistics');
      this.stats.dailyPnL = 0;
      this.stats.lastResetTime = now;
    }
  }

  getStats(): TradeStats {
    return { ...this.stats };
  }

  getWinRate(): number {
    if (this.stats.totalTrades === 0) return 0;
    return (this.stats.winningTrades / this.stats.totalTrades) * 100;
  }

  getRiskLimits(): RiskLimits {
    return { ...this.limits };
  }

  updateRiskLimits(newLimits: Partial<RiskLimits>): void {
    this.limits = { ...this.limits, ...newLimits };
    logger.info('Risk limits updated');
  }
}
