import { BaseStrategy, Signal } from './BaseStrategy.js';
import { PriceOracle } from '../core/PriceOracle.js';
import { ContractScanner } from '../core/ContractScanner.js';
export interface EnterpriseSignal extends Signal {
    contractScore: number;
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    warnings: string[];
    shouldTrade: boolean;
}
export declare class EnterpriseStrategy extends BaseStrategy {
    private contractScanner;
    private minSafetyScore;
    private maxBuyTax;
    private maxSellTax;
    constructor(priceOracle: PriceOracle, contractScanner: ContractScanner, minSafetyScore?: number, maxBuyTax?: number, maxSellTax?: number);
    analyze(tokenIn: string, tokenOut: string): Promise<EnterpriseSignal>;
    private calculateRiskLevel;
    updateSafetyParams(minScore: number, maxBuyTax: number, maxSellTax: number): void;
}
//# sourceMappingURL=EnterpriseStrategy.d.ts.map