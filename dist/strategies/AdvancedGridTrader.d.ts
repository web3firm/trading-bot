import { TradeExecutor } from '../core/TradeExecutor.js';
import { PriceOracle } from '../core/PriceOracle.js';
import { RiskManager } from '../core/RiskManager.js';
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
    gridSpacing: number;
    numLevels: number;
    totalCapital: number;
    minSpread: number;
    maxPrice: number;
    minPrice: number;
    rebalanceThreshold: number;
}
export interface GridMetrics {
    totalOrders: number;
    filledOrders: number;
    activeOrders: number;
    totalProfit: number;
    averageSpread: number;
    efficiency: number;
}
export declare class AdvancedGridTrader {
    private tradeExecutor;
    private priceOracle;
    private riskManager;
    private gridLevels;
    private config;
    private isActive;
    private currentPrice;
    private lastRebalance;
    constructor(tradeExecutor: TradeExecutor, priceOracle: PriceOracle, riskManager: RiskManager, config: GridConfig);
    /**
     * Initialize and start grid trading
     */
    startGridTrading(tokenIn: string, tokenOut: string): Promise<boolean>;
    /**
     * Stop grid trading and cancel all orders
     */
    stopGridTrading(tokenIn: string, tokenOut: string): Promise<void>;
    /**
     * Update grid based on current market conditions
     */
    updateGrid(tokenIn: string, tokenOut: string): Promise<void>;
    private calculateGridBounds;
    private createGridLevels;
    private placeGridOrders;
    private placeLimitOrder;
    private checkFilledOrders;
    private fillGridOrder;
    private calculateGridProfit;
    private replaceFillledOrders;
    private shouldRebalance;
    private rebalanceGrid;
    /**
     * Get grid trading metrics
     */
    getGridMetrics(tokenIn: string, tokenOut: string): GridMetrics;
    /**
     * Update grid configuration
     */
    updateConfig(updates: Partial<GridConfig>): void;
    /**
     * Get current grid status
     */
    getGridStatus(): any;
}
//# sourceMappingURL=AdvancedGridTrader.d.ts.map