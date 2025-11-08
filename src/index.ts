import dotenv from 'dotenv';
import { WalletManager } from './core/WalletManager.js';
import { PriceOracle } from './core/PriceOracle.js';
import { TradeExecutor, TradeParams } from './core/TradeExecutor.js';
import { RiskManager, RiskLimits } from './core/RiskManager.js';
import { ContractScanner } from './core/ContractScanner.js';
import { ChainScanner, NewToken } from './core/ChainScanner.js';
import { DexScreenerScanner, DexScreenerFilters } from './core/DexScreenerScanner.js';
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

interface Config {
  defaultChain: string;
  tradingMode: string;
  slippage: number;
  tradeAmountBNB: number;
  gasLimit: number;
  multiToken: {
    enabled: boolean;
    baseCurrency: string;
    stablecoin: string;
    maxActiveTokens: number;
    minLiquidityUSD: number;
    maxMarketCapUSD: number;
    excludeTokens: string[];
    preferredTokens: string[];
  };
  riskManagement: {
    maxTradeSize: number;
    maxDailyLoss: number;
    maxDrawdown: number;
    minBalanceReserve: number;
    stopLossPercentage: number;
    takeProfitPercentage: number;
    maxPositions: number;
    positionSizing: string;
  };
  strategies: {
    rsi: { enabled: boolean; period: number; oversold: number; overbought: number; };
    macd: { enabled: boolean; fastPeriod: number; slowPeriod: number; signalPeriod: number; };
    bollingerBands: { enabled: boolean; period: number; stdDevMultiplier: number; };
    ai: { enabled: boolean; serverUrl: string; };
  };
  trading: {
    checkIntervalSeconds: number;
    minSignalStrength: number;
    enableAutoTrading: boolean;
    scanForNewTokens: boolean;
    scanIntervalMinutes: number;
  };
  enterprise: {
    autoScan: boolean;
    minSafetyScore: number;
    maxBuyTax: number;
    maxSellTax: number;
    minLiquidityBNB: number;
    autoTrade: boolean;
    honeypotCheck: boolean;
    contractVerification: boolean;
  };
}

interface Position {
  tokenAddress: string;
  tokenSymbol: string;
  entryPrice: number;
  amount: string;
  entryTime: number;
  highestPrice: number;
}

class EnterpriseTradingBot {
  private wallet!: WalletManager;
  private priceOracle!: PriceOracle;
  private tradeExecutor!: TradeExecutor;
  private riskManager!: RiskManager;
  private contractScanner!: ContractScanner;
  private chainScanner!: ChainScanner;
  private dexScreenerScanner!: DexScreenerScanner;
  private enterpriseStrategy!: EnterpriseStrategy;
  private aiStrategy!: AIHybridStrategy;
  private riskScaler!: DynamicRiskScaler;
  private timeframeAnalyzer!: MultiTimeframeAnalyzer;
  private gridTrader!: AdvancedGridTrader;
  private orderManager!: SmartOrderManager;
  private telegramBot?: TelegramBot;
  private config!: Config;
  private isTrading: boolean = false;
  private isScanning: boolean = false;
  private positions: Map<string, Position> = new Map();
  private monitorInterval: NodeJS.Timeout | null = null;

  constructor() {
    logger.info('🚀 Initializing Enterprise Trading Bot...');
    
    // Load configuration
    this.config = this.loadConfig();

    // Initialize core components
    this.initializeCore();
    this.initializeStrategies();
    this.initializeTelegram();

    logger.info(`✅ Enterprise Trading Bot initialized with ${this.config.multiToken.maxActiveTokens} max positions`);
  }

  private loadConfig(): Config {
    const configPath = path.join(__dirname, '../config/config.json');
    const configData = fs.readFileSync(configPath, 'utf-8');
    return JSON.parse(configData);
  }

  private initializeCore(): void {
    // Initialize wallet
    this.wallet = new WalletManager(
      process.env.RPC_URL!,
      process.env.PRIVATE_KEY!
    );
    logger.info(`Wallet initialized: ${this.wallet.getAddress()}`);

    // Initialize price oracle
    this.priceOracle = new PriceOracle(this.wallet.getProvider());

    // Initialize trade executor
    this.tradeExecutor = new TradeExecutor(
      this.wallet,
      this.priceOracle,
      process.env.PANCAKESWAP_V3_SMART_ROUTER!
    );

    // Initialize risk manager with enterprise settings
    const riskLimits: RiskLimits = {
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
    
    // Initialize DexScreener scanner (primary token finder)
    this.dexScreenerScanner = new DexScreenerScanner();
  }

  private initializeStrategies(): void {
    // Initialize all advanced strategies
    this.enterpriseStrategy = new EnterpriseStrategy(
      this.priceOracle,
      this.contractScanner,
      this.config.enterprise.minSafetyScore,
      this.config.enterprise.maxBuyTax,
      this.config.enterprise.maxSellTax
    );

    this.aiStrategy = new AIHybridStrategy(this.priceOracle, this.config.strategies.ai.serverUrl);
    this.riskScaler = new DynamicRiskScaler(this.priceOracle);
    this.timeframeAnalyzer = new MultiTimeframeAnalyzer(this.priceOracle);
    
    // Initialize grid trader with proper parameters
    this.gridTrader = new AdvancedGridTrader(
      this.tradeExecutor,
      this.priceOracle,
      this.riskManager,
      {
        basePrice: 0,
        gridSpacing: 0.02,
        numLevels: 10,
        totalCapital: this.config.tradeAmountBNB,
        minSpread: 0.005,
        maxPrice: 0,
        minPrice: 0,
        rebalanceThreshold: 0.1
      }
    );
    
    // Initialize order manager with proper parameters
    this.orderManager = new SmartOrderManager(
      this.tradeExecutor,
      this.priceOracle,
      this.riskManager
    );

    logger.info('✅ All trading strategies initialized');
  }

  private initializeTelegram(): void {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    
    // Validate token format (should be longer than 30 chars and contain a colon)
    if (token && chatId && token.length > 30 && token.includes(':')) {
      try {
        this.telegramBot = new TelegramBot({
          token: token,
          adminId: parseInt(chatId),
        });
        this.setupTelegramCallbacks();
        logger.info('✅ Telegram bot initialized');
      } catch (error) {
        logger.warn(`⚠️ Failed to initialize Telegram bot: ${error}`);
        logger.info('⚠️ Telegram bot disabled - initialization failed');
      }
    } else {
      if (token && token.length > 0) {
        logger.warn('⚠️ Invalid Telegram bot token format - must be a valid bot token');
      }
      logger.info('⚠️ Telegram bot disabled - no valid token provided');
    }
  }

  private async sendTelegramMessage(message: string): Promise<void> {
    if (this.telegramBot) {
      try {
        await this.telegramBot.sendMessage(message);
      } catch (error) {
        logger.error(`Failed to send Telegram message: ${error}`);
      }
    }
  }

  private async analyzeNewToken(token: NewToken, dexData?: any): Promise<void> {
    try {
      const source = dexData ? '🔥 DexScreener' : '⛓️ Chain';
      const extraInfo = dexData ? 
        `\n5m Change: ${dexData.priceChange?.m5?.toFixed(2) || 0}%\n` +
        `Volume 24h: $${(dexData.volume?.h24 || 0).toLocaleString()}\n` +
        `Buys (5m): ${dexData.txns?.m5?.buys || 0}` : '';
      
      logger.info(`🔍 Analyzing token from ${source}: ${token.symbol} (${shortenAddress(token.address)})`);
      
      await this.sendTelegramMessage(
        `🆕 *New Token Detected* (${source})\n\n` +
        `Name: ${token.name}\n` +
        `Symbol: ${token.symbol}\n` +
        `Address: \`${token.address}\`\n` +
        `Liquidity: ${token.liquidityBNB} BNB${extraInfo}\n\n` +
        `Analyzing...`
      );

      // Basic safety check using quickSafetyCheck
      const isSafe = await this.contractScanner.quickSafetyCheck(token.address);
      if (!isSafe) {
        logger.warn(`Token ${token.symbol} failed safety check`);
        await this.sendTelegramMessage(`❌ ${token.symbol} - Failed safety check`);
        return;
      }

      // Multi-strategy analysis
      const signal = await this.enterpriseStrategy.analyze(this.config.multiToken.baseCurrency, token.address);
      
      // If from DexScreener with good momentum, boost signal
      let adjustedStrength = signal.strength;
      if (dexData && dexData.priceChange?.m5 > 10) {
        adjustedStrength += 10; // Boost for momentum
        logger.info(`Signal boosted by DexScreener momentum: ${signal.strength} -> ${adjustedStrength}`);
      }
      
      if (signal.action === 'BUY' && adjustedStrength >= this.config.trading.minSignalStrength) {
        await this.sendTelegramMessage(
          `✅ *${token.symbol} - BUY Signal*\n\n` +
          `Signal Strength: ${Math.round(adjustedStrength)}/100\n` +
          `Risk Level: ${signal.riskLevel}\n\n` +
          `Attempting purchase...`
        );

        await this.executeBuy(token.address, token.symbol, adjustedStrength);
      } else {
        await this.sendTelegramMessage(
          `⏭️ *${token.symbol} - Skip*\n\n` +
          `Signal: ${signal.action} (${Math.round(adjustedStrength)}/100)\n` +
          `Risk: ${signal.riskLevel}`
        );
      }
    } catch (error) {
      logger.error(`Error analyzing token ${token.symbol}: ${error}`);
    }
  }

  private async executeBuy(tokenAddress: string, tokenSymbol: string, signalStrength: number): Promise<void> {
    try {
      // Check basic conditions
      if (this.positions.size >= this.config.multiToken.maxActiveTokens) {
        logger.warn(`Max positions reached: ${this.positions.size}/${this.config.multiToken.maxActiveTokens}`);
        await this.sendTelegramMessage('❌ Max positions reached');
        return;
      }

      // Calculate position size based on signal strength
      const adjustedAmount = await this.riskScaler.calculatePositionSize(
        this.config.multiToken.baseCurrency,
        tokenAddress,
        signalStrength,
        this.config.tradeAmountBNB
      );

      // Execute buy order using executeTrade method
      const tradeParams: TradeParams = {
        tokenIn: this.config.multiToken.baseCurrency,
        tokenOut: tokenAddress,
        amountIn: adjustedAmount.toString(),
        slippage: this.config.slippage,
        gasLimit: this.config.gasLimit
      };
      
      const result = await this.tradeExecutor.executeTrade(tradeParams);

      if (result.success && result.txHash) {
        const entryPrice = await this.priceOracle.getPrice(
          this.config.multiToken.baseCurrency,
          tokenAddress,
          adjustedAmount.toString()
        );

        // Store position
        this.positions.set(tokenAddress, {
          tokenAddress,
          tokenSymbol,
          entryPrice: entryPrice || 0,
          amount: adjustedAmount.toString(),
          entryTime: Date.now(),
          highestPrice: entryPrice || 0
        });

        await this.sendTelegramMessage(
          `🟢 *BUY EXECUTED*\n\n` +
          `Token: ${tokenSymbol}\n` +
          `Amount: ${formatNumber(adjustedAmount)} BNB\n` +
          `Price: $${formatNumber(entryPrice || 0)}\n` +
          `Signal Strength: ${signalStrength}%\n` +
          `TX: \`${result.txHash}\``
        );

        logger.info(`✅ Bought ${tokenSymbol} for ${adjustedAmount} BNB`);
      } else {
        logger.error(`Failed to buy ${tokenSymbol}: ${result.error}`);
        await this.sendTelegramMessage(`❌ Failed to buy ${tokenSymbol}: ${result.error}`);
      }
    } catch (error) {
      logger.error(`Error executing buy for ${tokenSymbol}: ${error}`);
    }
  }

  private async monitorPositions(): Promise<void> {
    if (this.positions.size === 0) return;

    for (const [tokenAddress, position] of this.positions.entries()) {
      try {
        // Get current price
        const currentPrice = await this.priceOracle.getPrice(
          this.config.multiToken.baseCurrency,
          tokenAddress,
          position.amount
        );

        if (!currentPrice || currentPrice === 0) continue;

        // Update highest price for trailing stop
        if (currentPrice > position.highestPrice) {
          position.highestPrice = currentPrice;
          this.positions.set(tokenAddress, position);
        }

        // Check for exit conditions
        const pnlPercent = ((currentPrice - position.entryPrice) / position.entryPrice) * 100;
        
        // Simple exit logic
        const shouldExit = pnlPercent <= -this.config.riskManagement.stopLossPercentage || 
                          pnlPercent >= this.config.riskManagement.takeProfitPercentage;

        if (shouldExit) {
          const reason = pnlPercent <= -this.config.riskManagement.stopLossPercentage ? 'Stop Loss' : 'Take Profit';
          await this.executeExit(tokenAddress, position, reason, currentPrice, pnlPercent);
        }
      } catch (error) {
        logger.error(`Error monitoring position ${position.tokenSymbol}: ${error}`);
      }
    }
  }

  private async executeExit(
    tokenAddress: string, 
    position: Position, 
    reason: string, 
    currentPrice: number, 
    pnlPercent: number
  ): Promise<void> {
    try {
      logger.info(`Closing position for ${position.tokenSymbol}: ${reason}`);

      // Execute sell order
      const tradeParams: TradeParams = {
        tokenIn: tokenAddress,
        tokenOut: this.config.multiToken.baseCurrency,
        amountIn: position.amount,
        slippage: this.config.slippage,
        gasLimit: this.config.gasLimit
      };
      
      const result = await this.tradeExecutor.executeTrade(tradeParams);

      if (result.success && result.txHash) {
        // Remove position
        this.positions.delete(tokenAddress);

        const pnlEmoji = pnlPercent >= 0 ? '🟢' : '🔴';
        
        await this.sendTelegramMessage(
          `${pnlEmoji} *POSITION CLOSED*\n\n` +
          `Token: ${position.tokenSymbol}\n` +
          `Reason: ${reason}\n` +
          `Entry: $${formatNumber(position.entryPrice)}\n` +
          `Exit: $${formatNumber(currentPrice)}\n` +
          `P&L: ${formatPercentage(pnlPercent)}\n` +
          `TX: \`${result.txHash}\``
        );

        logger.info(`✅ Closed ${position.tokenSymbol} with ${formatPercentage(pnlPercent)} P&L`);
      } else {
        logger.error(`Failed to close ${position.tokenSymbol}: ${result.error}`);
        await this.sendTelegramMessage(`❌ Failed to close ${position.tokenSymbol}: ${result.error}`);
      }
    } catch (error) {
      logger.error(`Error executing exit for ${position.tokenSymbol}: ${error}`);
    }
  }

  private setupTelegramCallbacks(): void {
    if (!this.telegramBot) return;
    
    // Register callback functions for Telegram commands
    this.telegramBot.registerCallback('getStatus', async () => {
      const balance = await this.wallet.getBalance();
      const balanceNum = typeof balance === 'bigint' ? Number(balance) / 1e18 : Number(balance);
      
      return `📊 *Bot Status*\n\n` +
        `💰 Balance: ${balanceNum.toFixed(4)} BNB\n` +
        `📈 Active Positions: ${this.positions.size}\n` +
        `🎯 Max Positions: ${this.config.multiToken.maxActiveTokens}\n` +
        `🔄 Trading: ${this.isTrading ? 'ON ✅' : 'OFF ⏸️'}\n` +
        `🔍 Scanning: ${this.isScanning ? 'ON ✅' : 'OFF ⏸️'}\n` +
        `⚡ Signal Threshold: ${this.config.trading.minSignalStrength}%\n` +
        `🛡️ Safety Score: ${this.config.enterprise.minSafetyScore}%`;
    });

    this.telegramBot.registerCallback('startTrading', async () => {
      if (this.isTrading) return false;
      await this.startTrading();
      return true;
    });

    this.telegramBot.registerCallback('stopTrading', async () => {
      if (!this.isTrading) return false;
      await this.stopTrading();
      return true;
    });

    this.telegramBot.registerCallback('getBalance', async () => {
      const balance = await this.wallet.getBalance();
      const balanceNum = typeof balance === 'bigint' ? Number(balance) / 1e18 : Number(balance);
      const usdValue = await this.priceOracle.getPrice(
        this.config.multiToken.baseCurrency, 
        this.config.multiToken.stablecoin, 
        '1'
      ) || 0;
      
      const usdVal = balanceNum * usdValue;
      return `💰 *Wallet Balance*\n\n` +
        `BNB: ${balanceNum.toFixed(4)}\n` +
        `USD Value: $${usdVal.toFixed(2)}`;
    });

    this.telegramBot.registerCallback('getStats', async () => {
      if (this.positions.size === 0) {
        return '📊 *Trading Stats*\n\nNo active positions';
      }

      let totalPnL = 0;
      for (const [address, position] of this.positions.entries()) {
        const currentPrice = await this.priceOracle.getPrice(
          this.config.multiToken.baseCurrency,
          address,
          position.amount
        ) || 0;
        const pnl = ((currentPrice - position.entryPrice) / position.entryPrice) * 100;
        totalPnL += pnl;
      }

      const avgPnL = totalPnL / this.positions.size;
      const emoji = avgPnL >= 0 ? '🟢' : '🔴';

      return `📊 *Trading Stats*\n\n` +
        `Active Positions: ${this.positions.size}\n` +
        `${emoji} Avg P&L: ${formatPercentage(avgPnL)}\n` +
        `🎯 Max Positions: ${this.config.multiToken.maxActiveTokens}`;
    });

    this.telegramBot.registerCallback('getConfig', async () => {
      return `⚙️ *Bot Configuration*\n\n` +
        `*Risk Management:*\n` +
        `Stop Loss: ${this.config.riskManagement.stopLossPercentage}%\n` +
        `Take Profit: ${this.config.riskManagement.takeProfitPercentage}%\n` +
        `Max Positions: ${this.config.riskManagement.maxPositions}\n\n` +
        `*Enterprise Settings:*\n` +
        `Min Safety Score: ${this.config.enterprise.minSafetyScore}%\n` +
        `Max Buy Tax: ${this.config.enterprise.maxBuyTax}%\n` +
        `Max Sell Tax: ${this.config.enterprise.maxSellTax}%\n` +
        `Auto Trade: ${this.config.enterprise.autoTrade ? 'ON' : 'OFF'}\n` +
        `Auto Scan: ${this.config.enterprise.autoScan ? 'ON' : 'OFF'}`;
    });

    this.telegramBot.registerCallback('startScanning', async () => {
      if (!this.isScanning) {
        await this.startScanning();
        return true;
      }
      return false;
    });

    this.telegramBot.registerCallback('stopScanning', async () => {
      if (this.isScanning) {
        await this.stopScanning();
        return true;
      }
      return false;
    });

    this.telegramBot.registerCallback('getScanStatus', async () => {
      const dexStatus = this.dexScreenerScanner.getStatus();
      return `🔍 *Scanner Status*\n\n` +
        `Chain Scanner: ${this.isScanning ? '🟢 Active' : '🔴 Stopped'}\n` +
        `DexScreener: ${dexStatus.isScanning ? '🟢 Active' : '🔴 Stopped'}\n` +
        `Tokens Seen: ${dexStatus.seenCount}\n` +
        `Active Positions: ${this.positions.size}/${this.config.multiToken.maxActiveTokens}`;
    });

    logger.info('✅ Telegram callbacks configured');
  }

  async startTrading(): Promise<void> {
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

  async stopTrading(): Promise<void> {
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

  async startScanning(): Promise<void> {
    if (this.isScanning) {
      logger.warn('Scanning already started');
      return;
    }

    this.isScanning = true;
    
    // Setup DexScreener scanner callback (PRIMARY)
    this.dexScreenerScanner.registerCallback('onNewToken', async (token: NewToken, dexData: any) => {
      await this.analyzeNewToken(token, dexData);
    });
    
    // Setup chain scanner callback (BACKUP)
    this.chainScanner.registerCallback('onNewToken', async (token: NewToken) => {
      await this.analyzeNewToken(token);
    });
    
    // Start DexScreener scanner with VERY relaxed filters for testing
    const filters: DexScreenerFilters = {
      minLiquidityUSD: 100,           // Just $100 (very low for testing)
      minVolume24h: 100,              // Just $100
      minPriceChange5m: -100,         // Allow any drop
      maxPriceChange5m: 10000,        // Allow any pump
      minBuys5m: 0,                   // No minimum buys
      minMarketCap: 0,                 // No minimum
      maxMarketCap: 100000000,        // $100M max
      excludeTokens: this.config.multiToken.excludeTokens,
    };
    
    await this.dexScreenerScanner.startScanning(filters);
    
    // Also start chain scanner as backup
    await this.chainScanner.startScanning();
    
    await this.sendTelegramMessage(
      '� *Token Scanners Started*\n\n' +
      '✅ DexScreener: Monitoring trending tokens\n' +
      '✅ Chain Scanner: Monitoring new pairs\n\n' +
      `Filters:\n` +
      `• Min Liquidity: $${filters.minLiquidityUSD?.toLocaleString()}\n` +
      `• Min Volume 24h: $${filters.minVolume24h?.toLocaleString()}\n` +
      `• Price Change: ${filters.minPriceChange5m}% to ${filters.maxPriceChange5m}%`
    );
    
    logger.info('🔥 Multi-scanner started - DexScreener + ChainScanner active');
  }

  async stopScanning(): Promise<void> {
    if (!this.isScanning) {
      logger.warn('Scanning not active');
      return;
    }

    this.isScanning = false;
    
    // Stop both scanners
    this.dexScreenerScanner.stopScanning();
    this.chainScanner.stopScanning();
    
    await this.sendTelegramMessage('🛑 *Scanners Stopped*\n\nNo longer monitoring for new tokens');
    logger.info('🛑 Scanners stopped');
  }

  async start(): Promise<void> {
    try {
      logger.info('🚀 Starting Enterprise Trading Bot...');

      // Start Telegram bot if available
      if (this.telegramBot) {
        try {
          await this.telegramBot.start();
          logger.info('✅ Telegram bot service started');
        } catch (error) {
          logger.warn(`⚠️ Failed to start Telegram bot: ${error}`);
          logger.warn('⚠️ Continuing without Telegram notifications...');
          this.telegramBot = undefined; // Disable telegram for this session
        }
      } else {
        logger.info('📱 Telegram bot not configured, skipping...');
      }

      logger.info('📨 Sending startup notification...');
      await this.sendTelegramMessage(
        `🚀 *Enterprise Trading Bot Started*\n\n` +
        `✅ Multi-token trading enabled\n` +
        `✅ AI-powered analysis\n` +
        `✅ Dynamic risk scaling\n` +
        `✅ Multi-timeframe analysis\n` +
        `✅ Advanced grid trading\n` +
        `✅ Smart order management\n` +
        `✅ MEV protection\n` +
        `✅ Honeypot detection\n\n` +
        `Ready for automated trading!`
      );

      // Start auto-trading if enabled
      if (this.config.enterprise.autoTrade) {
        await this.startTrading();
      }

      // Start auto-scanning if enabled
      if (this.config.enterprise.autoScan) {
        await this.startScanning();
      }

      logger.info('✅ Enterprise Trading Bot started successfully');
    } catch (error) {
      logger.error(`Failed to start bot: ${error}`);
      throw error;
    }
  }

  async emergencyStop(): Promise<void> {
    logger.warn('🚨 EMERGENCY STOP ACTIVATED');
    
    await this.stopTrading();
    this.isScanning = false;
    
    logger.warn('🚨 All trading stopped');
  }

  async stop(): Promise<void> {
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

  } catch (error) {
    logger.error(`Fatal error: ${error}`);
    process.exit(1);
  }
}

main().catch(console.error);
