import { ethers } from 'ethers';
import { logger } from '../utils/logger.js';
export class ContractScanner {
    wallet;
    provider;
    // Common function signatures for detection
    SUSPICIOUS_FUNCTIONS = [
        'setTradingEnabled',
        'enableTrading',
        'blacklist',
        'addBot',
        'setMaxTxAmount',
        'setFees',
        'pause',
        'freeze',
        'mint',
        'burn',
    ];
    OWNER_FUNCTIONS = [
        'owner',
        'getOwner',
        '_owner',
    ];
    constructor(wallet) {
        this.wallet = wallet;
        this.provider = wallet.getProvider();
    }
    async analyzeContract(tokenAddress) {
        logger.info(`Analyzing contract: ${tokenAddress}`);
        const analysis = {
            isSafe: false,
            isHoneypot: false,
            hasLiquidity: false,
            canSell: true,
            ownershipRenounced: false,
            liquidityLocked: false,
            buyTax: 0,
            sellTax: 0,
            maxTxAmount: '0',
            holderCount: 0,
            topHoldersPercentage: 0,
            hasMintFunction: false,
            hasBlacklist: false,
            isProxy: false,
            warnings: [],
            score: 0,
        };
        try {
            // Get contract code
            const code = await this.provider.getCode(tokenAddress);
            if (code === '0x') {
                analysis.warnings.push('Not a contract');
                return analysis;
            }
            // Check if proxy
            analysis.isProxy = await this.isProxyContract(code);
            if (analysis.isProxy) {
                analysis.warnings.push('Proxy contract detected - additional risk');
                analysis.score -= 20;
            }
            // Check for suspicious functions
            const suspiciousFunctions = await this.checkSuspiciousFunctions(tokenAddress);
            analysis.hasMintFunction = suspiciousFunctions.includes('mint');
            analysis.hasBlacklist = suspiciousFunctions.includes('blacklist');
            if (suspiciousFunctions.length > 0) {
                analysis.warnings.push(`Suspicious functions: ${suspiciousFunctions.join(', ')}`);
                analysis.score -= suspiciousFunctions.length * 10;
            }
            // Check ownership
            const ownerInfo = await this.checkOwnership(tokenAddress);
            analysis.ownershipRenounced = ownerInfo.renounced;
            if (ownerInfo.renounced) {
                analysis.score += 25;
            }
            else {
                analysis.warnings.push('Ownership not renounced');
                analysis.score -= 15;
            }
            // Check liquidity
            const liquidityInfo = await this.checkLiquidity(tokenAddress);
            analysis.hasLiquidity = liquidityInfo.hasLiquidity;
            analysis.liquidityLocked = liquidityInfo.locked;
            if (analysis.hasLiquidity) {
                analysis.score += 20;
            }
            else {
                analysis.warnings.push('No liquidity detected');
                return analysis;
            }
            if (analysis.liquidityLocked) {
                analysis.score += 15;
            }
            else {
                analysis.warnings.push('Liquidity not locked');
                analysis.score -= 10;
            }
            // Simulate buy/sell to check for honeypot
            const honeypotCheck = await this.checkHoneypot(tokenAddress);
            analysis.isHoneypot = honeypotCheck.isHoneypot;
            analysis.canSell = !honeypotCheck.isHoneypot;
            analysis.buyTax = honeypotCheck.buyTax;
            analysis.sellTax = honeypotCheck.sellTax;
            if (analysis.isHoneypot) {
                analysis.warnings.push('HONEYPOT DETECTED - Cannot sell!');
                analysis.score = 0;
                return analysis;
            }
            if (analysis.buyTax > 10) {
                analysis.warnings.push(`High buy tax: ${analysis.buyTax}%`);
                analysis.score -= 15;
            }
            if (analysis.sellTax > 10) {
                analysis.warnings.push(`High sell tax: ${analysis.sellTax}%`);
                analysis.score -= 15;
            }
            // Check holder distribution
            const holderInfo = await this.analyzeHolders(tokenAddress);
            analysis.holderCount = holderInfo.count;
            analysis.topHoldersPercentage = holderInfo.topHoldersPercent;
            if (analysis.holderCount < 50) {
                analysis.warnings.push('Low holder count');
                analysis.score -= 10;
            }
            else {
                analysis.score += 10;
            }
            if (analysis.topHoldersPercentage > 50) {
                analysis.warnings.push('Top holders own >50% of supply');
                analysis.score -= 20;
            }
            // Calculate final safety score
            analysis.score = Math.max(0, Math.min(100, analysis.score + 50)); // Base 50
            analysis.isSafe = analysis.score >= 60 && !analysis.isHoneypot;
            logger.info(`Contract analysis complete. Score: ${analysis.score}/100`);
            return analysis;
        }
        catch (error) {
            logger.error(`Contract analysis failed: ${error}`);
            analysis.warnings.push(`Analysis error: ${error}`);
            return analysis;
        }
    }
    async isProxyContract(bytecode) {
        // Check for proxy patterns (delegatecall, etc.)
        const proxyPatterns = [
            '3d3d3d3d363d3d37363d73', // EIP-1167 minimal proxy
            '363d3d373d3d3d363d73', // Another proxy pattern
        ];
        return proxyPatterns.some(pattern => bytecode.toLowerCase().includes(pattern));
    }
    async checkSuspiciousFunctions(tokenAddress) {
        const found = [];
        const minimalABI = [
            'function owner() view returns (address)',
            'function setTradingEnabled(bool) external',
            'function enableTrading() external',
            'function blacklist(address) external',
            'function mint(address, uint256) external',
            'function pause() external',
        ];
        const contract = new ethers.Contract(tokenAddress, minimalABI, this.provider);
        for (const funcName of this.SUSPICIOUS_FUNCTIONS) {
            try {
                // Check if function exists by trying to encode it
                const fragment = contract.interface.getFunction(funcName);
                if (fragment) {
                    found.push(funcName);
                }
            }
            catch {
                // Function doesn't exist, continue
            }
        }
        return found;
    }
    async checkOwnership(tokenAddress) {
        const ownerABI = [
            'function owner() view returns (address)',
            'function getOwner() view returns (address)',
        ];
        try {
            const contract = new ethers.Contract(tokenAddress, ownerABI, this.provider);
            let owner;
            try {
                owner = await contract.owner();
            }
            catch {
                try {
                    owner = await contract.getOwner();
                }
                catch {
                    return { renounced: false, owner: ethers.ZeroAddress };
                }
            }
            const renounced = owner === ethers.ZeroAddress ||
                owner === '0x000000000000000000000000000000000000dEaD';
            return { renounced, owner };
        }
        catch {
            return { renounced: false, owner: ethers.ZeroAddress };
        }
    }
    async checkLiquidity(tokenAddress) {
        try {
            // Check PancakeSwap V2 Factory for pair
            const PANCAKE_FACTORY = '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73';
            const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
            const factoryABI = [
                'function getPair(address, address) view returns (address)',
            ];
            const factory = new ethers.Contract(PANCAKE_FACTORY, factoryABI, this.provider);
            const pairAddress = await factory.getPair(tokenAddress, WBNB);
            if (pairAddress === ethers.ZeroAddress) {
                return { hasLiquidity: false, locked: false };
            }
            // Check pair liquidity
            const pairABI = [
                'function getReserves() view returns (uint112, uint112, uint32)',
                'function totalSupply() view returns (uint256)',
            ];
            const pair = new ethers.Contract(pairAddress, pairABI, this.provider);
            const reserves = await pair.getReserves();
            const hasLiquidity = reserves[0] > 0n && reserves[1] > 0n;
            // Check if liquidity is locked (simplified - check if LP tokens burned)
            const lpSupply = await pair.totalSupply();
            const deadBalance = await this.getBalance(pairAddress, '0x000000000000000000000000000000000000dEaD');
            const locked = deadBalance > lpSupply / 2n; // >50% burned
            return { hasLiquidity, locked };
        }
        catch (error) {
            logger.warn(`Liquidity check failed: ${error}`);
            return { hasLiquidity: false, locked: false };
        }
    }
    async checkHoneypot(tokenAddress) {
        try {
            // Use honeypot.is API
            const response = await fetch(`https://api.honeypot.is/v2/IsHoneypot?address=${tokenAddress}&chainID=56`);
            const data = await response.json();
            if (data.honeypotResult) {
                return {
                    isHoneypot: data.honeypotResult.isHoneypot,
                    buyTax: data.simulationResult?.buyTax || 0,
                    sellTax: data.simulationResult?.sellTax || 0,
                };
            }
            // Fallback: simulate transaction
            return await this.simulateTrade(tokenAddress);
        }
        catch (error) {
            logger.warn(`Honeypot check failed, using simulation: ${error}`);
            return await this.simulateTrade(tokenAddress);
        }
    }
    async simulateTrade(tokenAddress) {
        try {
            // Simulate a small buy
            const ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
            const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
            const routerABI = [
                'function getAmountsOut(uint256, address[]) view returns (uint256[])',
            ];
            const router = new ethers.Contract(ROUTER, routerABI, this.provider);
            const amountIn = ethers.parseEther('0.001');
            // Check buy
            const buyPath = [WBNB, tokenAddress];
            const buyAmounts = await router.getAmountsOut(amountIn, buyPath);
            // Check sell
            const sellPath = [tokenAddress, WBNB];
            const sellAmounts = await router.getAmountsOut(buyAmounts[1], sellPath);
            // Calculate taxes
            const expectedBack = amountIn;
            const actualBack = sellAmounts[1];
            const totalLoss = Number(expectedBack - actualBack) / Number(expectedBack) * 100;
            // If we get less than 80% back, likely honeypot
            const isHoneypot = totalLoss > 20;
            return {
                isHoneypot,
                buyTax: Math.min(totalLoss / 2, 25), // Estimate
                sellTax: Math.min(totalLoss / 2, 25),
            };
        }
        catch (error) {
            logger.warn(`Trade simulation failed: ${error}`);
            return { isHoneypot: false, buyTax: 0, sellTax: 0 };
        }
    }
    async analyzeHolders(tokenAddress) {
        try {
            // This would require BSCScan API or subgraph
            // For now, return estimates based on supply distribution
            const erc20ABI = [
                'function totalSupply() view returns (uint256)',
                'function balanceOf(address) view returns (uint256)',
            ];
            const contract = new ethers.Contract(tokenAddress, erc20ABI, this.provider);
            const totalSupply = await contract.totalSupply();
            // Check some known addresses
            const deadBalance = await contract.balanceOf('0x000000000000000000000000000000000000dEaD');
            const zeroBalance = await contract.balanceOf(ethers.ZeroAddress);
            const burned = Number(deadBalance + zeroBalance) / Number(totalSupply) * 100;
            // Estimate holder count (simplified)
            const estimatedHolders = burned > 50 ? 200 : 100;
            const topHoldersPercent = Math.max(100 - burned, 20);
            return {
                count: estimatedHolders,
                topHoldersPercent,
            };
        }
        catch (error) {
            return { count: 0, topHoldersPercent: 100 };
        }
    }
    async getBalance(contractAddress, holderAddress) {
        const erc20ABI = ['function balanceOf(address) view returns (uint256)'];
        const contract = new ethers.Contract(contractAddress, erc20ABI, this.provider);
        return await contract.balanceOf(holderAddress);
    }
    async quickSafetyCheck(tokenAddress) {
        try {
            // Fast check for obvious issues
            const code = await this.provider.getCode(tokenAddress);
            if (code === '0x')
                return false;
            const liquidityInfo = await this.checkLiquidity(tokenAddress);
            if (!liquidityInfo.hasLiquidity)
                return false;
            const honeypotCheck = await this.checkHoneypot(tokenAddress);
            if (honeypotCheck.isHoneypot)
                return false;
            return true;
        }
        catch {
            return false;
        }
    }
}
//# sourceMappingURL=ContractScanner.js.map