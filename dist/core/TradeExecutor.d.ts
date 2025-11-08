import { WalletManager } from './WalletManager.js';
import { PriceOracle } from './PriceOracle.js';
export interface TradeParams {
    tokenIn: string;
    tokenOut: string;
    amountIn: string;
    slippage: number;
    gasLimit: number;
}
export interface TradeResult {
    success: boolean;
    txHash?: string;
    amountOut?: string;
    error?: string;
    gasUsed?: string;
}
export declare class TradeExecutor {
    private wallet;
    private priceOracle;
    private routerAddress;
    private readonly ROUTER_ABI;
    private readonly ERC20_ABI;
    constructor(wallet: WalletManager, priceOracle: PriceOracle, routerAddress: string);
    executeTrade(params: TradeParams): Promise<TradeResult>;
    private ensureAllowance;
    simulateTrade(params: TradeParams): Promise<{
        expectedOut: number;
        profitable: boolean;
    }>;
}
//# sourceMappingURL=TradeExecutor.d.ts.map