import { ethers } from 'ethers';
import { logger } from '../utils/logger.js';

export class WalletManager {
  private provider: ethers.JsonRpcProvider;
  private wallet: ethers.Wallet;
  private signer: ethers.Wallet;

  constructor(rpcUrl: string, privateKey: string) {
    this.provider = new ethers.JsonRpcProvider(rpcUrl);
    this.wallet = new ethers.Wallet(privateKey);
    this.signer = this.wallet.connect(this.provider);
    logger.info(`Wallet initialized: ${this.getAddress()}`);
  }

  getProvider(): ethers.JsonRpcProvider {
    return this.provider;
  }

  getSigner(): ethers.Wallet {
    return this.signer;
  }

  getAddress(): string {
    return this.wallet.address;
  }

  async getBalance(): Promise<string> {
    const balance = await this.provider.getBalance(this.wallet.address);
    return ethers.formatEther(balance);
  }

  async getTokenBalance(tokenAddress: string): Promise<string> {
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

  async getTokenInfo(tokenAddress: string): Promise<{ symbol: string; decimals: number }> {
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

  async estimateGas(transaction: ethers.TransactionRequest): Promise<bigint> {
    return await this.provider.estimateGas(transaction);
  }

  async getGasPrice(): Promise<bigint> {
    const feeData = await this.provider.getFeeData();
    return feeData.gasPrice || BigInt(0);
  }
}
