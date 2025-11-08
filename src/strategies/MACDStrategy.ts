import { BaseStrategy, Signal } from './BaseStrategy.js';
import { PriceOracle } from '../core/PriceOracle.js';
import { logger } from '../utils/logger.js';

export class MACDStrategy extends BaseStrategy {
  private fastPeriod: number;
  private slowPeriod: number;
  private signalPeriod: number;

  constructor(
    priceOracle: PriceOracle,
    fastPeriod: number = 12,
    slowPeriod: number = 26,
    signalPeriod: number = 9
  ) {
    super(priceOracle, 'MACD');
    this.fastPeriod = fastPeriod;
    this.slowPeriod = slowPeriod;
    this.signalPeriod = signalPeriod;
  }

  async analyze(tokenIn: string, tokenOut: string): Promise<Signal> {
    const history = this.priceOracle.getPriceHistory(tokenIn, tokenOut);
    const prices = history.map(h => h.price);

    if (prices.length < this.slowPeriod + this.signalPeriod) {
      return {
        action: 'HOLD',
        strength: 0,
        indicators: { macd: 0, signal: 0, histogram: 0 },
      };
    }

    const { macd, signal, histogram } = this.calculateMACD(prices);
    
    let action: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
    let strength = 0;

    // MACD crosses above signal line - BUY
    if (histogram > 0 && Math.abs(histogram) > 0.0001) {
      action = 'BUY';
      strength = Math.min(100, Math.abs(histogram) * 1000);
    }
    // MACD crosses below signal line - SELL
    else if (histogram < 0 && Math.abs(histogram) > 0.0001) {
      action = 'SELL';
      strength = Math.min(100, Math.abs(histogram) * 1000);
    }

    logger.debug(`MACD Strategy: MACD=${macd.toFixed(6)}, Signal=${signal.toFixed(6)}, Histogram=${histogram.toFixed(6)}, Action=${action}`);

    return {
      action,
      strength,
      indicators: { macd, signal, histogram },
    };
  }

  private calculateMACD(prices: number[]): { macd: number; signal: number; histogram: number } {
    const fastEMA = this.calculateEMA(prices, this.fastPeriod);
    const slowEMA = this.calculateEMA(prices, this.slowPeriod);
    const macd = fastEMA - slowEMA;

    // Calculate signal line (EMA of MACD)
    const macdLine = [macd]; // Simplified - in production, track MACD history
    const signal = macd; // Simplified

    const histogram = macd - signal;

    return { macd, signal, histogram };
  }
}
