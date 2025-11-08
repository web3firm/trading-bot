export declare function formatNumber(num: number, decimals?: number): string;
export declare function formatPercentage(num: number, decimals?: number): string;
export declare function formatEth(wei: bigint | string): string;
export declare function formatUSD(amount: number): string;
export declare function formatTimestamp(timestamp: number): string;
export declare function shortenAddress(address: string): string;
export declare function formatDuration(ms: number): string;
export declare function sleep(ms: number): Promise<void>;
export declare function parseTokenAmount(amount: string, decimals?: number): bigint;
//# sourceMappingURL=formatter.d.ts.map