import { Telegraf } from 'telegraf';
export interface BotConfig {
    token: string;
    adminId: number;
}
export declare class TelegramBot {
    private bot;
    private adminId;
    private isRunning;
    private callbacks;
    constructor(config: BotConfig);
    private setupCommands;
    private handleStart;
    private handleHelp;
    private handleStatus;
    private handleStartTrading;
    private handleStopTrading;
    private handleBalance;
    private handleStats;
    private handleConfig;
    private handleSetRisk;
    private handleBuy;
    private handleSell;
    private handlePosition;
    private handleToggleAI;
    private isAdmin;
    registerCallback(name: string, callback: Function): void;
    sendMessage(message: string): Promise<void>;
    sendAlert(message: string): Promise<void>;
    sendTradeNotification(type: 'BUY' | 'SELL', amount: string, price: string, txHash?: string): Promise<void>;
    start(): Promise<void>;
    stop(): Promise<void>;
    getBot(): Telegraf;
}
//# sourceMappingURL=TelegramBot.d.ts.map