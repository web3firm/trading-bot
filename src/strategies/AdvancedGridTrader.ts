import { TradeExecutor } from '../core/TradeExecutor.js';
import { PriceOracle } from '../core/PriceOracle.js';
import { RiskManager } from '../core/RiskManager.js';
import { logger } from '../utils/logger.js';

export interface GridLevel {
  price: number;
  amount: number;
  type: 'BUY' | 'SELL';
  filled: boolean;
  orderId?: string;
  profit?: number;
}

export interface GridConfig {
  basePrice: number;
  gridSpacing: number;      // Percentage spacing between levels
  numLevels: number;        // Number of grid levels each side
  totalCapital: number;     // Total capital to deploy
  minSpread: number;        // Minimum spread to maintain profitability
  maxPrice: number;         // Upper bound
  minPrice: number;         // Lower bound
  rebalanceThreshold: number; // When to rebalance grid
}

export interface GridMetrics {
  totalOrders: number;
  filledOrders: number;
  activeOrders: number;
  totalProfit: number;
  averageSpread: number;
  efficiency: number;       // Percentage of price range covered
}

export class AdvancedGridTrader {
  private tradeExecutor: TradeExecutor;
  private priceOracle: PriceOracle;
  private riskManager: RiskManager;
  private gridLevels: Map<string, GridLevel[]> = new Map();
  private config: GridConfig;
  private isActive: boolean = false;
  private currentPrice: number = 0;
  private lastRebalance: number = 0;

  constructor(
    tradeExecutor: TradeExecutor,
    priceOracle: PriceOracle,
    riskManager: RiskManager,
    config: GridConfig
  ) {
    this.tradeExecutor = tradeExecutor;
    this.priceOracle = priceOracle;
    this.riskManager = riskManager;
    this.config = config;
  }

  /**
   * Initialize and start grid trading
   */
  async startGridTrading(tokenIn: string, tokenOut: string): Promise<boolean> {
    try {
      logger.info('Starting advanced grid trading...', {
        basePrice: this.config.basePrice,
        gridSpacing: this.config.gridSpacing,
        numLevels: this.config.numLevels,
        totalCapital: this.config.totalCapital
      });

      const pairKey = `${tokenIn}-${tokenOut}`;
      
      // Get current price
      this.currentPrice = await this.priceOracle.getPrice(tokenIn, tokenOut, '1');
      this.config.basePrice = this.currentPrice;

      // Calculate grid bounds
      this.calculateGridBounds();

      // Create initial grid
      const gridLevels = this.createGridLevels();
      this.gridLevels.set(pairKey, gridLevels);

      // Place initial orders
      await this.placeGridOrders(tokenIn, tokenOut, gridLevels);

      this.isActive = true;
      this.lastRebalance = Date.now();

      logger.info(`Grid trading started with ${gridLevels.length} levels`);
      return true;

    } catch (error) {
      logger.error(`Failed to start grid trading: ${error}`);
      return false;
    }
  }

  /**
   * Stop grid trading and cancel all orders
   */
  async stopGridTrading(tokenIn: string, tokenOut: string): Promise<void> {
    try {
      logger.info('Stopping grid trading...');
      
      const pairKey = `${tokenIn}-${tokenOut}`;
      const gridLevels = this.gridLevels.get(pairKey) || [];

      // Cancel all pending orders (simplified - would need actual order management)
      for (const level of gridLevels) {
        if (!level.filled && level.orderId) {
          // Cancel order logic would go here
          logger.info(`Cancelled order at price ${level.price}`);
        }
      }

      this.isActive = false;
      this.gridLevels.delete(pairKey);

      logger.info('Grid trading stopped');

    } catch (error) {
      logger.error(`Error stopping grid trading: ${error}`);
    }
  }

  /**
   * Update grid based on current market conditions
   */
  async updateGrid(tokenIn: string, tokenOut: string): Promise<void> {
    if (!this.isActive) return;

    try {
      const pairKey = `${tokenIn}-${tokenOut}`;
      const gridLevels = this.gridLevels.get(pairKey) || [];
      
      // Update current price
      this.currentPrice = await this.priceOracle.getPrice(tokenIn, tokenOut, '1');

      // Check if orders have been filled (simplified)
      await this.checkFilledOrders(tokenIn, tokenOut, gridLevels);

      // Check if rebalancing is needed
      const needsRebalance = this.shouldRebalance();
      
      if (needsRebalance) {
        await this.rebalanceGrid(tokenIn, tokenOut);
      }

      // Place new orders for filled levels
      await this.replaceFillledOrders(tokenIn, tokenOut, gridLevels);

    } catch (error) {
      logger.error(`Error updating grid: ${error}`);
    }
  }

  private calculateGridBounds(): void {
    const priceRange = this.config.basePrice * 0.2; // 20% range by default
    this.config.maxPrice = this.config.basePrice + priceRange;
    this.config.minPrice = this.config.basePrice - priceRange;
  }

  private createGridLevels(): GridLevel[] {
    const levels: GridLevel[] = [];
    const spacing = this.config.gridSpacing / 100;
    const amountPerLevel = this.config.totalCapital / (this.config.numLevels * 2);

    // Create buy levels below current price
    for (let i = 1; i <= this.config.numLevels; i++) {
      const price = this.config.basePrice * (1 - spacing * i);
      if (price >= this.config.minPrice) {
        levels.push({
          price,
          amount: amountPerLevel,
          type: 'BUY',
          filled: false
        });
      }
    }

    // Create sell levels above current price
    for (let i = 1; i <= this.config.numLevels; i++) {
      const price = this.config.basePrice * (1 + spacing * i);
      if (price <= this.config.maxPrice) {
        levels.push({
          price,
          amount: amountPerLevel,
          type: 'SELL',
          filled: false
        });
      }
    }

    return levels.sort((a, b) => a.price - b.price);
  }

  private async placeGridOrders(tokenIn: string, tokenOut: string, gridLevels: GridLevel[]): Promise<void> {
    for (const level of gridLevels) {
      try {
        // Check if price is appropriate for order placement
        if (level.type === 'BUY' && level.price < this.currentPrice * 0.995) {
          // Place buy order
          await this.placeLimitOrder(tokenIn, tokenOut, level, 'BUY');
        } else if (level.type === 'SELL' && level.price > this.currentPrice * 1.005) {
          // Place sell order  
          await this.placeLimitOrder(tokenIn, tokenOut, level, 'SELL');
        }
      } catch (error) {
        logger.error(`Error placing grid order at ${level.price}: ${error}`);
      }
    }
  }

  private async placeLimitOrder(
    tokenIn: string, 
    tokenOut: string, 
    level: GridLevel, 
    type: 'BUY' | 'SELL'
  ): Promise<void> {
    // Simplified limit order placement
    // In reality, this would use DEX limit order protocols or create market orders at target prices
    
    try {
      // Check risk limits
      const canTrade = await this.riskManager.canExecuteTrade(level.amount);
      if (!canTrade.allowed) {
        logger.warn(`Grid order rejected: ${canTrade.reason}`);
        return;
      }

      // Simulate order placement
      level.orderId = `grid_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      logger.info(`Placed ${type} order: ${level.amount} at ${level.price} (ID: ${level.orderId})`);

    } catch (error) {
      logger.error(`Error placing limit order: ${error}`);
    }
  }

  private async checkFilledOrders(tokenIn: string, tokenOut: string, gridLevels: GridLevel[]): Promise<void> {
    for (const level of gridLevels) {
      if (!level.filled && level.orderId) {
        // Simplified fill detection - check if current price crossed the level
        const shouldFill = (level.type === 'BUY' && this.currentPrice <= level.price * 1.001) ||
                          (level.type === 'SELL' && this.currentPrice >= level.price * 0.999);

        if (shouldFill) {
          await this.fillGridOrder(tokenIn, tokenOut, level);
        }
      }
    }
  }

  private async fillGridOrder(tokenIn: string, tokenOut: string, level: GridLevel): Promise<void> {
    try {
      // Execute the actual trade
      const result = await this.tradeExecutor.executeTrade({
        tokenIn: level.type === 'BUY' ? tokenIn : tokenOut,
        tokenOut: level.type === 'BUY' ? tokenOut : tokenIn,
        amountIn: level.amount.toString(),
        slippage: 0.5,
        gasLimit: 300000
      });

      if (result.success) {
        level.filled = true;
        level.profit = this.calculateGridProfit(level);
        
        logger.info(`Grid order filled: ${level.type} ${level.amount} at ${level.price}`, {
          profit: level.profit,
          txHash: result.txHash
        });

        // Record trade for statistics
        this.riskManager.recordTrade(level.profit || 0);

      } else {
        logger.error(`Failed to fill grid order: ${result.error}`);
      }

    } catch (error) {
      logger.error(`Error filling grid order: ${error}`);
    }
  }

  private calculateGridProfit(level: GridLevel): number {
    // Calculate profit based on grid spacing
    const expectedProfit = level.amount * (this.config.gridSpacing / 100);
    return expectedProfit * 0.8; // Account for fees and slippage
  }

  private async replaceFillledOrders(tokenIn: string, tokenOut: string, gridLevels: GridLevel[]): Promise<void> {
    for (const level of gridLevels) {
      if (level.filled) {
        // Create opposite order at the next grid level
        const oppositeType = level.type === 'BUY' ? 'SELL' : 'BUY';
        const newPrice = level.type === 'BUY' 
          ? level.price * (1 + this.config.gridSpacing / 100)
          : level.price * (1 - this.config.gridSpacing / 100);

        // Check if new price is within bounds
        if (newPrice <= this.config.maxPrice && newPrice >= this.config.minPrice) {
          const newLevel: GridLevel = {
            price: newPrice,
            amount: level.amount,
            type: oppositeType,
            filled: false
          };

          await this.placeLimitOrder(tokenIn, tokenOut, newLevel, oppositeType);
          
          // Add to grid levels
          const pairKey = `${tokenIn}-${tokenOut}`;
          const currentLevels = this.gridLevels.get(pairKey) || [];
          currentLevels.push(newLevel);
          this.gridLevels.set(pairKey, currentLevels);
        }

        // Mark original level as processed
        level.filled = true;
      }
    }
  }

  private shouldRebalance(): boolean {
    const timeSinceLastRebalance = Date.now() - this.lastRebalance;
    const rebalanceInterval = 4 * 60 * 60 * 1000; // 4 hours

    // Check time-based rebalancing
    if (timeSinceLastRebalance > rebalanceInterval) {
      return true;
    }

    // Check price-based rebalancing
    const priceChange = Math.abs(this.currentPrice - this.config.basePrice) / this.config.basePrice;
    return priceChange > this.config.rebalanceThreshold;
  }

  private async rebalanceGrid(tokenIn: string, tokenOut: string): Promise<void> {
    try {
      logger.info('Rebalancing grid...');

      // Stop current grid
      await this.stopGridTrading(tokenIn, tokenOut);

      // Update base price
      this.config.basePrice = this.currentPrice;

      // Restart with new price
      await this.startGridTrading(tokenIn, tokenOut);

      this.lastRebalance = Date.now();
      logger.info('Grid rebalanced successfully');

    } catch (error) {
      logger.error(`Error rebalancing grid: ${error}`);
    }
  }

  /**
   * Get grid trading metrics
   */
  getGridMetrics(tokenIn: string, tokenOut: string): GridMetrics {
    const pairKey = `${tokenIn}-${tokenOut}`;
    const gridLevels = this.gridLevels.get(pairKey) || [];

    const totalOrders = gridLevels.length;
    const filledOrders = gridLevels.filter(level => level.filled).length;
    const activeOrders = totalOrders - filledOrders;
    const totalProfit = gridLevels.reduce((sum, level) => sum + (level.profit || 0), 0);

    const prices = gridLevels.map(level => level.price);
    const averageSpread = prices.length > 1 
      ? (Math.max(...prices) - Math.min(...prices)) / prices.length
      : 0;

    const priceRange = this.config.maxPrice - this.config.minPrice;
    const coveredRange = prices.length > 0 
      ? Math.max(...prices) - Math.min(...prices)
      : 0;
    const efficiency = priceRange > 0 ? (coveredRange / priceRange) * 100 : 0;

    return {
      totalOrders,
      filledOrders,
      activeOrders,
      totalProfit,
      averageSpread,
      efficiency
    };
  }

  /**
   * Update grid configuration
   */
  updateConfig(updates: Partial<GridConfig>): void {
    this.config = { ...this.config, ...updates };
    logger.info('Grid configuration updated', updates);
  }

  /**
   * Get current grid status
   */
  getGridStatus(): any {
    return {
      isActive: this.isActive,
      currentPrice: this.currentPrice,
      basePrice: this.config.basePrice,
      activePairs: this.gridLevels.size,
      lastRebalance: new Date(this.lastRebalance).toISOString()
    };
  }
}