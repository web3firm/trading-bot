import dotenv from 'dotenv';
import { WalletManager } from './core/WalletManager.js';
import { PriceOracle } from './core/PriceOracle.js';
import { TradeExecutor } from './core/TradeExecutor.js';
import { RiskManager } from './core/RiskManager.js';
import { TelegramBot } from './tg/TelegramBot.js';
import { logger } from './utils/logger.js';
import { formatNumber, shortenAddress } from './utils/formatter.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config();
class SimpleTradingBot {
    wallet;
    priceOracle;
    tradeExecutor;
    riskManager;
    telegramBot;
    config;
    isTrading = false;
    positions = new Map();
    monitorInterval = null;
    constructor() {
        logger.info('🚀 Initializing Trading Bot...');
        // Load configuration
        this.config = this.loadConfig();
        // Initialize core components
        this.wallet = new WalletManager(process.env.RPC_URL, process.env.PRIVATE_KEY);
        logger.info(`Wallet initialized: ${this.wallet.getAddress()}`);
        this.priceOracle = new PriceOracle(this.wallet.getProvider());
        this.tradeExecutor = new TradeExecutor(this.wallet, this.priceOracle, process.env.PANCAKESWAP_V3_SMART_ROUTER);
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
        this.initializeTelegram();
        logger.info(`✅ Trading Bot initialized with ${this.config.multiToken.maxActiveTokens} max positions`);
    }
    loadConfig() {
        const configPath = path.join(__dirname, '../config/config.json');
        const configData = fs.readFileSync(configPath, 'utf-8');
        return JSON.parse(configData);
    }
    initializeTelegram() {
        if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
            this.telegramBot = new TelegramBot({
                token: process.env.TELEGRAM_BOT_TOKEN,
                adminId: parseInt(process.env.TELEGRAM_CHAT_ID),
            });
            logger.info('✅ Telegram bot initialized');
        }
        else {
            logger.info('⚠️ Telegram bot disabled - no token provided');
        }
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
    async monitorPrices() {
        try {
            // Get current BNB/USDT price
            const bnbPrice = await this.priceOracle.getPrice(this.config.multiToken.baseCurrency, this.config.multiToken.stablecoin);
            if (bnbPrice) {
                logger.info(`Current BNB price: $${formatNumber(bnbPrice)}`);
                // Simple monitoring - would add trading logic here
                if (this.positions.size < this.config.multiToken.maxActiveTokens) {
                    logger.info('Ready for new positions...');
                }
            }
        }
        catch (error) {
            logger.error(`Error monitoring prices: ${error}`);
        }
    }
    async startTrading() {
        if (this.isTrading) {
            logger.warn('Trading already started');
            return;
        }
        this.isTrading = true;
        // Start price monitoring
        this.monitorInterval = setInterval(async () => {
            await this.monitorPrices();
        }, this.config.trading.checkIntervalSeconds * 1000);
        await this.sendTelegramMessage('🚀 *Trading Started*\n\nMonitoring markets...');
        logger.info('🚀 Trading started');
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
        await this.sendTelegramMessage('🛑 *Trading Stopped*');
        logger.info('🛑 Trading stopped');
    }
    async start() {
        try {
            logger.info('🚀 Starting Trading Bot...');
            // Start Telegram bot if available
            if (this.telegramBot) {
                await this.telegramBot.start();
            }
            await this.sendTelegramMessage(`🚀 *Trading Bot Started*\n\n` +
                `✅ Multi-token trading enabled\n` +
                `✅ Risk management active\n` +
                `✅ Price monitoring\n\n` +
                `Wallet: ${shortenAddress(this.wallet.getAddress())}\n` +
                `Network: BSC Mainnet\n\n` +
                `Ready for automated trading!`);
            // Start auto-trading if enabled
            if (this.config.enterprise.autoTrade) {
                await this.startTrading();
            }
            logger.info('✅ Trading Bot started successfully');
            // Test price oracle
            const price = await this.priceOracle.getPrice(this.config.multiToken.baseCurrency, this.config.multiToken.stablecoin);
            if (price) {
                logger.info(`✅ Price oracle working - BNB: $${formatNumber(price)}`);
                await this.sendTelegramMessage(`💰 Current BNB Price: $${formatNumber(price)}`);
            }
        }
        catch (error) {
            logger.error(`Failed to start bot: ${error}`);
            throw error;
        }
    }
    async stop() {
        logger.info('Stopping Trading Bot...');
        await this.stopTrading();
        if (this.telegramBot) {
            await this.telegramBot.stop();
        }
        logger.info('Trading Bot stopped');
    }
}
// Main execution
async function main() {
    try {
        const bot = new SimpleTradingBot();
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
//# sourceMappingURL=index_simple.js.map