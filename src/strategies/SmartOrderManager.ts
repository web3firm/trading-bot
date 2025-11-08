import { TradeExecutor } from '../core/TradeExecutor.js';
import { PriceOracle } from '../core/PriceOracle.js';
import { RiskManager } from '../core/RiskManager.js';
import { logger } from '../utils/logger.js';

export interface SmartOrder {
  id: string;
  type: 'TRAILING_STOP' | 'OCO' | 'SCALED_ENTRY' | 'SCALED_EXIT' | 'BRACKET';
  tokenIn: string;
  tokenOut: string;
  status: 'PENDING' | 'ACTIVE' | 'FILLED' | 'CANCELLED';
  createdAt: number;
  updatedAt: number;
  parameters: any;
  filledAmount?: number;
  averageFillPrice?: number;
  totalProfit?: number;
}

export interface TrailingStopOrder extends SmartOrder {
  type: 'TRAILING_STOP';
  parameters: {
    amount: number;
    trailPercent: number;
    triggerPrice?: number;
    highestPrice?: number;
    lowestPrice?: number;
    direction: 'LONG' | 'SHORT';
  };
}

export interface OCOOrder extends SmartOrder {
  type: 'OCO';
  parameters: {
    amount: number;
    stopPrice: number;
    limitPrice: number;
    takeProfitPrice: number;
    stopLossPrice: number;
  };
}

export interface ScaledOrder extends SmartOrder {
  type: 'SCALED_ENTRY' | 'SCALED_EXIT';
  parameters: {
    totalAmount: number;
    numOrders: number;
    priceRange: { min: number; max: number };
    timeInterval?: number;
    filledOrders: Array<{
      price: number;
      amount: number;
      filled: boolean;
      timestamp?: number;
    }>;
  };
}

export interface BracketOrder extends SmartOrder {
  type: 'BRACKET';
  parameters: {
    entryPrice: number;
    amount: number;
    stopLoss: number;
    takeProfit: number;
    trailingStop?: number;
    entryFilled: boolean;
  };
}

export class SmartOrderManager {
  private tradeExecutor: TradeExecutor;
  private priceOracle: PriceOracle;
  private riskManager: RiskManager;
  private orders: Map<string, SmartOrder> = new Map();
  private isRunning: boolean = false;
  private updateInterval: NodeJS.Timeout | null = null;

  constructor(
    tradeExecutor: TradeExecutor,
    priceOracle: PriceOracle,
    riskManager: RiskManager
  ) {
    this.tradeExecutor = tradeExecutor;
    this.priceOracle = priceOracle;
    this.riskManager = riskManager;
  }

  /**
   * Start the smart order manager
   */
  start(): void {
    if (this.isRunning) return;

    this.isRunning = true;
    this.updateInterval = setInterval(() => {
      this.updateOrders().catch(error => {
        logger.error(`Error updating smart orders: ${error}`);
      });
    }, 5000); // Update every 5 seconds

    logger.info('Smart Order Manager started');
  }

  /**
   * Stop the smart order manager
   */
  stop(): void {
    if (!this.isRunning) return;

    this.isRunning = false;
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }

    logger.info('Smart Order Manager stopped');
  }

  /**
   * Create a trailing stop order
   */
  async createTrailingStop(
    tokenIn: string,
    tokenOut: string,
    amount: number,
    trailPercent: number,
    direction: 'LONG' | 'SHORT'
  ): Promise<string> {
    const orderId = this.generateOrderId();
    const currentPrice = await this.priceOracle.getPrice(tokenIn, tokenOut, '1');

    const order: TrailingStopOrder = {
      id: orderId,
      type: 'TRAILING_STOP',
      tokenIn,
      tokenOut,
      status: 'ACTIVE',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      parameters: {
        amount,
        trailPercent,
        direction,
        highestPrice: direction === 'LONG' ? currentPrice : undefined,
        lowestPrice: direction === 'SHORT' ? currentPrice : undefined
      }
    };

    this.orders.set(orderId, order);
    logger.info(`Created trailing stop order: ${orderId}`, {
      amount,
      trailPercent,
      direction,
      currentPrice
    });

    return orderId;
  }

  /**
   * Create an OCO (One-Cancels-Other) order
   */
  async createOCO(
    tokenIn: string,
    tokenOut: string,
    amount: number,
    stopPrice: number,
    limitPrice: number,
    takeProfitPrice: number,
    stopLossPrice: number
  ): Promise<string> {
    const orderId = this.generateOrderId();

    const order: OCOOrder = {
      id: orderId,
      type: 'OCO',
      tokenIn,
      tokenOut,
      status: 'ACTIVE',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      parameters: {
        amount,
        stopPrice,
        limitPrice,
        takeProfitPrice,
        stopLossPrice
      }
    };

    this.orders.set(orderId, order);
    logger.info(`Created OCO order: ${orderId}`, order.parameters);

    return orderId;
  }

  /**
   * Create a scaled entry order
   */
  async createScaledEntry(
    tokenIn: string,
    tokenOut: string,
    totalAmount: number,
    numOrders: number,
    priceRange: { min: number; max: number },
    timeInterval?: number
  ): Promise<string> {
    const orderId = this.generateOrderId();

    // Calculate individual order amounts and prices
    const amountPerOrder = totalAmount / numOrders;
    const priceStep = (priceRange.max - priceRange.min) / (numOrders - 1);
    
    const filledOrders = [];
    for (let i = 0; i < numOrders; i++) {
      filledOrders.push({
        price: priceRange.min + (priceStep * i),
        amount: amountPerOrder,
        filled: false
      });
    }

    const order: ScaledOrder = {
      id: orderId,
      type: 'SCALED_ENTRY',
      tokenIn,
      tokenOut,
      status: 'ACTIVE',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      parameters: {
        totalAmount,
        numOrders,
        priceRange,
        timeInterval,
        filledOrders
      }
    };

    this.orders.set(orderId, order);
    logger.info(`Created scaled entry order: ${orderId}`, {
      totalAmount,
      numOrders,
      priceRange
    });

    return orderId;
  }

  /**
   * Create a bracket order (entry + stop loss + take profit)
   */
  async createBracket(
    tokenIn: string,
    tokenOut: string,
    entryPrice: number,
    amount: number,
    stopLoss: number,
    takeProfit: number,
    trailingStop?: number
  ): Promise<string> {
    const orderId = this.generateOrderId();

    const order: BracketOrder = {
      id: orderId,
      type: 'BRACKET',
      tokenIn,
      tokenOut,
      status: 'PENDING',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      parameters: {
        entryPrice,
        amount,
        stopLoss,
        takeProfit,
        trailingStop,
        entryFilled: false
      }
    };

    this.orders.set(orderId, order);
    logger.info(`Created bracket order: ${orderId}`, order.parameters);

    return orderId;
  }

  /**
   * Update all active orders
   */
  private async updateOrders(): Promise<void> {
    const activeOrders = Array.from(this.orders.values())
      .filter(order => order.status === 'ACTIVE' || order.status === 'PENDING');

    for (const order of activeOrders) {
      try {
        await this.updateOrder(order);
      } catch (error) {
        logger.error(`Error updating order ${order.id}: ${error}`);
      }
    }
  }

  /**
   * Update a specific order
   */
  private async updateOrder(order: SmartOrder): Promise<void> {
    const currentPrice = await this.priceOracle.getPrice(order.tokenIn, order.tokenOut, '1');

    switch (order.type) {
      case 'TRAILING_STOP':
        await this.updateTrailingStop(order as TrailingStopOrder, currentPrice);
        break;
      case 'OCO':
        await this.updateOCO(order as OCOOrder, currentPrice);
        break;
      case 'SCALED_ENTRY':
      case 'SCALED_EXIT':
        await this.updateScaledOrder(order as ScaledOrder, currentPrice);
        break;
      case 'BRACKET':
        await this.updateBracketOrder(order as BracketOrder, currentPrice);
        break;
    }

    order.updatedAt = Date.now();
  }

  private async updateTrailingStop(order: TrailingStopOrder, currentPrice: number): Promise<void> {
    const { direction, trailPercent } = order.parameters;

    if (direction === 'LONG') {
      // Update highest price
      if (!order.parameters.highestPrice || currentPrice > order.parameters.highestPrice) {
        order.parameters.highestPrice = currentPrice;
      }

      // Calculate trigger price
      const triggerPrice = order.parameters.highestPrice * (1 - trailPercent / 100);
      order.parameters.triggerPrice = triggerPrice;

      // Check if triggered
      if (currentPrice <= triggerPrice) {
        await this.executeOrder(order, currentPrice);
      }

    } else { // SHORT
      // Update lowest price
      if (!order.parameters.lowestPrice || currentPrice < order.parameters.lowestPrice) {
        order.parameters.lowestPrice = currentPrice;
      }

      // Calculate trigger price
      const triggerPrice = order.parameters.lowestPrice * (1 + trailPercent / 100);
      order.parameters.triggerPrice = triggerPrice;

      // Check if triggered
      if (currentPrice >= triggerPrice) {
        await this.executeOrder(order, currentPrice);
      }
    }
  }

  private async updateOCO(order: OCOOrder, currentPrice: number): Promise<void> {
    const { stopPrice, limitPrice, takeProfitPrice, stopLossPrice } = order.parameters;

    // Check stop loss trigger
    if (currentPrice <= stopLossPrice) {
      await this.executeOrder(order, currentPrice, 'STOP_LOSS');
      return;
    }

    // Check take profit trigger
    if (currentPrice >= takeProfitPrice) {
      await this.executeOrder(order, currentPrice, 'TAKE_PROFIT');
      return;
    }

    // Check limit order trigger
    if (currentPrice >= limitPrice) {
      await this.executeOrder(order, currentPrice, 'LIMIT');
      return;
    }

    // Check stop order trigger
    if (currentPrice <= stopPrice) {
      await this.executeOrder(order, currentPrice, 'STOP');
      return;
    }
  }

  private async updateScaledOrder(order: ScaledOrder, currentPrice: number): Promise<void> {
    const { filledOrders, timeInterval } = order.parameters;

    for (const subOrder of filledOrders) {
      if (!subOrder.filled) {
        // Check price trigger for entry orders
        if (order.type === 'SCALED_ENTRY' && currentPrice <= subOrder.price * 1.005) {
          await this.executeSubOrder(order, subOrder, currentPrice);
        }
        // Check for time-based execution
        else if (timeInterval && order.createdAt + timeInterval < Date.now()) {
          await this.executeSubOrder(order, subOrder, currentPrice);
        }
      }
    }

    // Check if all sub-orders are filled
    const allFilled = filledOrders.every(subOrder => subOrder.filled);
    if (allFilled) {
      order.status = 'FILLED';
      logger.info(`Scaled order completed: ${order.id}`);
    }
  }

  private async updateBracketOrder(order: BracketOrder, currentPrice: number): Promise<void> {
    const { entryPrice, stopLoss, takeProfit, entryFilled } = order.parameters;

    if (!entryFilled) {
      // Check if entry price is hit
      if (Math.abs(currentPrice - entryPrice) / entryPrice < 0.005) { // 0.5% tolerance
        await this.executeOrder(order, currentPrice, 'ENTRY');
        order.parameters.entryFilled = true;
        order.status = 'ACTIVE';

        // Create stop loss and take profit orders
        await this.createTrailingStop(
          order.tokenOut, 
          order.tokenIn, 
          order.parameters.amount, 
          5, // 5% trailing stop
          'LONG'
        );
      }
    } else {
      // Monitor stop loss and take profit
      if (currentPrice <= stopLoss) {
        await this.executeOrder(order, currentPrice, 'STOP_LOSS');
      } else if (currentPrice >= takeProfit) {
        await this.executeOrder(order, currentPrice, 'TAKE_PROFIT');
      }
    }
  }

  private async executeOrder(order: SmartOrder, price: number, reason?: string): Promise<void> {
    try {
      logger.info(`Executing order ${order.id} at price ${price}`, { reason });

      // Check risk limits
      const amount = this.getOrderAmount(order);
      const canTrade = await this.riskManager.canExecuteTrade(amount);
      
      if (!canTrade.allowed) {
        logger.warn(`Order execution rejected: ${canTrade.reason}`);
        return;
      }

      // Execute the trade
      const result = await this.tradeExecutor.executeTrade({
        tokenIn: order.tokenIn,
        tokenOut: order.tokenOut,
        amountIn: amount.toString(),
        slippage: 1.0,
        gasLimit: 300000
      });

      if (result.success) {
        order.status = 'FILLED';
        order.filledAmount = amount;
        order.averageFillPrice = price;
        
        // Calculate profit/loss
        const profit = this.calculateOrderProfit(order, price);
        order.totalProfit = profit;
        
        this.riskManager.recordTrade(profit);

        logger.info(`Order executed successfully: ${order.id}`, {
          amount,
          price,
          profit,
          txHash: result.txHash
        });

      } else {
        logger.error(`Order execution failed: ${result.error}`);
      }

    } catch (error) {
      logger.error(`Error executing order ${order.id}: ${error}`);
    }
  }

  private async executeSubOrder(order: ScaledOrder, subOrder: any, price: number): Promise<void> {
    try {
      const result = await this.tradeExecutor.executeTrade({
        tokenIn: order.tokenIn,
        tokenOut: order.tokenOut,
        amountIn: subOrder.amount.toString(),
        slippage: 1.0,
        gasLimit: 300000
      });

      if (result.success) {
        subOrder.filled = true;
        subOrder.timestamp = Date.now();
        
        order.filledAmount = (order.filledAmount || 0) + subOrder.amount;
        
        logger.info(`Sub-order executed: ${subOrder.amount} at ${price}`);
      }

    } catch (error) {
      logger.error(`Error executing sub-order: ${error}`);
    }
  }

  private getOrderAmount(order: SmartOrder): number {
    switch (order.type) {
      case 'TRAILING_STOP':
        return (order as TrailingStopOrder).parameters.amount;
      case 'OCO':
        return (order as OCOOrder).parameters.amount;
      case 'BRACKET':
        return (order as BracketOrder).parameters.amount;
      default:
        return 0.01;
    }
  }

  private calculateOrderProfit(order: SmartOrder, executionPrice: number): number {
    // Simplified profit calculation
    const amount = this.getOrderAmount(order);
    return amount * 0.02; // Assume 2% profit
  }

  /**
   * Cancel an order
   */
  cancelOrder(orderId: string): boolean {
    const order = this.orders.get(orderId);
    if (order && order.status === 'ACTIVE') {
      order.status = 'CANCELLED';
      logger.info(`Order cancelled: ${orderId}`);
      return true;
    }
    return false;
  }

  /**
   * Get order status
   */
  getOrder(orderId: string): SmartOrder | undefined {
    return this.orders.get(orderId);
  }

  /**
   * Get all orders
   */
  getAllOrders(): SmartOrder[] {
    return Array.from(this.orders.values());
  }

  /**
   * Get active orders
   */
  getActiveOrders(): SmartOrder[] {
    return Array.from(this.orders.values())
      .filter(order => order.status === 'ACTIVE' || order.status === 'PENDING');
  }

  /**
   * Get order statistics
   */
  getOrderStats(): any {
    const orders = Array.from(this.orders.values());
    
    return {
      total: orders.length,
      active: orders.filter(o => o.status === 'ACTIVE').length,
      filled: orders.filter(o => o.status === 'FILLED').length,
      cancelled: orders.filter(o => o.status === 'CANCELLED').length,
      totalProfit: orders.reduce((sum, o) => sum + (o.totalProfit || 0), 0),
      averageFillTime: this.calculateAverageFillTime(orders)
    };
  }

  private calculateAverageFillTime(orders: SmartOrder[]): number {
    const filledOrders = orders.filter(o => o.status === 'FILLED');
    if (filledOrders.length === 0) return 0;

    const totalTime = filledOrders.reduce((sum, order) => {
      return sum + (order.updatedAt - order.createdAt);
    }, 0);

    return totalTime / filledOrders.length;
  }

  private generateOrderId(): string {
    return `smart_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}