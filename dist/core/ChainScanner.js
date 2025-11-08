import { ethers } from 'ethers';
import { logger } from '../utils/logger.js';
export class ChainScanner {
    wallet;
    provider;
    contractScanner;
    seenPairs = new Set();
    callbacks = new Map();
    pollInterval = null;
    // PancakeSwap V2 Factory
    FACTORY_ADDRESS = '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73';
    WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
    FACTORY_ABI = [
        'event PairCreated(address indexed token0, address indexed token1, address pair, uint)',
    ];
    PAIR_ABI = [
        'function token0() view returns (address)',
        'function token1() view returns (address)',
        'function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)',
    ];
    ERC20_ABI = [
        'function name() view returns (string)',
        'function symbol() view returns (string)',
        'function decimals() view returns (uint8)',
    ];
    constructor(wallet, contractScanner) {
        this.wallet = wallet;
        this.provider = wallet.getProvider();
        this.contractScanner = contractScanner;
    }
    async startScanning() {
        logger.info('Starting blockchain scanner...');
        try {
            const factory = new ethers.Contract(this.FACTORY_ADDRESS, this.FACTORY_ABI, this.provider);
            // First, scan recent blocks for existing pairs
            await this.scanRecentPairs();
            // Use polling instead of WebSocket filters to avoid filter expiration
            const filter = factory.filters.PairCreated();
            // Poll for new events every 10 seconds (more aggressive)
            this.pollInterval = setInterval(async () => {
                try {
                    const currentBlock = await this.provider.getBlockNumber();
                    const fromBlock = Math.max(currentBlock - 5, 0); // Check last 5 blocks only (within RPC limits)
                    const events = await factory.queryFilter(filter, fromBlock, currentBlock);
                    if (events.length > 0) {
                        logger.info(`Found ${events.length} new pairs in blocks ${fromBlock}-${currentBlock}`);
                    }
                    for (const event of events) {
                        if (event instanceof ethers.EventLog && event.args) {
                            const [token0, token1, pairAddress, pairIndex] = event.args;
                            await this.processPairCreated(token0, token1, pairAddress, pairIndex, event);
                        }
                    }
                }
                catch (error) {
                    logger.warn(`Polling error: ${error}`);
                }
            }, 10000); // Poll every 10 seconds (more aggressive)
            logger.info('✅ Blockchain scanner started - monitoring BSC for new tokens');
        }
        catch (error) {
            logger.error(`Failed to start scanner: ${error}`);
            throw error;
        }
    }
    async scanRecentPairs() {
        logger.info('🔍 Scanning recent blocks for existing pairs...');
        try {
            const factory = new ethers.Contract(this.FACTORY_ADDRESS, this.FACTORY_ABI, this.provider);
            const currentBlock = await this.provider.getBlockNumber();
            // Scan last 50 blocks only (about 2.5 minutes on BSC) - within free RPC limits
            const fromBlock = Math.max(currentBlock - 50, 0);
            logger.info(`Scanning blocks ${fromBlock} to ${currentBlock}...`);
            const filter = factory.filters.PairCreated();
            const events = await factory.queryFilter(filter, fromBlock, currentBlock);
            logger.info(`Found ${events.length} pairs in recent blocks`);
            for (const event of events) {
                if (event instanceof ethers.EventLog && event.args) {
                    const [token0, token1, pairAddress, pairIndex] = event.args;
                    await this.processPairCreated(token0, token1, pairAddress, pairIndex, event);
                }
            }
            logger.info('✅ Recent pairs scan complete');
        }
        catch (error) {
            logger.error(`Error scanning recent pairs: ${error}`);
        }
    }
    async processPairCreated(token0, token1, pairAddress, pairIndex, event) {
        try {
            logger.info(`New pair detected: ${pairAddress}`);
            // Skip if we've already seen this pair
            if (this.seenPairs.has(pairAddress))
                return;
            this.seenPairs.add(pairAddress);
            // Check if paired with WBNB
            if (token0.toLowerCase() !== this.WBNB.toLowerCase() &&
                token1.toLowerCase() !== this.WBNB.toLowerCase()) {
                logger.debug('Pair not with WBNB, skipping');
                return;
            }
            // Get the token address (not WBNB)
            const tokenAddress = token0.toLowerCase() === this.WBNB.toLowerCase() ? token1 : token0;
            // Get token info
            const tokenInfo = await this.getTokenInfo(tokenAddress);
            // Get liquidity
            const liquidity = await this.getLiquidity(pairAddress);
            // Must have at least 0.05 BNB liquidity (lowered threshold)
            if (parseFloat(liquidity) < 0.05) {
                logger.debug(`Low liquidity (${liquidity} BNB), skipping`);
                return;
            }
            const newToken = {
                address: tokenAddress,
                name: tokenInfo.name,
                symbol: tokenInfo.symbol,
                pairAddress,
                liquidityBNB: liquidity,
                timestamp: Date.now(),
                blockNumber: event.blockNumber || 0,
            };
            logger.info(`New token found: ${newToken.symbol} (${newToken.address})`);
            // Trigger callback for new token
            const callback = this.callbacks.get('onNewToken');
            if (callback) {
                await callback(newToken);
            }
        }
        catch (error) {
            logger.error(`Error processing new pair: ${error}`);
        }
    }
    async getTokenInfo(tokenAddress) {
        try {
            const token = new ethers.Contract(tokenAddress, this.ERC20_ABI, this.provider);
            const [name, symbol, decimals] = await Promise.all([
                token.name(),
                token.symbol(),
                token.decimals(),
            ]);
            return { name, symbol, decimals };
        }
        catch (error) {
            return { name: 'Unknown', symbol: 'UNKNOWN', decimals: 18 };
        }
    }
    async getLiquidity(pairAddress) {
        try {
            const pair = new ethers.Contract(pairAddress, this.PAIR_ABI, this.provider);
            const [token0, reserves] = await Promise.all([
                pair.token0(),
                pair.getReserves(),
            ]);
            // Determine which reserve is BNB
            const bnbReserve = token0.toLowerCase() === this.WBNB.toLowerCase()
                ? reserves.reserve0
                : reserves.reserve1;
            return ethers.formatEther(bnbReserve);
        }
        catch (error) {
            return '0';
        }
    }
    async scanExistingPairs(minLiquidity = 1.0) {
        logger.info('Scanning existing pairs...');
        try {
            // This would require querying subgraph or BSCScan API
            // For now, we'll listen for new pairs only
            logger.info('Listening for new pairs in real-time');
            return [];
        }
        catch (error) {
            logger.error(`Error scanning existing pairs: ${error}`);
            return [];
        }
    }
    registerCallback(event, callback) {
        this.callbacks.set(event, callback);
    }
    async getTopGainers(limit = 10) {
        // This would require price tracking over time
        // Implementation would need historical data storage
        return [];
    }
    stopScanning() {
        logger.info('Stopping blockchain scanner...');
        // Clear polling interval
        if (this.pollInterval) {
            clearInterval(this.pollInterval);
            this.pollInterval = null;
        }
        // Remove all event listeners
        try {
            const factory = new ethers.Contract(this.FACTORY_ADDRESS, this.FACTORY_ABI, this.provider);
            factory.removeAllListeners();
        }
        catch (error) {
            logger.warn(`Error removing listeners: ${error}`);
        }
        logger.info('Blockchain scanner stopped');
    }
}
//# sourceMappingURL=ChainScanner.js.map