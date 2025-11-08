import { ethers } from 'ethers';
import { WalletManager } from './WalletManager.js';
import { PriceOracle } from './PriceOracle.js';
import { logger } from '../utils/logger.js';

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

export class TradeExecutor {
  private wallet: WalletManager;
  private priceOracle: PriceOracle;
  private routerAddress: string;
  
  // PancakeSwap V3 Smart Router ABI
  private readonly ROUTER_ABI = [
    'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountOut)',
    'function multicall(uint256 deadline, bytes[] calldata data) external payable returns (bytes[] memory results)',
  ];

  private readonly ERC20_ABI = [
    'function approve(address spender, uint256 amount) external returns (bool)',
    'function allowance(address owner, address spender) external view returns (uint256)',
  ];

  constructor(wallet: WalletManager, priceOracle: PriceOracle, routerAddress: string) {
    this.wallet = wallet;
    this.priceOracle = priceOracle;
    this.routerAddress = routerAddress;
  }

  async executeTrade(params: TradeParams): Promise<TradeResult> {
    try {
      logger.info(`Executing trade: ${params.amountIn} ETH`);

      const signer = this.wallet.getSigner();
      
      // Get expected output amount
      const expectedOut = await this.priceOracle.getPrice(
        params.tokenIn,
        params.tokenOut,
        params.amountIn
      );
      
      // Calculate minimum amount out with slippage
      const amountOutMin = ethers.parseEther((expectedOut * (1 - params.slippage)).toString());
      
      // Check and approve token if needed (for non-ETH trades)
      if (params.tokenIn !== ethers.ZeroAddress) {
        await this.ensureAllowance(params.tokenIn, params.amountIn);
      }
      
      // Prepare swap parameters
      const swapParams = {
        tokenIn: params.tokenIn,
        tokenOut: params.tokenOut,
        fee: 3000, // 0.3% fee tier
        recipient: this.wallet.getAddress(),
        deadline: Math.floor(Date.now() / 1000) + 300, // 5 minutes
        amountIn: ethers.parseEther(params.amountIn),
        amountOutMinimum: amountOutMin,
        sqrtPriceLimitX96: 0,
      };
      
      // Execute swap
      const router = new ethers.Contract(this.routerAddress, this.ROUTER_ABI, signer);
      
      const tx = await router.exactInputSingle(swapParams, {
        gasLimit: params.gasLimit,
        value: params.tokenIn === ethers.ZeroAddress ? swapParams.amountIn : 0,
      });
      
      logger.info(`Transaction sent: ${tx.hash}`);
      
      const receipt = await tx.wait();
      
      logger.info(`Trade executed successfully: ${receipt.hash}`);
      
      return {
        success: true,
        txHash: receipt.hash,
        amountOut: expectedOut.toString(),
        gasUsed: receipt.gasUsed.toString(),
      };
    } catch (error: any) {
      logger.error(`Trade execution failed: ${error.message}`);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  private async ensureAllowance(tokenAddress: string, amount: string): Promise<void> {
    const signer = this.wallet.getSigner();
    const token = new ethers.Contract(tokenAddress, this.ERC20_ABI, signer);
    
    const allowance = await token.allowance(this.wallet.getAddress(), this.routerAddress);
    const requiredAmount = ethers.parseEther(amount);
    
    if (allowance < requiredAmount) {
      logger.info('Approving token spend...');
      const approveTx = await token.approve(this.routerAddress, ethers.MaxUint256);
      await approveTx.wait();
      logger.info('Token approved');
    }
  }

  async simulateTrade(params: TradeParams): Promise<{ expectedOut: number; profitable: boolean }> {
    const expectedOut = await this.priceOracle.getPrice(
      params.tokenIn,
      params.tokenOut,
      params.amountIn
    );
    
    // Simple profitability check (can be enhanced)
    const profitable = expectedOut > parseFloat(params.amountIn) * 0.995; // 0.5% minimum gain
    
    return { expectedOut, profitable };
  }
}
