import dotenv from 'dotenv';
import { WalletManager } from './core/WalletManager.js';
import { PriceOracle } from './core/PriceOracle.js';
import { TradeExecutor } from './core/TradeExecutor.js';
import { RiskManager } from './core/RiskManager.js';
import { ContractScanner } from './core/ContractScanner.js';
import { ChainScanner } from './core/ChainScanner.js';
import { EnterpriseStrategy } from './strategies/EnterpriseStrategy.js';
import { AIHybridStrategy } from './strategies/AIHybridStrategy.js';
import { DynamicRiskScaler } from './strategies/DynamicRiskScaler.js';
import { MultiTimeframeAnalyzer } from './strategies/MultiTimeframeAnalyzer.js';
import { AdvancedGridTrader } from './strategies/AdvancedGridTrader.js';
import { SmartOrderManager } from './strategies/SmartOrderManager.js';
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
    enterpriseStrategy;
    aiStrategy;
    riskScaler;
    timeframeAnalyzer;
    gridTrader;
    orderManager;
    telegramBot;
    config;
    isTrading = false;
    isScanning = false;
    positions = new Map();
    monitorInterval = null;
    scanInterval = null;
    constructor() {
        logger.info('🚀 Initializing Enterprise Trading Bot...');
        // Load configuration
        this.config = this.loadConfig();
        // Initialize core components
        this.initializeCore();
        this.initializeStrategies();
        this.initializeTelegram();
        this.initializeChainScanner();
        logger.info(`✅ Enterprise Trading Bot initialized with ${this.config.multiToken.maxActiveTokens} max positions`);
    }
    loadConfig() {
        const configPath = path.join(__dirname, '../config/config.json');
        const configData = fs.readFileSync(configPath, 'utf-8');
        return JSON.parse(configData);
    }
    initializeCore() {
        // Initialize wallet
        this.wallet = new WalletManager(process.env.RPC_URL, process.env.PRIVATE_KEY);
        logger.info(`Wallet initialized: ${this.wallet.getAddress()}`);
        // Initialize price oracle
        this.priceOracle = new PriceOracle(this.wallet.getProvider());
        // Initialize trade executor
        this.tradeExecutor = new TradeExecutor(this.wallet, this.priceOracle, process.env.PANCAKESWAP_V3_SMART_ROUTER);
        // Initialize risk manager with enterprise settings
        const riskLimits = {
            maxTradeSize: this.config.riskManagement.maxTradeSize,
            maxDailyLoss: this.config.riskManagement.maxDailyLoss,
            maxDrawdown: this.config.riskManagement.maxDrawdown,
            minBalanceReserve: this.config.riskManagement.minBalanceReserve,
            stopLossPercentage: this.config.riskManagement.stopLossPercentage,
            takeProfitPercentage: this.config.riskManagement.takeProfitPercentage,
            trailingStopLoss: 3,
            maxSlippage: this.config.slippage * 100,
            minLiquidityBNB: this.config.enterprise.minLiquidityBNB,
        };
        this.riskManager = new RiskManager(this.wallet, this.priceOracle, riskLimits);
        // Initialize contract scanner
        this.contractScanner = new ContractScanner(this.wallet);
        // Initialize chain scanner
        this.chainScanner = new ChainScanner(this.wallet, this.contractScanner);
    }
    initializeStrategies() {
        // Initialize all advanced strategies
        this.enterpriseStrategy = new EnterpriseStrategy(this.priceOracle, this.contractScanner, this.config.enterprise.minSafetyScore, this.config.enterprise.maxBuyTax, this.config.enterprise.maxSellTax);
        this.aiStrategy = new AIHybridStrategy(this.priceOracle, this.config.strategies.ai.serverUrl);
        this.riskScaler = new DynamicRiskScaler(this.priceOracle);
        this.timeframeAnalyzer = new MultiTimeframeAnalyzer(this.priceOracle);
        // Initialize grid trader with required parameters
        this.gridTrader = new AdvancedGridTrader(this.tradeExecutor, this.priceOracle, this.riskManager, {
            basePrice: 0,
            gridSpacing: 0.02,
            numLevels: 10,
            totalCapital: this.config.tradeAmountBNB,
            minSpread: 0.005,
            maxPrice: 0,
            minPrice: 0,
            rebalanceThreshold: 0.1
        });
        // Initialize order manager with required parameters
        this.orderManager = new SmartOrderManager(this.tradeExecutor, this.priceOracle, this.riskManager);
        logger.info('✅ All trading strategies initialized');
    }
    initializeTelegram() {
        if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
            this.telegramBot = new TelegramBot({
                token: process.env.TELEGRAM_BOT_TOKEN,
                adminId: parseInt(process.env.TELEGRAM_CHAT_ID),
            });
            this.setupTelegramCallbacks();
            logger.info('✅ Telegram bot initialized');
        }
        else {
            logger.info('⚠️ Telegram bot disabled - no token provided');
        }
    }
    initializeChainScanner() {
        this.chainScanner.registerCallback('onNewToken', async (token) => {
            await this.analyzeNewToken(token);
        });
    }
    async sendTelegramMessage(message) {
        if (this.telegramBot) {
            try {
                await this.telegramBot.sendMessage(message);
            }
            catch (error) {
                logger.error(`Failed to send Telegram message: ${error}`);
            }
        }
    }
    async sendTelegramAlert(message) {
        if (this.telegramBot) {
            try {
                await this.telegramBot.sendAlert(message);
            }
            catch (error) {
                logger.error(`Failed to send Telegram alert: ${error}`);
            }
        }
    }
    async sendTelegramTradeNotification(type, tokenSymbol, amount, price, txHash) {
        if (this.telegramBot) {
            try {
                await this.telegramBot.sendTradeNotification(type, tokenSymbol, amount, price, txHash);
            }
            catch (error) {
                logger.error(`Failed to send Telegram trade notification: ${error}`);
            }
        }
    }
    async analyzeNewToken(token) {
        try {
            logger.info(`🔍 Analyzing new token: ${token.symbol} (${shortenAddress(token.address)})`);
            await this.sendTelegramMessage(`🆕 *New Token Detected*\n\n` +
                `Name: ${token.name}\n` +
                `Symbol: ${token.symbol}\n` +
                `Address: \`${token.address}\`\n` +
                `Liquidity: ${token.liquidityBNB} BNB\n\n` +
                `Analyzing...`);
            // Enterprise safety analysis
            const safetyResult = await this.contractScanner.analyzeSafety(token.address);
            if (!safetyResult.isSafe || safetyResult.score < this.config.enterprise.minSafetyScore) {
                logger.warn(`Token ${token.symbol} failed safety check: ${safetyResult.score}/100`);
                await this.sendTelegramMessage(`❌ ${token.symbol} - Failed safety check`);
                return;
            }
            // Multi-strategy analysis
            const signal = await this.enterpriseStrategy.analyze(this.config.multiToken.baseCurrency, token.address);
            if (signal.action === 'BUY' && signal.strength >= this.config.trading.minSignalStrength) {
                await this.sendTelegramMessage(`✅ *${token.symbol} - BUY Signal*\n\n` +
                    `Safety Score: ${safetyResult.score}/100\n` +
                    `Signal Strength: ${signal.strength}/100\n` +
                    `Buy Tax: ${safetyResult.buyTax}%\n` +
                    `Sell Tax: ${safetyResult.sellTax}%\n\n` +
                    `Attempting purchase...`);
                await this.executeBuy(token.address, token.symbol, signal.strength);
            }
            else {
                await this.sendTelegramMessage(`⏭️ *${token.symbol} - Skip*\n\n` +
                    `Signal: ${signal.action} (${signal.strength}/100)\n` +
                    `Reason: ${signal.reason || 'Weak signal'}`);
            }
        }
        catch (error) {
            logger.error(`Error analyzing token ${token.symbol}: ${error}`);
        }
    }
    async executeBuy(tokenAddress, tokenSymbol, signalStrength) {
        try {
            // Check if we can trade (risk management)
            const canTrade = await this.riskManager.canTrade(this.config.multiToken.baseCurrency, tokenAddress, this.config.tradeAmountBNB);
            if (!canTrade.allowed) {
                logger.warn(`Trade rejected: ${canTrade.reason}`);
                await this.sendTelegramAlert(`Trade rejected: ${canTrade.reason}`);
                return;
            }
            // Calculate position size based on signal strength
            const adjustedAmount = this.riskScaler.calculatePositionSize(this.config.tradeAmountBNB, signalStrength, this.config.multiToken.baseCurrency);
            // Execute buy order
            const result = await this.tradeExecutor.executeBuy({
                tokenIn: this.config.multiToken.baseCurrency,
                tokenOut: tokenAddress,
                amountIn: adjustedAmount.toString(),
                slippage: this.config.slippage,
                gasLimit: this.config.gasLimit
            });
            if (result.success && result.txHash) {
                const entryPrice = await this.priceOracle.getPrice(this.config.multiToken.baseCurrency, tokenAddress, 3000);
                // Store position
                this.positions.set(tokenAddress, {
                    tokenAddress,
                    tokenSymbol,
                    entryPrice: entryPrice || 0,
                    amount: adjustedAmount.toString(),
                    entryTime: Date.now(),
                    highestPrice: entryPrice || 0
                });
                // Set risk management entry price
                this.riskManager.setEntryPrice(`${this.config.multiToken.baseCurrency}-${tokenAddress}`, entryPrice || 0);
                await this.sendTelegramTradeNotification('BUY', tokenSymbol, formatEth(adjustedAmount), entryPrice || 0, result.txHash);
                await this.sendTelegramMessage(`📊 *Position Opened*\n\n` +
                    `Active Positions: ${this.positions.size}/${this.config.multiToken.maxActiveTokens}\n` +
                    `Stop Loss: ${this.config.riskManagement.stopLossPercentage}%\n` +
                    `Take Profit: ${this.config.riskManagement.takeProfitPercentage}%`);
                logger.info(`✅ Bought ${tokenSymbol} for ${adjustedAmount} BNB`);
            }
            else {
                logger.error(`Failed to buy ${tokenSymbol}: ${result.error}`);
                await this.sendTelegramAlert(`Failed to buy ${tokenSymbol}: ${result.error}`);
            }
        }
        catch (error) {
            logger.error(`Error executing buy for ${tokenSymbol}: ${error}`);
        }
    }
    async monitorPositions() {
        if (this.positions.size === 0)
            return;
        for (const [tokenAddress, position] of this.positions.entries()) {
            try {
                // Get current price
                const currentPrice = await this.priceOracle.getPrice(this.config.multiToken.baseCurrency, tokenAddress, 3000);
                if (!currentPrice || currentPrice === 0)
                    continue;
                // Update highest price for trailing stop
                if (currentPrice > position.highestPrice) {
                    position.highestPrice = currentPrice;
                    this.positions.set(tokenAddress, position);
                    this.riskManager.updateHighestPrice(`${this.config.multiToken.baseCurrency}-${tokenAddress}`, currentPrice);
                }
                // Check for exit conditions
                const pnlPercent = ((currentPrice - position.entryPrice) / position.entryPrice) * 100;
                const exitSignal = await this.riskManager.shouldExitPosition(this.config.multiToken.baseCurrency, tokenAddress, currentPrice);
                if (exitSignal.shouldExit) {
                    await this.executeExit(tokenAddress, position, exitSignal.reason, currentPrice, pnlPercent);
                }
            }
            catch (error) {
                logger.error(`Error monitoring position ${position.tokenSymbol}: ${error}`);
            }
        }
    }
    async executeExit(tokenAddress, position, reason, currentPrice, pnlPercent) {
        try {
            logger.info(`Closing position for ${position.tokenSymbol}: ${reason}`);
            // Execute sell order
            const result = await this.tradeExecutor.executeSell({
                tokenIn: tokenAddress,
                tokenOut: this.config.multiToken.baseCurrency,
                amountIn: position.amount,
                slippage: this.config.slippage,
                gasLimit: this.config.gasLimit
            });
            if (result.success && result.txHash) {
                // Remove position
                this.positions.delete(tokenAddress);
                // Reset risk management
                this.riskManager.resetHighestPrice(`${this.config.multiToken.baseCurrency}-${tokenAddress}`);
                await this.sendTelegramTradeNotification('SELL', position.tokenSymbol, position.amount, currentPrice, result.txHash);
                await this.sendTelegramMessage(`📊 *Portfolio Update*\n\n` +
                    `Active Positions: ${this.positions.size}/${this.config.multiToken.maxActiveTokens}\n` +
                    `Available Slots: ${this.config.multiToken.maxActiveTokens - this.positions.size}\n` +
                    `P&L: ${formatPercentage(pnlPercent)}`);
                logger.info(`✅ Closed ${position.tokenSymbol} with ${formatPercentage(pnlPercent)} P&L`);
            }
            else {
                logger.error(`Failed to close ${position.tokenSymbol}: ${result.error}`);
                await this.sendTelegramAlert(`Failed to close ${position.tokenSymbol}: ${result.error}`);
            }
        }
        catch (error) {
            logger.error(`Error executing exit for ${position.tokenSymbol}: ${error}`);
        }
    }
    setupTelegramCallbacks() {
        if (!this.telegramBot)
            return;
        this.telegramBot.onMessage('start', async () => {
            const balance = await this.wallet.getBalance();
            return `🤖 *Enterprise Trading Bot*\n\n` +
                `💰 Balance: ${formatEth(balance)} BNB\n` +
                `📊 Active Positions: ${this.positions.size}/${this.config.multiToken.maxActiveTokens}\n` +
                `🔄 Trading: ${this.isTrading ? 'ON' : 'OFF'}\n` +
                `🔍 Scanning: ${this.isScanning ? 'ON' : 'OFF'}\n` +
                `⚙️ Mode: Multi-Token Enterprise\n\n` +
                `Commands:\n` +
                `/status - Bot status\n` +
                `/positions - View positions\n` +
                `/balance - Wallet balance\n` +
                `/start_trading - Start trading\n` +
                `/stop_trading - Stop trading\n` +
                `/start_scanning - Start scanning\n` +
                `/emergency_stop - Emergency stop`;
        });
        this.telegramBot.onMessage('status', async () => {
            const balance = await this.wallet.getBalance();
            return `📊 *Bot Status*\n\n` +
                `💰 Balance: ${formatEth(balance)} BNB\n` +
                `📈 Active Positions: ${this.positions.size}\n` +
                `🎯 Max Positions: ${this.config.multiToken.maxActiveTokens}\n` +
                `🔄 Auto Trading: ${this.config.enterprise.autoTrade ? 'ON' : 'OFF'}\n` +
                `🔍 Auto Scanning: ${this.config.enterprise.autoScan ? 'ON' : 'OFF'}\n` +
                `⚡ Signal Threshold: ${this.config.trading.minSignalStrength}%\n` +
                `🛡️ Safety Score: ${this.config.enterprise.minSafetyScore}%`;
        });
        this.telegramBot.onMessage('positions', async () => {
            if (this.positions.size === 0) {
                return '📊 No active positions';
            }
            let message = `📊 *Active Positions (${this.positions.size})*\n\n`;
            for (const [address, position] of this.positions.entries()) {
                const currentPrice = await this.priceOracle.getPrice(this.config.multiToken.baseCurrency, address, 3000) || 0;
                const pnl = ((currentPrice - position.entryPrice) / position.entryPrice) * 100;
                const emoji = pnl >= 0 ? '🟢' : '🔴';
                message += `${emoji} *${position.tokenSymbol}*\n`;
                message += `Entry: $${formatNumber(position.entryPrice)}\n`;
                message += `Current: $${formatNumber(currentPrice)}\n`;
                message += `P&L: ${formatPercentage(pnl)}\n\n`;
            }
            return message;
        });
        this.telegramBot.onMessage('balance', async () => {
            const balance = await this.wallet.getBalance();
            const usdValue = await this.priceOracle.getPrice(this.config.multiToken.baseCurrency, this.config.multiToken.stablecoin, 500) || 0;
            return `💰 *Wallet Balance*\n\n` +
                `BNB: ${formatEth(balance)}\n` +
                `USD Value: $${formatNumber(balance * usdValue)}`;
        });
        this.telegramBot.onMessage('start_trading', async () => {
            await this.startTrading();
            return '🚀 Enterprise trading started!';
        });
        this.telegramBot.onMessage('stop_trading', async () => {
            await this.stopTrading();
            return '🛑 Trading stopped!';
        });
        this.telegramBot.onMessage('start_scanning', async () => {
            await this.startScanning();
            return '🔍 Chain scanning started!';
        });
        this.telegramBot.onMessage('emergency_stop', async () => {
            await this.emergencyStop();
            return '🚨 EMERGENCY STOP ACTIVATED!';
        });
    }
    async startTrading() {
        if (this.isTrading) {
            logger.warn('Trading already started');
            return;
        }
        this.isTrading = true;
        // Start position monitoring
        this.monitorInterval = setInterval(async () => {
            await this.monitorPositions();
        }, this.config.trading.checkIntervalSeconds * 1000);
        await this.sendTelegramMessage('🚀 *Enterprise Trading Started*\n\nMonitoring positions every 30 seconds');
        logger.info('🚀 Enterprise trading started');
    }
    async stopTrading() {
        if (!this.isTrading) {
            logger.warn('Trading not running');
            return;
        }
        this.isTrading = false;
        if (this.monitorInterval) {
            clearInterval(this.monitorInterval);
            this.monitorInterval = null;
        }
        await this.sendTelegramMessage('� *Trading Stopped*');
        logger.info('🛑 Trading stopped');
    }
    async startScanning() {
        if (this.isScanning) {
            logger.warn('Scanning already started');
            return;
        }
        this.isScanning = true;
        await this.chainScanner.start();
        await this.sendTelegramMessage('🔍 *Chain Scanner Started*\n\nMonitoring for new tokens...');
        logger.info('🔍 Chain scanning started');
    }
    async start() {
        try {
            logger.info('🚀 Starting Enterprise Trading Bot...');
            // Start Telegram bot if available
            if (this.telegramBot) {
                await this.telegramBot.start();
            }
            await this.sendTelegramMessage(`🚀 *Enterprise Trading Bot Started*\n\n` +
                `✅ Multi-token trading enabled\n` +
                `✅ AI-powered analysis\n` +
                `✅ Dynamic risk scaling\n` +
                `✅ Multi-timeframe analysis\n` +
                `✅ Advanced grid trading\n` +
                `✅ Smart order management\n` +
                `✅ MEV protection\n` +
                `✅ Honeypot detection\n\n` +
                `Ready for automated trading!`);
            // Start auto-trading if enabled
            if (this.config.enterprise.autoTrade) {
                await this.startTrading();
            }
            // Start auto-scanning if enabled
            if (this.config.enterprise.autoScan) {
                await this.startScanning();
            }
            logger.info('✅ Enterprise Trading Bot started successfully');
        }
        catch (error) {
            logger.error(`Failed to start bot: ${error}`);
            throw error;
        }
    }
    async emergencyStop() {
        logger.warn('� EMERGENCY STOP ACTIVATED');
        await this.stopTrading();
        this.isScanning = false;
        if (this.scanInterval) {
            clearInterval(this.scanInterval);
            this.scanInterval = null;
        }
        logger.warn('🚨 All trading stopped');
    }
    async stop() {
        logger.info('Stopping Enterprise Trading Bot...');
        await this.stopTrading();
        this.isScanning = false;
        if (this.telegramBot) {
            await this.telegramBot.stop();
        }
        logger.info('Enterprise Trading Bot stopped');
    }
}
// Main execution
async function main() {
    try {
        const bot = new EnterpriseTradingBot();
        await bot.start();
        // Handle graceful shutdown
        process.on('SIGINT', async () => {
            logger.info('Received SIGINT, shutting down gracefully...');
            await bot.stop();
            process.exit(0);
        });
        process.on('SIGTERM', async () => {
            logger.info('Received SIGTERM, shutting down gracefully...');
            await bot.stop();
            process.exit(0);
        });
    }
    catch (error) {
        logger.error(`Fatal error: ${error}`);
        process.exit(1);
    }
}
main().catch(console.error);
//# sourceMappingURL=index_old_broken.js.map