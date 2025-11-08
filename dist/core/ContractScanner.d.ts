import { WalletManager } from './WalletManager.js';
export interface ContractAnalysis {
    isSafe: boolean;
    isHoneypot: boolean;
    hasLiquidity: boolean;
    canSell: boolean;
    ownershipRenounced: boolean;
    liquidityLocked: boolean;
    buyTax: number;
    sellTax: number;
    maxTxAmount: string;
    holderCount: number;
    topHoldersPercentage: number;
    hasMintFunction: boolean;
    hasBlacklist: boolean;
    isProxy: boolean;
    warnings: string[];
    score: number;
}
export declare class ContractScanner {
    private wallet;
    private provider;
    private readonly SUSPICIOUS_FUNCTIONS;
    private readonly OWNER_FUNCTIONS;
    constructor(wallet: WalletManager);
    analyzeContract(tokenAddress: string): Promise<ContractAnalysis>;
    private isProxyContract;
    private checkSuspiciousFunctions;
    private checkOwnership;
    private checkLiquidity;
    private checkHoneypot;
    private simulateTrade;
    private analyzeHolders;
    private getBalance;
    quickSafetyCheck(tokenAddress: string): Promise<boolean>;
}
//# sourceMappingURL=ContractScanner.d.ts.map