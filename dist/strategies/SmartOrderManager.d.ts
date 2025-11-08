import { TradeExecutor } from '../core/TradeExecutor.js';
import { PriceOracle } from '../core/PriceOracle.js';
import { RiskManager } from '../core/RiskManager.js';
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
        priceRange: {
            min: number;
            max: number;
        };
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
export declare class SmartOrderManager {
    private tradeExecutor;
    private priceOracle;
    private riskManager;
    private orders;
    private isRunning;
    private updateInterval;
    constructor(tradeExecutor: TradeExecutor, priceOracle: PriceOracle, riskManager: RiskManager);
    /**
     * Start the smart order manager
     */
    start(): void;
    /**
     * Stop the smart order manager
     */
    stop(): void;
    /**
     * Create a trailing stop order
     */
    createTrailingStop(tokenIn: string, tokenOut: string, amount: number, trailPercent: number, direction: 'LONG' | 'SHORT'): Promise<string>;
    /**
     * Create an OCO (One-Cancels-Other) order
     */
    createOCO(tokenIn: string, tokenOut: string, amount: number, stopPrice: number, limitPrice: number, takeProfitPrice: number, stopLossPrice: number): Promise<string>;
    /**
     * Create a scaled entry order
     */
    createScaledEntry(tokenIn: string, tokenOut: string, totalAmount: number, numOrders: number, priceRange: {
        min: number;
        max: number;
    }, timeInterval?: number): Promise<string>;
    /**
     * Create a bracket order (entry + stop loss + take profit)
     */
    createBracket(tokenIn: string, tokenOut: string, entryPrice: number, amount: number, stopLoss: number, takeProfit: number, trailingStop?: number): Promise<string>;
    /**
     * Update all active orders
     */
    private updateOrders;
    /**
     * Update a specific order
     */
    private updateOrder;
    private updateTrailingStop;
    private updateOCO;
    private updateScaledOrder;
    private updateBracketOrder;
    private executeOrder;
    private executeSubOrder;
    private getOrderAmount;
    private calculateOrderProfit;
    /**
     * Cancel an order
     */
    cancelOrder(orderId: string): boolean;
    /**
     * Get order status
     */
    getOrder(orderId: string): SmartOrder | undefined;
    /**
     * Get all orders
     */
    getAllOrders(): SmartOrder[];
    /**
     * Get active orders
     */
    getActiveOrders(): SmartOrder[];
    /**
     * Get order statistics
     */
    getOrderStats(): any;
    private calculateAverageFillTime;
    private generateOrderId;
}
//# sourceMappingURL=SmartOrderManager.d.ts.map