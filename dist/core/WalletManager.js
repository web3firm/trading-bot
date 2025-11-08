import { ethers } from 'ethers';
import { logger } from '../utils/logger.js';
export class WalletManager {
    provider;
    wallet;
    signer;
    constructor(rpcUrl, privateKey) {
        this.provider = new ethers.JsonRpcProvider(rpcUrl);
        this.wallet = new ethers.Wallet(privateKey);
        this.signer = this.wallet.connect(this.provider);
        logger.info(`Wallet initialized: ${this.getAddress()}`);
    }
    getProvider() {
        return this.provider;
    }
    getSigner() {
        return this.signer;
    }
    getAddress() {
        return this.wallet.address;
    }
    async getBalance() {
        const balance = await this.provider.getBalance(this.wallet.address);
        return ethers.formatEther(balance);
    }
    async getTokenBalance(tokenAddress) {
        const erc20ABI = [
            'function balanceOf(address owner) view returns (uint256)',
            'function decimals() view returns (uint8)',
            'function symbol() view returns (string)',
        ];
        const contract = new ethers.Contract(tokenAddress, erc20ABI, this.provider);
        const balance = await contract.balanceOf(this.wallet.address);
        const decimals = await contract.decimals();
        return ethers.formatUnits(balance, decimals);
    }
    async getTokenInfo(tokenAddress) {
        const erc20ABI = [
            'function decimals() view returns (uint8)',
            'function symbol() view returns (string)',
        ];
        const contract = new ethers.Contract(tokenAddress, erc20ABI, this.provider);
        const [symbol, decimals] = await Promise.all([
            contract.symbol(),
            contract.decimals(),
        ]);
        return { symbol, decimals };
    }
    async estimateGas(transaction) {
        return await this.provider.estimateGas(transaction);
    }
    async getGasPrice() {
        const feeData = await this.provider.getFeeData();
        return feeData.gasPrice || BigInt(0);
    }
}
//# sourceMappingURL=WalletManager.js.map