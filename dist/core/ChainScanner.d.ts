import { WalletManager } from './WalletManager.js';
import { ContractScanner } from './ContractScanner.js';
export interface NewToken {
    address: string;
    name: string;
    symbol: string;
    pairAddress: string;
    liquidityBNB: string;
    timestamp: number;
    blockNumber: number;
}
export declare class ChainScanner {
    private wallet;
    private provider;
    private contractScanner;
    private seenPairs;
    private callbacks;
    private pollInterval;
    private readonly FACTORY_ADDRESS;
    private readonly WBNB;
    private readonly FACTORY_ABI;
    private readonly PAIR_ABI;
    private readonly ERC20_ABI;
    constructor(wallet: WalletManager, contractScanner: ContractScanner);
    startScanning(): Promise<void>;
    private scanRecentPairs;
    private processPairCreated;
    private getTokenInfo;
    private getLiquidity;
    scanExistingPairs(minLiquidity?: number): Promise<NewToken[]>;
    registerCallback(event: string, callback: Function): void;
    getTopGainers(limit?: number): Promise<NewToken[]>;
    stopScanning(): void;
}
//# sourceMappingURL=ChainScanner.d.ts.map