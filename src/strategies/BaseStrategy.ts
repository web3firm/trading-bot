import { PriceOracle } from '../core/PriceOracle.js';
import { logger } from '../utils/logger.js';

export interface Signal {
  action: 'BUY' | 'SELL' | 'HOLD';
  strength: number; // 0-100
  indicators: Record<string, number>;
}

export abstract class BaseStrategy {
  protected priceOracle: PriceOracle;
  protected name: string;

  constructor(priceOracle: PriceOracle, name: string) {
    this.priceOracle = priceOracle;
    this.name = name;
  }

  abstract analyze(tokenIn: string, tokenOut: string): Promise<Signal>;

  protected calculateSMA(prices: number[], period: number): number {
    if (prices.length < period) return 0;
    
    const relevantPrices = prices.slice(-period);
    const sum = relevantPrices.reduce((a, b) => a + b, 0);
    return sum / period;
  }

  protected calculateEMA(prices: number[], period: number): number {
    if (prices.length < period) return 0;
    
    const multiplier = 2 / (period + 1);
    let ema = this.calculateSMA(prices.slice(0, period), period);
    
    for (let i = period; i < prices.length; i++) {
      ema = (prices[i] - ema) * multiplier + ema;
    }
    
    return ema;
  }

  protected calculateStandardDeviation(prices: number[], period: number): number {
    if (prices.length < period) return 0;
    
    const relevantPrices = prices.slice(-period);
    const mean = this.calculateSMA(relevantPrices, period);
    const squaredDiffs = relevantPrices.map(price => Math.pow(price - mean, 2));
    const avgSquaredDiff = squaredDiffs.reduce((a, b) => a + b, 0) / period;
    
    return Math.sqrt(avgSquaredDiff);
  }
}
