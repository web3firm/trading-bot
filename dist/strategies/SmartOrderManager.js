import { logger } from '../utils/logger.js';
export class SmartOrderManager {
    tradeExecutor;
    priceOracle;
    riskManager;
    orders = new Map();
    isRunning = false;
    updateInterval = null;
    constructor(tradeExecutor, priceOracle, riskManager) {
        this.tradeExecutor = tradeExecutor;
        this.priceOracle = priceOracle;
        this.riskManager = riskManager;
    }
    /**
     * Start the smart order manager
     */
    start() {
        if (this.isRunning)
            return;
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
    stop() {
        if (!this.isRunning)
            return;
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
    async createTrailingStop(tokenIn, tokenOut, amount, trailPercent, direction) {
        const orderId = this.generateOrderId();
        const currentPrice = await this.priceOracle.getPrice(tokenIn, tokenOut, '1');
        const order = {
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
    async createOCO(tokenIn, tokenOut, amount, stopPrice, limitPrice, takeProfitPrice, stopLossPrice) {
        const orderId = this.generateOrderId();
        const order = {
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
    async createScaledEntry(tokenIn, tokenOut, totalAmount, numOrders, priceRange, timeInterval) {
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
        const order = {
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
    async createBracket(tokenIn, tokenOut, entryPrice, amount, stopLoss, takeProfit, trailingStop) {
        const orderId = this.generateOrderId();
        const order = {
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
    async updateOrders() {
        const activeOrders = Array.from(this.orders.values())
            .filter(order => order.status === 'ACTIVE' || order.status === 'PENDING');
        for (const order of activeOrders) {
            try {
                await this.updateOrder(order);
            }
            catch (error) {
                logger.error(`Error updating order ${order.id}: ${error}`);
            }
        }
    }
    /**
     * Update a specific order
     */
    async updateOrder(order) {
        const currentPrice = await this.priceOracle.getPrice(order.tokenIn, order.tokenOut, '1');
        switch (order.type) {
            case 'TRAILING_STOP':
                await this.updateTrailingStop(order, currentPrice);
                break;
            case 'OCO':
                await this.updateOCO(order, currentPrice);
                break;
            case 'SCALED_ENTRY':
            case 'SCALED_EXIT':
                await this.updateScaledOrder(order, currentPrice);
                break;
            case 'BRACKET':
                await this.updateBracketOrder(order, currentPrice);
                break;
        }
        order.updatedAt = Date.now();
    }
    async updateTrailingStop(order, currentPrice) {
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
        }
        else { // SHORT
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
    async updateOCO(order, currentPrice) {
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
    async updateScaledOrder(order, currentPrice) {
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
    async updateBracketOrder(order, currentPrice) {
        const { entryPrice, stopLoss, takeProfit, entryFilled } = order.parameters;
        if (!entryFilled) {
            // Check if entry price is hit
            if (Math.abs(currentPrice - entryPrice) / entryPrice < 0.005) { // 0.5% tolerance
                await this.executeOrder(order, currentPrice, 'ENTRY');
                order.parameters.entryFilled = true;
                order.status = 'ACTIVE';
                // Create stop loss and take profit orders
                await this.createTrailingStop(order.tokenOut, order.tokenIn, order.parameters.amount, 5, // 5% trailing stop
                'LONG');
            }
        }
        else {
            // Monitor stop loss and take profit
            if (currentPrice <= stopLoss) {
                await this.executeOrder(order, currentPrice, 'STOP_LOSS');
            }
            else if (currentPrice >= takeProfit) {
                await this.executeOrder(order, currentPrice, 'TAKE_PROFIT');
            }
        }
    }
    async executeOrder(order, price, reason) {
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
            }
            else {
                logger.error(`Order execution failed: ${result.error}`);
            }
        }
        catch (error) {
            logger.error(`Error executing order ${order.id}: ${error}`);
        }
    }
    async executeSubOrder(order, subOrder, price) {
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
        }
        catch (error) {
            logger.error(`Error executing sub-order: ${error}`);
        }
    }
    getOrderAmount(order) {
        switch (order.type) {
            case 'TRAILING_STOP':
                return order.parameters.amount;
            case 'OCO':
                return order.parameters.amount;
            case 'BRACKET':
                return order.parameters.amount;
            default:
                return 0.01;
        }
    }
    calculateOrderProfit(order, executionPrice) {
        // Simplified profit calculation
        const amount = this.getOrderAmount(order);
        return amount * 0.02; // Assume 2% profit
    }
    /**
     * Cancel an order
     */
    cancelOrder(orderId) {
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
    getOrder(orderId) {
        return this.orders.get(orderId);
    }
    /**
     * Get all orders
     */
    getAllOrders() {
        return Array.from(this.orders.values());
    }
    /**
     * Get active orders
     */
    getActiveOrders() {
        return Array.from(this.orders.values())
            .filter(order => order.status === 'ACTIVE' || order.status === 'PENDING');
    }
    /**
     * Get order statistics
     */
    getOrderStats() {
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
    calculateAverageFillTime(orders) {
        const filledOrders = orders.filter(o => o.status === 'FILLED');
        if (filledOrders.length === 0)
            return 0;
        const totalTime = filledOrders.reduce((sum, order) => {
            return sum + (order.updatedAt - order.createdAt);
        }, 0);
        return totalTime / filledOrders.length;
    }
    generateOrderId() {
        return `smart_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
}
//# sourceMappingURL=SmartOrderManager.js.map