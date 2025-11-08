import dotenv from 'dotenv';
import { WalletManager } from './core/WalletManager.js';
import { PriceOracle } from './core/PriceOracle.js';
import { TradeExecutor } from './core/TradeExecutor.js';
import { RiskManager } from './core/RiskManager.js';
import { ContractScanner } from './core/ContractScanner.js';
import { ChainScanner } from './core/ChainScanner.js';
import { EnterpriseStrategy } from './strategies/EnterpriseStrategy.js';
import { TelegramBot } from './tg/TelegramBot.js';
import { logger } from './utils/logger.js';
import { formatNumber, formatPercentage, formatEth, shortenAddress } from './utils/formatter.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config();
class EnterpriseTradingBot {
    wallet;
    priceOracle;
    tradeExecutor;
    riskManager;
    contractScanner;
    chainScanner;
    strategy;
    telegramBot;
    config;
    isTrading = false;
    isScanning = false;
    positions = new Map();
    monitorInterval = null;
    constructor() {
        logger.info('🚀 Initializing Enterprise Trading Bot...');
        // Load configuration
        this.config = this.loadConfig();
        // Initialize wallet
        this.wallet = new WalletManager(process.env.RPC_URL, process.env.PRIVATE_KEY);
        // Initialize price oracle
        this.priceOracle = new PriceOracle(this.wallet.getProvider());
        // Initialize trade executor
        this.tradeExecutor = new TradeExecutor(this.wallet, this.priceOracle, process.env.PANCAKE_ROUTER || '0x10ED43C718714eb63d5aA57B78B54704E256024E');
        // Initialize risk manager with enterprise settings
        const riskLimits = {
            maxTradeSize: this.config.riskManagement.maxTradeSize,
            maxDailyLoss: this.config.riskManagement.maxDailyLoss,
            maxDrawdown: this.config.riskManagement.maxDrawdown,
            minBalanceReserve: this.config.riskManagement.minBalanceReserve,
            stopLossPercentage: 5, // 5% stop loss
            takeProfitPercentage: 10, // 10% take profit
            trailingStopLoss: 3, // 3% trailing stop
            maxSlippage: 2, // 2% max slippage
            minLiquidityBNB: this.config.enterprise.minLiquidityBNB,
        };
        this.riskManager = new RiskManager(this.wallet, this.priceOracle, riskLimits);
        // Initialize contract scanner
        this.contractScanner = new ContractScanner(this.wallet);
        // Initialize chain scanner
        this.chainScanner = new ChainScanner(this.wallet, this.contractScanner);
        // Initialize enterprise strategy
        this.strategy = new EnterpriseStrategy(this.priceOracle, this.contractScanner, this.config.enterprise.minSafetyScore, this.config.enterprise.maxBuyTax, this.config.enterprise.maxSellTax);
        // Initialize Telegram bot
        this.telegramBot = new TelegramBot({
            token: process.env.TELEGRAM_BOT_TOKEN,
            adminId: parseInt(process.env.TELEGRAM_CHAT_ID),
        });
        this.setupTelegramCallbacks();
        this.setupChainScanner();
    }
    loadConfig() {
        const configPath = path.join(__dirname, '../config/config.json');
        const configData = fs.readFileSync(configPath, 'utf-8');
        return JSON.parse(configData);
    }
    setupChainScanner() {
        this.chainScanner.registerCallback('onNewToken', async (token) => {
            await this.analyzeNewToken(token);
        });
    }
    async analyzeNewToken(token) {
        try {
            logger.info(`🔍 Analyzing new token: ${token.symbol} (${shortenAddress(token.address)})`);
            await this.telegramBot.sendMessage(`🆕 *New Token Detected*\n\n` +
                `Name: ${token.name}\n` +
                `Symbol: ${token.symbol}\n` +
                `Address: \`${token.address}\`\n` +
                `Liquidity: ${token.liquidityBNB} BNB\n\n` +
                `Analyzing...`);
            // Quick safety check first
            const quickCheck = await this.contractScanner.quickSafetyCheck(token.address);
            if (!quickCheck) {
                logger.warn(`Token ${token.symbol} failed quick safety check`);
                await this.telegramBot.sendMessage(`❌ ${token.symbol} - Failed safety check`);
                return;
            }
            // Full analysis
            const signal = await this.strategy.analyze(this.config.tradeTokenIn, token.address);
            if (signal.shouldTrade && this.config.enterprise.autoTrade && this.isTrading) {
                await this.telegramBot.sendMessage(`✅ *${token.symbol} - SAFE TO TRADE*\n\n` +
                    `Safety Score: ${signal.contractScore}/100\n` +
                    `Risk Level: ${signal.riskLevel}\n` +
                    `Signal: ${signal.action} (${signal.strength.toFixed(0)}%)\n\n` +
                    `Executing trade...`);
                await this.executeBuy(token.address, token.symbol);
            }
            else {
                const warningsText = signal.warnings.length > 0 ? `\n\n${signal.warnings.join('\n')}` : '';
                await this.telegramBot.sendMessage(`⚠️ *${token.symbol} - Analysis Complete*\n\n` +
                    `Safety Score: ${signal.contractScore}/100\n` +
                    `Risk Level: ${signal.riskLevel}\n` +
                    `Action: ${signal.action}\n` +
                    `Should Trade: ${signal.shouldTrade ? 'YES' : 'NO'}${warningsText}`);
            }
        }
        catch (error) {
            logger.error(`Error analyzing new token: ${error}`);
        }
    }
    async executeBuy(tokenAddress, tokenSymbol) {
        try {
            const tradeAmount = this.config.tradeAmountBNB;
            // Check risk limits
            const canTrade = await this.riskManager.canExecuteTrade(tradeAmount);
            if (!canTrade.allowed) {
                logger.warn(`Trade rejected: ${canTrade.reason}`);
                await this.telegramBot.sendAlert(`Trade rejected: ${canTrade.reason}`);
                return;
            }
            // Execute buy
            const result = await this.tradeExecutor.executeTrade({
                tokenIn: this.config.tradeTokenIn,
                tokenOut: tokenAddress,
                amountIn: tradeAmount.toString(),
                slippage: this.config.slippage,
                gasLimit: this.config.gasLimit,
            });
            if (result.success) {
                const entryPrice = this.priceOracle.getLatestPrice(this.config.tradeTokenIn, tokenAddress);
                // Store position
                this.positions.set(tokenAddress, {
                    tokenAddress,
                    tokenSymbol,
                    entryPrice: entryPrice || 0,
                    amount: tradeAmount.toString(),
                    entryTime: Date.now(),
                    highestPrice: entryPrice || 0,
                });
                this.riskManager.setEntryPrice(`${this.config.tradeTokenIn}-${tokenAddress}`, entryPrice || 0);
                await this.telegramBot.sendTradeNotification('BUY', tradeAmount.toString(), result.amountOut || '0', result.txHash);
                await this.telegramBot.sendMessage(`📊 *Position Opened*\n\n` +
                    `Token: ${tokenSymbol}\n` +
                    `Entry Price: ${formatNumber(entryPrice || 0)}\n` +
                    `Amount: ${tradeAmount} BNB\n` +
                    `Stop Loss: -5%\n` +
                    `Take Profit: +10%`);
                logger.info(`Position opened for ${tokenSymbol}`);
            }
            else {
                logger.error(`Failed to buy ${tokenSymbol}: ${result.error}`);
                await this.telegramBot.sendAlert(`Failed to buy ${tokenSymbol}: ${result.error}`);
            }
        }
        catch (error) {
            logger.error(`Error executing buy: ${error}`);
        }
    }
    async monitorPositions() {
        for (const [tokenAddress, position] of this.positions) {
            try {
                const currentPrice = this.priceOracle.getLatestPrice(this.config.tradeTokenIn, tokenAddress);
                if (!currentPrice)
                    continue;
                // Update highest price
                if (currentPrice > position.highestPrice) {
                    position.highestPrice = currentPrice;
                }
                const priceChange = ((currentPrice - position.entryPrice) / position.entryPrice) * 100;
                const pair = `${this.config.tradeTokenIn}-${tokenAddress}`;
                // Check trailing stop loss
                const shouldTrailingStop = this.riskManager.shouldTrailingStopLoss(this.config.tradeTokenIn, tokenAddress, position.entryPrice);
                // Check stop loss (5%)
                const shouldStopLoss = this.riskManager.shouldStopLoss(this.config.tradeTokenIn, tokenAddress, position.entryPrice);
                // Check take profit (10%)
                const shouldTakeProfit = this.riskManager.shouldTakeProfit(this.config.tradeTokenIn, tokenAddress, position.entryPrice);
                if (shouldStopLoss) {
                    await this.closePosition(tokenAddress, 'STOP_LOSS', priceChange);
                }
                else if (shouldTakeProfit) {
                    await this.closePosition(tokenAddress, 'TAKE_PROFIT', priceChange);
                }
                else if (shouldTrailingStop) {
                    await this.closePosition(tokenAddress, 'TRAILING_STOP', priceChange);
                }
            }
            catch (error) {
                logger.error(`Error monitoring position ${position.tokenSymbol}: ${error}`);
            }
        }
    }
    async closePosition(tokenAddress, reason, priceChange) {
        try {
            const position = this.positions.get(tokenAddress);
            if (!position)
                return;
            logger.info(`Closing position for ${position.tokenSymbol} (${reason})`);
            // Get token balance
            const tokenBalance = await this.wallet.getTokenBalance(tokenAddress);
            // Execute sell
            const result = await this.tradeExecutor.executeTrade({
                tokenIn: tokenAddress,
                tokenOut: this.config.tradeTokenIn,
                amountIn: tokenBalance,
                slippage: this.config.slippage * 2, // Allow higher slippage on exit
                gasLimit: this.config.gasLimit,
            });
            if (result.success) {
                const profit = parseFloat(result.amountOut || '0') - parseFloat(position.amount);
                this.riskManager.recordTrade(profit);
                this.riskManager.resetHighestPrice(`${this.config.tradeTokenIn}-${tokenAddress}`);
                const emoji = reason === 'TAKE_PROFIT' ? '🎉' : reason === 'STOP_LOSS' ? '🛑' : '📉';
                await this.telegramBot.sendTradeNotification('SELL', tokenBalance, result.amountOut || '0', result.txHash);
                await this.telegramBot.sendMessage(`${emoji} *Position Closed* (${reason})\n\n` +
                    `Token: ${position.tokenSymbol}\n` +
                    `Entry: ${formatNumber(position.entryPrice)}\n` +
                    `Exit: ${formatNumber(position.entryPrice * (1 + priceChange / 100))}\n` +
                    `P&L: ${formatPercentage(priceChange)}\n` +
                    `Profit: ${formatEth(profit.toString())} BNB`);
                this.positions.delete(tokenAddress);
                logger.info(`Position closed for ${position.tokenSymbol}. P&L: ${formatPercentage(priceChange)}`);
            }
            else {
                logger.error(`Failed to close position: ${result.error}`);
                await this.telegramBot.sendAlert(`Failed to close ${position.tokenSymbol}: ${result.error}`);
            }
        }
        catch (error) {
            logger.error(`Error closing position: ${error}`);
        }
    }
    setupTelegramCallbacks() {
        this.telegramBot.registerCallback('getStatus', async () => {
            const balance = await this.wallet.getBalance();
            const stats = this.riskManager.getStats();
            const positionCount = this.positions.size;
            let status = `🤖 *Enterprise Trading Bot Status*\n\n`;
            status += `Trading: ${this.isTrading ? '🟢 ACTIVE' : '🔴 STOPPED'}\n`;
            status += `Scanning: ${this.isScanning ? '🟢 ACTIVE' : '🔴 STOPPED'}\n`;
            status += `Balance: ${formatEth(balance)} BNB\n`;
            status += `Open Positions: ${positionCount}\n`;
            status += `Total Trades: ${stats.totalTrades}\n`;
            status += `Win Rate: ${formatPercentage(this.riskManager.getWinRate())}\n`;
            status += `Daily P&L: ${formatEth(stats.dailyPnL.toString())} BNB\n`;
            return status;
        });
        this.telegramBot.registerCallback('startTrading', async () => {
            return await this.startTrading();
        });
        this.telegramBot.registerCallback('stopTrading', async () => {
            return await this.stopTrading();
        });
        this.telegramBot.registerCallback('getBalance', async () => {
            const bnbBalance = await this.wallet.getBalance();
            let message = `💰 *Wallet Balance*\n\n`;
            message += `Address: \`${shortenAddress(this.wallet.getAddress())}\`\n`;
            message += `BNB: ${formatEth(bnbBalance)}\n`;
            if (this.positions.size > 0) {
                message += `\n*Open Positions:*\n`;
                for (const position of this.positions.values()) {
                    const balance = await this.wallet.getTokenBalance(position.tokenAddress);
                    message += `${position.tokenSymbol}: ${formatNumber(parseFloat(balance))}\n`;
                }
            }
            return message;
        });
        this.telegramBot.registerCallback('getStats', async () => {
            const stats = this.riskManager.getStats();
            const netProfit = stats.totalProfit - stats.totalLoss;
            let message = `📊 *Trading Statistics*\n\n`;
            message += `Total Trades: ${stats.totalTrades}\n`;
            message += `Winning: ${stats.winningTrades} (${formatPercentage(this.riskManager.getWinRate())})\n`;
            message += `Losing: ${stats.losingTrades}\n`;
            message += `Total Profit: ${formatEth(stats.totalProfit.toString())} BNB\n`;
            message += `Total Loss: ${formatEth(stats.totalLoss.toString())} BNB\n`;
            message += `Net P&L: ${formatEth(netProfit.toString())} BNB\n`;
            message += `Daily P&L: ${formatEth(stats.dailyPnL.toString())} BNB\n`;
            return message;
        });
        this.telegramBot.registerCallback('getPosition', async () => {
            if (this.positions.size === 0) {
                return '📭 *No Open Positions*';
            }
            let message = `📈 *Open Positions*\n\n`;
            for (const position of this.positions.values()) {
                const currentPrice = this.priceOracle.getLatestPrice(this.config.tradeTokenIn, position.tokenAddress);
                const pnl = currentPrice
                    ? ((currentPrice - position.entryPrice) / position.entryPrice) * 100
                    : 0;
                message += `*${position.tokenSymbol}*\n`;
                message += `Entry: ${formatNumber(position.entryPrice)}\n`;
                message += `Current: ${formatNumber(currentPrice || 0)}\n`;
                message += `P&L: ${formatPercentage(pnl)}\n`;
                message += `Duration: ${Math.floor((Date.now() - position.entryTime) / 60000)}m\n\n`;
            }
            return message;
        });
        this.telegramBot.registerCallback('getConfig', async () => {
            const limits = this.riskManager.getRiskLimits();
            let message = `⚙️ *Enterprise Configuration*\n\n`;
            message += `*Trading:*\n`;
            message += `Trade Size: ${this.config.tradeAmountBNB} BNB\n`;
            message += `Slippage: ${formatPercentage(this.config.slippage * 100)}\n`;
            message += `Stop Loss: 5%\n`;
            message += `Take Profit: 10%\n`;
            message += `Trailing Stop: 3%\n\n`;
            message += `*Safety:*\n`;
            message += `Min Safety Score: ${this.config.enterprise.minSafetyScore}\n`;
            message += `Max Buy Tax: ${this.config.enterprise.maxBuyTax}%\n`;
            message += `Max Sell Tax: ${this.config.enterprise.maxSellTax}%\n`;
            message += `Min Liquidity: ${this.config.enterprise.minLiquidityBNB} BNB\n\n`;
            message += `*Risk:*\n`;
            message += `Max Trade Size: ${limits.maxTradeSize} BNB\n`;
            message += `Max Daily Loss: ${limits.maxDailyLoss} BNB\n`;
            return message;
        });
    }
    async startTrading() {
        if (this.isTrading)
            return false;
        this.isTrading = true;
        logger.info('Starting enterprise trading...');
        if (this.config.enterprise.autoScan && !this.isScanning) {
            await this.startScanning();
        }
        // Start position monitoring
        this.monitorInterval = setInterval(() => {
            this.monitorPositions().catch((error) => {
                logger.error(`Position monitoring error: ${error}`);
            });
        }, 10000); // Check every 10 seconds
        await this.telegramBot.sendMessage('🚀 *Enterprise Trading Started*\n\nMonitoring positions every 10 seconds');
        return true;
    }
    async stopTrading() {
        if (!this.isTrading)
            return false;
        this.isTrading = false;
        if (this.monitorInterval) {
            clearInterval(this.monitorInterval);
            this.monitorInterval = null;
        }
        await this.telegramBot.sendMessage('🛑 *Trading Stopped*');
        logger.info('Trading stopped');
        return true;
    }
    async startScanning() {
        if (this.isScanning)
            return;
        this.isScanning = true;
        await this.chainScanner.startScanning();
        await this.telegramBot.sendMessage('🔍 *Chain Scanner Started*\n\nMonitoring for new tokens...');
        logger.info('Chain scanning started');
    }
    async start() {
        try {
            logger.info('🚀 Starting Enterprise Trading Bot...');
            // Start Telegram bot
            await this.telegramBot.start();
            // Send startup message
            const balance = await this.wallet.getBalance();
            await this.telegramBot.sendMessage(`🤖 *Enterprise Trading Bot Online*\n\n` +
                `Chain: BNB Smart Chain\n` +
                `Wallet: \`${shortenAddress(this.wallet.getAddress())}\`\n` +
                `Balance: ${formatEth(balance)} BNB\n\n` +
                `Features:\n` +
                `✅ MEV Protection\n` +
                `✅ Anti-Honeypot Scanner\n` +
                `✅ 5% Stop Loss\n` +
                `✅ 10% Take Profit\n` +
                `✅ 3% Trailing Stop\n` +
                `✅ Auto Chain Scanner\n\n` +
                `Use /help for commands`);
            logger.info('Enterprise Trading Bot started successfully');
            // Keep the process running
            process.on('SIGINT', async () => {
                await this.stop();
                process.exit(0);
            });
        }
        catch (error) {
            logger.error(`Failed to start bot: ${error}`);
            throw error;
        }
    }
    async stop() {
        logger.info('Stopping Enterprise Trading Bot...');
        if (this.isTrading) {
            await this.stopTrading();
        }
        if (this.isScanning) {
            this.chainScanner.stopScanning();
        }
        await this.telegramBot.stop();
        logger.info('Enterprise Trading Bot stopped');
    }
}
// Start the bot
const bot = new EnterpriseTradingBot();
bot.start().catch((error) => {
    logger.error(`Fatal error: ${error}`);
    process.exit(1);
});
//# sourceMappingURL=enterprise.js.map