import { ethers } from 'ethers';
interface PriceData {
    price: number;
    timestamp: number;
}
export declare class PriceOracle {
    private provider;
    private priceHistory;
    private readonly MAX_HISTORY;
    private readonly PANCAKE_SMART_ROUTER_V3;
    private readonly PANCAKE_UNIVERSAL_ROUTER;
    private readonly PANCAKE_QUOTER_V3;
    private readonly PANCAKE_ROUTER_V2;
    private readonly QUOTER_V3_ABI;
    private readonly SMART_ROUTER_ABI;
    private readonly ROUTER_V2_ABI;
    private readonly FEE_TIERS;
    constructor(provider: ethers.JsonRpcProvider);
    getPrice(tokenIn: string, tokenOut: string, amountIn: string): Promise<number>;
    private getPriceFromSmartRouter;
    private getPriceFromV3;
    private getPriceFromV2;
    private getPriceFromAPI;
    private addPriceToHistory;
    getPriceHistory(tokenIn: string, tokenOut: string): PriceData[];
    getLatestPrice(tokenIn: string, tokenOut: string): number | null;
    calculatePriceChange(tokenIn: string, tokenOut: string, periods?: number): number;
    getEthPrice(): Promise<number>;
}
export {};
//# sourceMappingURL=PriceOracle.d.ts.map