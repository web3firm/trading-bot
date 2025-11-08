export interface DexScreenerPair {
    chainId: string;
    dexId: string;
    url: string;
    pairAddress: string;
    baseToken: {
        address: string;
        name: string;
        symbol: string;
    };
    quoteToken: {
        address: string;
        name: string;
        symbol: string;
    };
    priceNative: string;
    priceUsd?: string;
    txns: {
        m5: {
            buys: number;
            sells: number;
        };
        h1: {
            buys: number;
            sells: number;
        };
        h6: {
            buys: number;
            sells: number;
        };
        h24: {
            buys: number;
            sells: number;
        };
    };
    volume: {
        h24: number;
        h6: number;
        h1: number;
        m5: number;
    };
    priceChange: {
        m5: number;
        h1: number;
        h6: number;
        h24: number;
    };
    liquidity?: {
        usd?: number;
        base: number;
        quote: number;
    };
    fdv?: number;
    marketCap?: number;
    pairCreatedAt?: number;
}
export interface DexScreenerFilters {
    minLiquidityUSD?: number;
    minVolume24h?: number;
    minPriceChange5m?: number;
    maxPriceChange5m?: number;
    minBuys5m?: number;
    minMarketCap?: number;
    maxMarketCap?: number;
    excludeTokens?: string[];
}
export declare class DexScreenerScanner {
    private readonly BASE_URL;
    private readonly WBNB;
    private seenTokens;
    private callbacks;
    private pollInterval;
    private isScanning;
    constructor();
    /**
     * Start scanning for hot tokens on DexScreener
     */
    startScanning(filters?: DexScreenerFilters): Promise<void>;
    /**
     * Scan for hot/trending tokens on BSC
     */
    private scanHotTokens;
    /**
     * Fallback: Scan WBNB pairs directly
     */
    private scanWBNBPairs;
    /**
     * Get tokens with highest volume/momentum
     */
    getTopGainers(limit?: number): Promise<DexScreenerPair[]>;
    /**
     * Get recently created pairs
     */
    getNewPairs(hoursAgo?: number): Promise<DexScreenerPair[]>;
    /**
     * Search for specific token by address
     */
    searchToken(tokenAddress: string): Promise<DexScreenerPair[]>;
    /**
     * Check if pair meets filter criteria
     */
    private shouldProcessPair;
    /**
     * Process a qualifying pair
     */
    private processPair;
    /**
     * Register callback for new token events
     */
    registerCallback(event: string, callback: Function): void;
    /**
     * Stop scanning
     */
    stopScanning(): void;
    /**
     * Get scanning status
     */
    getStatus(): {
        isScanning: boolean;
        seenCount: number;
    };
}
//# sourceMappingURL=DexScreenerScanner.d.ts.map