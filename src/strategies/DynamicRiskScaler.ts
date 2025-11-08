import { PriceOracle } from '../core/PriceOracle.js';
import { logger } from '../utils/logger.js';

export interface VolatilityMetrics {
  atr: number;           // Average True Range
  volatility: number;    // Historical volatility
  momentum: number;      // Price momentum
  volume: number;        // Volume factor
}

export interface PositionSizeConfig {
  baseSize: number;      // Base position size
  maxMultiplier: number; // Maximum size multiplier
  minMultiplier: number; // Minimum size multiplier
  volatilityWeight: number;
  confidenceWeight: number;
  momentumWeight: number;
}

export class DynamicRiskScaler {
  private priceOracle: PriceOracle;
  private config: PositionSizeConfig;
  private priceHistory: Map<string, number[]> = new Map();
  private volumeHistory: Map<string, number[]> = new Map();

  constructor(priceOracle: PriceOracle, config?: Partial<PositionSizeConfig>) {
    this.priceOracle = priceOracle;
    this.config = {
      baseSize: 0.01,
      maxMultiplier: 5.0,
      minMultiplier: 0.2,
      volatilityWeight: 0.3,
      confidenceWeight: 0.5,
      momentumWeight: 0.2,
      ...config
    };
  }

  /**
   * Calculate optimal position size based on market conditions and signal confidence
   */
  async calculatePositionSize(
    tokenIn: string,
    tokenOut: string,
    signalConfidence: number,
    maxRiskAmount: number
  ): Promise<number> {
    try {
      const pairKey = `${tokenIn}-${tokenOut}`;
      
      // Get current metrics
      const volatilityMetrics = await this.calculateVolatilityMetrics(tokenIn, tokenOut);
      const marketCondition = await this.assessMarketCondition(tokenIn, tokenOut);
      
      // Calculate multipliers
      const confidenceMultiplier = this.calculateConfidenceMultiplier(signalConfidence);
      const volatilityMultiplier = this.calculateVolatilityMultiplier(volatilityMetrics);
      const momentumMultiplier = this.calculateMomentumMultiplier(volatilityMetrics.momentum);
      const marketMultiplier = this.calculateMarketMultiplier(marketCondition);
      
      // Combine multipliers with weights
      const finalMultiplier = Math.min(
        this.config.maxMultiplier,
        Math.max(
          this.config.minMultiplier,
          (confidenceMultiplier * this.config.confidenceWeight) +
          (volatilityMultiplier * this.config.volatilityWeight) +
          (momentumMultiplier * this.config.momentumWeight) +
          (marketMultiplier * 0.1)
        )
      );

      // Calculate position size
      const basePosition = this.config.baseSize;
      const scaledPosition = basePosition * finalMultiplier;
      
      // Ensure we don't exceed max risk
      const finalPosition = Math.min(scaledPosition, maxRiskAmount);

      logger.info(`Dynamic position sizing for ${pairKey}:`, {
        confidence: signalConfidence,
        volatility: volatilityMetrics.volatility.toFixed(4),
        momentum: volatilityMetrics.momentum.toFixed(4),
        finalMultiplier: finalMultiplier.toFixed(2),
        baseSize: basePosition,
        finalSize: finalPosition
      });

      return finalPosition;

    } catch (error) {
      logger.error(`Error calculating position size: ${error}`);
      return this.config.baseSize;
    }
  }

  private async calculateVolatilityMetrics(tokenIn: string, tokenOut: string): Promise<VolatilityMetrics> {
    const pairKey = `${tokenIn}-${tokenOut}`;
    
    // Get price history
    const prices = this.priceHistory.get(pairKey) || [];
    const volumes = this.volumeHistory.get(pairKey) || [];
    
    // Update price history
    const currentPrice = await this.priceOracle.getPrice(tokenIn, tokenOut, '1');
    prices.push(currentPrice);
    if (prices.length > 100) prices.shift(); // Keep last 100 prices
    this.priceHistory.set(pairKey, prices);

    if (prices.length < 20) {
      return {
        atr: 0.02,
        volatility: 0.02,
        momentum: 0,
        volume: 1
      };
    }

    // Calculate ATR (Average True Range)
    const atr = this.calculateATR(prices);
    
    // Calculate volatility (standard deviation of returns)
    const returns = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push((prices[i] - prices[i-1]) / prices[i-1]);
    }
    
    const avgReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length;
    const volatility = Math.sqrt(variance);

    // Calculate momentum
    const momentum = prices.length >= 10 
      ? (prices[prices.length - 1] - prices[prices.length - 10]) / prices[prices.length - 10]
      : 0;

    // Volume factor (simplified)
    const volumeFactor = volumes.length > 0 
      ? volumes[volumes.length - 1] / (volumes.reduce((sum, v) => sum + v, 0) / volumes.length)
      : 1;

    return {
      atr,
      volatility,
      momentum,
      volume: Math.min(3, Math.max(0.5, volumeFactor))
    };
  }

  private calculateATR(prices: number[], period: number = 14): number {
    if (prices.length < period + 1) return 0.02;

    const trueRanges = [];
    for (let i = 1; i < prices.length; i++) {
      const high = prices[i];
      const low = prices[i];
      const prevClose = prices[i - 1];
      
      const tr = Math.max(
        high - low,
        Math.abs(high - prevClose),
        Math.abs(low - prevClose)
      );
      trueRanges.push(tr / prevClose); // Normalize by price
    }

    return trueRanges.slice(-period).reduce((sum, tr) => sum + tr, 0) / period;
  }

  private calculateConfidenceMultiplier(confidence: number): number {
    // Scale confidence (0-100) to multiplier (0.2-3.0)
    const normalizedConfidence = Math.max(0, Math.min(100, confidence)) / 100;
    return 0.2 + (normalizedConfidence * 2.8);
  }

  private calculateVolatilityMultiplier(metrics: VolatilityMetrics): number {
    // Higher volatility = smaller position for risk management
    // But also opportunity for bigger moves
    const volatilityScore = Math.min(0.1, metrics.volatility);
    
    if (volatilityScore < 0.01) return 1.5; // Low vol = bigger position
    if (volatilityScore < 0.03) return 1.2;
    if (volatilityScore < 0.05) return 1.0;
    return 0.7; // High vol = smaller position
  }

  private calculateMomentumMultiplier(momentum: number): number {
    // Strong momentum = bigger position
    const absMomentum = Math.abs(momentum);
    
    if (absMomentum > 0.05) return 2.0; // Strong momentum
    if (absMomentum > 0.02) return 1.5;
    if (absMomentum > 0.01) return 1.2;
    return 0.8; // Weak momentum
  }

  private async assessMarketCondition(tokenIn: string, tokenOut: string): Promise<'trending' | 'ranging' | 'volatile'> {
    const prices = this.priceHistory.get(`${tokenIn}-${tokenOut}`) || [];
    
    if (prices.length < 20) return 'ranging';

    const recent = prices.slice(-20);
    const trend = (recent[recent.length - 1] - recent[0]) / recent[0];
    const volatility = this.calculateATR(recent);

    if (Math.abs(trend) > 0.03) return 'trending';
    if (volatility > 0.05) return 'volatile';
    return 'ranging';
  }

  private calculateMarketMultiplier(condition: 'trending' | 'ranging' | 'volatile'): number {
    switch (condition) {
      case 'trending': return 1.3; // Trend following works well
      case 'ranging': return 0.9;  // Choppy markets
      case 'volatile': return 0.8; // High risk
      default: return 1.0;
    }
  }

  /**
   * Update risk parameters based on recent performance
   */
  updateRiskParameters(winRate: number, recentPnL: number): void {
    // Adjust base size based on performance
    if (winRate > 0.7 && recentPnL > 0) {
      this.config.baseSize = Math.min(0.02, this.config.baseSize * 1.1);
    } else if (winRate < 0.4 || recentPnL < -0.05) {
      this.config.baseSize = Math.max(0.005, this.config.baseSize * 0.9);
    }

    logger.info(`Risk parameters updated: baseSize=${this.config.baseSize.toFixed(4)}`);
  }

  /**
   * Get current risk metrics for monitoring
   */
  getRiskMetrics(): any {
    return {
      baseSize: this.config.baseSize,
      maxMultiplier: this.config.maxMultiplier,
      minMultiplier: this.config.minMultiplier,
      activePairs: this.priceHistory.size
    };
  }
}