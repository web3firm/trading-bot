import { Telegraf, Context } from 'telegraf';
import { logger } from '../utils/logger.js';
import { formatNumber, formatPercentage, formatEth, shortenAddress } from '../utils/formatter.js';

export interface BotConfig {
  token: string;
  adminId: number;
}

export class TelegramBot {
  private bot: Telegraf;
  private adminId: number;
  private isRunning: boolean = false;
  private callbacks: Map<string, Function> = new Map();

  constructor(config: BotConfig) {
    this.bot = new Telegraf(config.token);
    this.adminId = config.adminId;
    this.setupCommands();
  }

  private setupCommands(): void {
    // Start command
    this.bot.command('start', (ctx) => this.handleStart(ctx));
    
    // Help command
    this.bot.command('help', (ctx) => this.handleHelp(ctx));
    
    // Status command
    this.bot.command('status', (ctx) => this.handleStatus(ctx));
    
    // Start trading
    this.bot.command('starttrading', (ctx) => this.handleStartTrading(ctx));
    
    // Stop trading
    this.bot.command('stoptrading', (ctx) => this.handleStopTrading(ctx));
    
    // Get balance
    this.bot.command('balance', (ctx) => this.handleBalance(ctx));
    
    // Get stats
    this.bot.command('stats', (ctx) => this.handleStats(ctx));
    
    // Get config
    this.bot.command('config', (ctx) => this.handleConfig(ctx));
    
    // Set risk limits
    this.bot.command('setrisk', (ctx) => this.handleSetRisk(ctx));
    
    // Manual buy
    this.bot.command('buy', (ctx) => this.handleBuy(ctx));
    
    // Manual sell
    this.bot.command('sell', (ctx) => this.handleSell(ctx));
    
    // Get position
    this.bot.command('position', (ctx) => this.handlePosition(ctx));
    
    // Enable/disable AI
    this.bot.command('toggleai', (ctx) => this.handleToggleAI(ctx));
  }

  private async handleStart(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    await ctx.reply(
      '🤖 *Trading Bot Started*\n\n' +
      'Welcome to your automated trading bot!\n\n' +
      'Use /help to see available commands.',
      { parse_mode: 'Markdown' }
    );
  }

  private async handleHelp(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const helpText = `
🤖 *Trading Bot Commands*

*Trading Control:*
/starttrading - Start automated trading
/stoptrading - Stop automated trading
/status - Get current bot status

*Information:*
/balance - Check wallet balance
/stats - View trading statistics
/position - View current positions
/config - View current configuration

*Manual Trading:*
/buy [amount] - Manual buy order
/sell [amount] - Manual sell order

*Settings:*
/setrisk [param] [value] - Update risk parameters
/toggleai - Enable/disable AI predictions

*Help:*
/help - Show this message
    `;
    
    await ctx.reply(helpText, { parse_mode: 'Markdown' });
  }

  private async handleStatus(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const callback = this.callbacks.get('getStatus');
    if (callback) {
      const status = await callback();
      await ctx.reply(status, { parse_mode: 'Markdown' });
    } else {
      await ctx.reply('Status unavailable');
    }
  }

  private async handleStartTrading(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const callback = this.callbacks.get('startTrading');
    if (callback) {
      const result = await callback();
      await ctx.reply(result ? '✅ Trading started!' : '❌ Failed to start trading');
    }
  }

  private async handleStopTrading(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const callback = this.callbacks.get('stopTrading');
    if (callback) {
      const result = await callback();
      await ctx.reply(result ? '🛑 Trading stopped!' : '❌ Failed to stop trading');
    }
  }

  private async handleBalance(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const callback = this.callbacks.get('getBalance');
    if (callback) {
      const balance = await callback();
      await ctx.reply(balance, { parse_mode: 'Markdown' });
    }
  }

  private async handleStats(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const callback = this.callbacks.get('getStats');
    if (callback) {
      const stats = await callback();
      await ctx.reply(stats, { parse_mode: 'Markdown' });
    }
  }

  private async handleConfig(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const callback = this.callbacks.get('getConfig');
    if (callback) {
      const config = await callback();
      await ctx.reply(config, { parse_mode: 'Markdown' });
    }
  }

  private async handleSetRisk(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const args = ctx.message && 'text' in ctx.message ? ctx.message.text.split(' ').slice(1) : [];
    
    if (args.length < 2) {
      await ctx.reply(
        'Usage: /setrisk [parameter] [value]\n\n' +
        'Parameters: maxTradeSize, maxDailyLoss, stopLoss, takeProfit'
      );
      return;
    }
    
    const callback = this.callbacks.get('setRisk');
    if (callback) {
      const result = await callback(args[0], parseFloat(args[1]));
      await ctx.reply(result ? '✅ Risk parameter updated' : '❌ Failed to update');
    }
  }

  private async handleBuy(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const args = ctx.message && 'text' in ctx.message ? ctx.message.text.split(' ').slice(1) : [];
    const amount = args.length > 0 ? args[0] : '0.001';
    
    const callback = this.callbacks.get('manualBuy');
    if (callback) {
      await ctx.reply('🔄 Executing buy order...');
      const result = await callback(amount);
      await ctx.reply(result, { parse_mode: 'Markdown' });
    }
  }

  private async handleSell(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const args = ctx.message && 'text' in ctx.message ? ctx.message.text.split(' ').slice(1) : [];
    const amount = args.length > 0 ? args[0] : '0.001';
    
    const callback = this.callbacks.get('manualSell');
    if (callback) {
      await ctx.reply('🔄 Executing sell order...');
      const result = await callback(amount);
      await ctx.reply(result, { parse_mode: 'Markdown' });
    }
  }

  private async handlePosition(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const callback = this.callbacks.get('getPosition');
    if (callback) {
      const position = await callback();
      await ctx.reply(position, { parse_mode: 'Markdown' });
    }
  }

  private async handleToggleAI(ctx: Context): Promise<void> {
    if (!this.isAdmin(ctx)) return;
    
    const callback = this.callbacks.get('toggleAI');
    if (callback) {
      const enabled = await callback();
      await ctx.reply(enabled ? '🤖 AI predictions enabled' : '🔇 AI predictions disabled');
    }
  }

  private isAdmin(ctx: Context): boolean {
    const userId = ctx.from?.id;
    if (userId !== this.adminId) {
      ctx.reply('⛔ Unauthorized access');
      logger.warn(`Unauthorized access attempt from user ${userId}`);
      return false;
    }
    return true;
  }

  registerCallback(name: string, callback: Function): void {
    this.callbacks.set(name, callback);
  }

  async sendMessage(message: string): Promise<void> {
    try {
      await this.bot.telegram.sendMessage(this.adminId, message, { parse_mode: 'Markdown' });
    } catch (error) {
      logger.error(`Failed to send message: ${error}`);
    }
  }

  async sendAlert(message: string): Promise<void> {
    await this.sendMessage(`⚠️ *ALERT*\n\n${message}`);
  }

  async sendTradeNotification(type: 'BUY' | 'SELL', amount: string, price: string, txHash?: string): Promise<void> {
    const emoji = type === 'BUY' ? '🟢' : '🔴';
    let message = `${emoji} *${type} Order Executed*\n\n`;
    message += `Amount: ${amount} ETH\n`;
    message += `Price: ${price}\n`;
    if (txHash) {
      message += `\nTx: \`${txHash}\``;
    }
    
    await this.sendMessage(message);
  }

  async start(): Promise<void> {
    try {
      // Launch bot with proper configuration (non-blocking)
      this.bot.launch({
        dropPendingUpdates: true, // Drop pending updates on startup
      }).then(() => {
        this.isRunning = true;
        logger.info('✅ Telegram bot polling started');
      }).catch((error) => {
        logger.error(`Telegram bot launch error: ${error}`);
      });
      
      // Don't wait for launch to complete, return immediately
      logger.info('📱 Telegram bot starting in background...');
      
      // Enable graceful stop
      process.once('SIGINT', () => this.bot.stop('SIGINT'));
      process.once('SIGTERM', () => this.bot.stop('SIGTERM'));
      
      // Mark as running immediately
      this.isRunning = true;
    } catch (error) {
      logger.error(`Failed to start Telegram bot: ${error}`);
      throw error;
    }
  }

  async stop(): Promise<void> {
    this.bot.stop();
    this.isRunning = false;
    logger.info('Telegram bot stopped');
  }

  getBot(): Telegraf {
    return this.bot;
  }
}
