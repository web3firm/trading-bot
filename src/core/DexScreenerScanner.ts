import { logger } from '../utils/logger.js';
import { NewToken } from './ChainScanner.js';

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
    m5: { buys: number; sells: number };
    h1: { buys: number; sells: number };
    h6: { buys: number; sells: number };
    h24: { buys: number; sells: number };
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

export class DexScreenerScanner {
  private readonly BASE_URL = 'https://api.dexscreener.com/latest/dex';
  private readonly WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
  private seenTokens: Set<string> = new Set();
  private callbacks: Map<string, Function> = new Map();
  private pollInterval: NodeJS.Timeout | null = null;
  private isScanning: boolean = false;

  constructor() {
    logger.info('DexScreener Scanner initialized');
  }

  /**
   * Start scanning for hot tokens on DexScreener
   */
  async startScanning(filters: DexScreenerFilters = {}): Promise<void> {
    if (this.isScanning) {
      logger.warn('DexScreener scanning already started');
      return;
    }

    this.isScanning = true;
    logger.info('🔥 Starting DexScreener hot token scanner...');

    // Set default filters
    const defaultFilters: DexScreenerFilters = {
      minLiquidityUSD: 5000,
      minVolume24h: 10000,
      minPriceChange5m: -10,
      maxPriceChange5m: 1000,
      minBuys5m: 3,
      minMarketCap: 10000,
      maxMarketCap: 10000000,
      excludeTokens: [],
      ...filters,
    };

    // Initial scan
    await this.scanHotTokens(defaultFilters);

    // Poll every 30 seconds for hot tokens
    this.pollInterval = setInterval(async () => {
      try {
        await this.scanHotTokens(defaultFilters);
      } catch (error) {
        logger.error(`DexScreener polling error: ${error}`);
      }
    }, 30000); // Every 30 seconds

    logger.info('✅ DexScreener scanner started - monitoring trending tokens');
  }

  /**
   * Scan for hot/trending tokens on BSC
   */
  private async scanHotTokens(filters: DexScreenerFilters): Promise<void> {
    try {
      // Get trending/boosted pairs on BSC using the search endpoint
      const url = `${this.BASE_URL}/search/?q=chainId:bsc`;
      
      logger.debug('Fetching trending pairs from DexScreener...');
      
      const response = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Mozilla/5.0',
        },
      });

      if (!response.ok) {
        // Fallback: try to get pairs for WBNB
        logger.debug(`Search failed, trying WBNB pairs...`);
        return await this.scanWBNBPairs(filters);
      }

      const data: any = await response.json();
      
      if (!data.pairs || data.pairs.length === 0) {
        logger.debug('No pairs found, trying WBNB pairs fallback');
        return await this.scanWBNBPairs(filters);
      }

      logger.info(`Found ${data.pairs.length} pairs from search, filtering...`);

      // Filter and process pairs
      let processedCount = 0;
      for (const pair of data.pairs) {
        if (await this.shouldProcessPair(pair, filters)) {
          await this.processPair(pair);
          processedCount++;
        }
      }

      if (processedCount > 0) {
        logger.info(`✅ Processed ${processedCount} qualifying tokens`);
      }

    } catch (error) {
      logger.error(`Error scanning DexScreener: ${error}`);
      // Try fallback
      await this.scanWBNBPairs(filters);
    }
  }

  /**
   * Fallback: Scan WBNB pairs directly
   */
  private async scanWBNBPairs(filters: DexScreenerFilters): Promise<void> {
    try {
      const url = `${this.BASE_URL}/tokens/${this.WBNB}`;
      
      const response = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Mozilla/5.0',
        },
      });

      if (!response.ok) {
        logger.warn(`WBNB pairs API error: ${response.status}`);
        return;
      }

      const data: any = await response.json();
      
      if (!data.pairs || data.pairs.length === 0) {
        logger.debug('No WBNB pairs found');
        return;
      }

      logger.info(`Found ${data.pairs.length} WBNB pairs, filtering...`);

      // Filter and process pairs
      let processedCount = 0;
      for (const pair of data.pairs) {
        if (await this.shouldProcessPair(pair, filters)) {
          await this.processPair(pair);
          processedCount++;
          
          // Limit to avoid spam
          if (processedCount >= 5) break;
        }
      }

      if (processedCount > 0) {
        logger.info(`✅ Processed ${processedCount} WBNB pairs`);
      }

    } catch (error) {
      logger.error(`Error scanning WBNB pairs: ${error}`);
    }
  }

  /**
   * Get tokens with highest volume/momentum
   */
  async getTopGainers(limit: number = 10): Promise<DexScreenerPair[]> {
    try {
      const url = `${this.BASE_URL}/pairs/bsc`;
      const response = await fetch(url);
      
      if (!response.ok) {
        return [];
      }

      const data: any = await response.json();
      
      if (!data.pairs) {
        return [];
      }

      // Sort by 5-minute price change
      const sorted = data.pairs
        .filter((p: any) => p.quoteToken?.address?.toLowerCase() === this.WBNB.toLowerCase())
        .filter((p: any) => p.priceChange?.m5 > 0)
        .sort((a: any, b: any) => (b.priceChange?.m5 || 0) - (a.priceChange?.m5 || 0))
        .slice(0, limit);

      logger.info(`Top ${sorted.length} gainers found`);
      return sorted;

    } catch (error) {
      logger.error(`Error fetching top gainers: ${error}`);
      return [];
    }
  }

  /**
   * Get recently created pairs
   */
  async getNewPairs(hoursAgo: number = 1): Promise<DexScreenerPair[]> {
    try {
      const url = `${this.BASE_URL}/pairs/bsc`;
      const response = await fetch(url);
      
      if (!response.ok) {
        return [];
      }

      const data: any = await response.json();
      
      if (!data.pairs) {
        return [];
      }

      const cutoffTime = Date.now() - (hoursAgo * 60 * 60 * 1000);

      const newPairs = data.pairs
        .filter((p: any) => p.quoteToken?.address?.toLowerCase() === this.WBNB.toLowerCase())
        .filter((p: any) => p.pairCreatedAt && p.pairCreatedAt > cutoffTime)
        .sort((a: any, b: any) => (b.pairCreatedAt || 0) - (a.pairCreatedAt || 0));

      logger.info(`Found ${newPairs.length} pairs created in last ${hoursAgo} hour(s)`);
      return newPairs;

    } catch (error) {
      logger.error(`Error fetching new pairs: ${error}`);
      return [];
    }
  }

  /**
   * Search for specific token by address
   */
  async searchToken(tokenAddress: string): Promise<DexScreenerPair[]> {
    try {
      const url = `${this.BASE_URL}/tokens/${tokenAddress}`;
      const response = await fetch(url);
      
      if (!response.ok) {
        return [];
      }

      const data: any = await response.json();
      return data.pairs || [];

    } catch (error) {
      logger.error(`Error searching token: ${error}`);
      return [];
    }
  }

  /**
   * Check if pair meets filter criteria
   */
  private async shouldProcessPair(pair: any, filters: DexScreenerFilters): Promise<boolean> {
    try {
      // Must be paired with WBNB
      if (pair.quoteToken?.address?.toLowerCase() !== this.WBNB.toLowerCase()) {
        logger.debug(`Skipping ${pair.baseToken?.symbol}: not paired with WBNB`);
        return false;
      }

      const tokenAddress = pair.baseToken?.address?.toLowerCase();
      
      if (!tokenAddress) {
        return false;
      }

      // Skip if already seen recently
      if (this.seenTokens.has(tokenAddress)) {
        return false;
      }

      // Skip excluded tokens
      if (filters.excludeTokens?.some(addr => addr.toLowerCase() === tokenAddress)) {
        logger.debug(`Skipping ${pair.baseToken?.symbol}: in exclude list`);
        return false;
      }

      const liq = pair.liquidity?.usd || 0;
      const vol = pair.volume?.h24 || 0;
      const change5m = pair.priceChange?.m5 || 0;
      const buys5m = pair.txns?.m5?.buys || 0;
      const mcap = pair.marketCap || 0;

      // Check liquidity
      if (filters.minLiquidityUSD && liq < filters.minLiquidityUSD) {
        logger.info(`⏭️ Skip ${pair.baseToken?.symbol}: low liquidity $${liq.toFixed(0)} < $${filters.minLiquidityUSD}`);
        return false;
      }

      // Check 24h volume
      if (filters.minVolume24h && vol < filters.minVolume24h) {
        logger.info(`⏭️ Skip ${pair.baseToken?.symbol}: low volume $${vol.toFixed(0)} < $${filters.minVolume24h}`);
        return false;
      }

      // Check 5-minute price change
      if (filters.minPriceChange5m !== undefined && change5m < filters.minPriceChange5m) {
        logger.debug(`Skipping ${pair.baseToken?.symbol}: price drop ${change5m}% < ${filters.minPriceChange5m}%`);
        return false;
      }
      if (filters.maxPriceChange5m !== undefined && change5m > filters.maxPriceChange5m) {
        logger.debug(`Skipping ${pair.baseToken?.symbol}: price pump ${change5m}% > ${filters.maxPriceChange5m}%`);
        return false;
      }

      // Check 5-minute buy count
      if (filters.minBuys5m && buys5m < filters.minBuys5m) {
        logger.debug(`Skipping ${pair.baseToken?.symbol}: low buys ${buys5m} < ${filters.minBuys5m}`);
        return false;
      }

      // Check market cap
      if (filters.minMarketCap && mcap > 0 && mcap < filters.minMarketCap) {
        logger.debug(`Skipping ${pair.baseToken?.symbol}: low market cap $${mcap} < $${filters.minMarketCap}`);
        return false;
      }
      if (filters.maxMarketCap && mcap > filters.maxMarketCap) {
        logger.debug(`Skipping ${pair.baseToken?.symbol}: high market cap $${mcap} > $${filters.maxMarketCap}`);
        return false;
      }

      // Must have recent activity
      if (!pair.txns?.m5 || (pair.txns.m5.buys === 0 && pair.txns.m5.sells === 0)) {
        logger.debug(`Skipping ${pair.baseToken?.symbol}: no recent activity`);
        return false;
      }

      logger.info(`✅ ${pair.baseToken?.symbol} passes filters: Liq=$${liq.toFixed(0)} Vol=$${vol.toFixed(0)} Change=${change5m.toFixed(1)}% Buys=${buys5m}`);
      return true;

    } catch (error) {
      logger.error(`Error checking pair filters: ${error}`);
      return false;
    }
  }

  /**
   * Process a qualifying pair
   */
  private async processPair(pair: any): Promise<void> {
    try {
      const tokenAddress = pair.baseToken.address.toLowerCase();
      
      // Mark as seen (cache for 5 minutes)
      this.seenTokens.add(tokenAddress);
      setTimeout(() => this.seenTokens.delete(tokenAddress), 5 * 60 * 1000);

      // Calculate liquidity in BNB
      const liquidityBNB = pair.liquidity?.quote 
        ? (pair.liquidity.quote / 1e18).toFixed(4)
        : '0';

      const newToken: NewToken = {
        address: tokenAddress,
        name: pair.baseToken.name,
        symbol: pair.baseToken.symbol,
        pairAddress: pair.pairAddress,
        liquidityBNB,
        timestamp: Date.now(),
        blockNumber: 0,
      };

      logger.info(
        `🔥 Hot token: ${pair.baseToken.symbol} | ` +
        `5m: ${pair.priceChange?.m5?.toFixed(2) || 0}% | ` +
        `Vol: $${(pair.volume?.h24 || 0).toLocaleString()} | ` +
        `Liq: $${(pair.liquidity?.usd || 0).toLocaleString()} | ` +
        `Buys: ${pair.txns?.m5?.buys || 0}`
      );

      // Trigger callback
      const callback = this.callbacks.get('onNewToken');
      if (callback) {
        await callback(newToken, pair);
      }

    } catch (error) {
      logger.error(`Error processing pair: ${error}`);
    }
  }

  /**
   * Register callback for new token events
   */
  registerCallback(event: string, callback: Function): void {
    this.callbacks.set(event, callback);
    logger.info(`Callback registered: ${event}`);
  }

  /**
   * Stop scanning
   */
  stopScanning(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    
    this.isScanning = false;
    this.seenTokens.clear();
    
    logger.info('DexScreener scanner stopped');
  }

  /**
   * Get scanning status
   */
  getStatus(): { isScanning: boolean; seenCount: number } {
    return {
      isScanning: this.isScanning,
      seenCount: this.seenTokens.size,
    };
  }
}
