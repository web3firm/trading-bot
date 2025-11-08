import { ethers } from 'ethers';
export declare class WalletManager {
    private provider;
    private wallet;
    private signer;
    constructor(rpcUrl: string, privateKey: string);
    getProvider(): ethers.JsonRpcProvider;
    getSigner(): ethers.Wallet;
    getAddress(): string;
    getBalance(): Promise<string>;
    getTokenBalance(tokenAddress: string): Promise<string>;
    getTokenInfo(tokenAddress: string): Promise<{
        symbol: string;
        decimals: number;
    }>;
    estimateGas(transaction: ethers.TransactionRequest): Promise<bigint>;
    getGasPrice(): Promise<bigint>;
}
//# sourceMappingURL=WalletManager.d.ts.map