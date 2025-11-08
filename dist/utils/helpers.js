export function calculateSharpeRatio(stats, riskFreeRate = 0.02) {
    if (stats.totalTrades === 0)
        return 0;
    const totalReturn = stats.totalProfit - stats.totalLoss;
    const avgReturn = totalReturn / stats.totalTrades;
    // Simple standard deviation calculation
    const variance = Math.pow(stats.totalProfit + stats.totalLoss, 2) / stats.totalTrades;
    const stdDev = Math.sqrt(variance);
    if (stdDev === 0)
        return 0;
    return (avgReturn - riskFreeRate) / stdDev;
}
export function calculateMaxDrawdown(profitHistory) {
    if (profitHistory.length === 0)
        return 0;
    let maxDrawdown = 0;
    let peak = profitHistory[0];
    for (const value of profitHistory) {
        if (value > peak) {
            peak = value;
        }
        const drawdown = ((peak - value) / peak) * 100;
        if (drawdown > maxDrawdown) {
            maxDrawdown = drawdown;
        }
    }
    return maxDrawdown;
}
export function calculateProfitFactor(stats) {
    if (stats.totalLoss === 0)
        return stats.totalProfit > 0 ? Infinity : 0;
    return stats.totalProfit / stats.totalLoss;
}
export function calculateExpectedValue(stats) {
    if (stats.totalTrades === 0)
        return 0;
    const winRate = stats.winningTrades / stats.totalTrades;
    const avgWin = stats.winningTrades > 0 ? stats.totalProfit / stats.winningTrades : 0;
    const avgLoss = stats.losingTrades > 0 ? stats.totalLoss / stats.losingTrades : 0;
    return (winRate * avgWin) - ((1 - winRate) * avgLoss);
}
export function isVolatile(prices, threshold = 0.05) {
    if (prices.length < 2)
        return false;
    const changes = [];
    for (let i = 1; i < prices.length; i++) {
        const change = Math.abs((prices[i] - prices[i - 1]) / prices[i - 1]);
        changes.push(change);
    }
    const avgChange = changes.reduce((a, b) => a + b, 0) / changes.length;
    return avgChange > threshold;
}
export function detectTrend(prices, period = 10) {
    if (prices.length < period)
        return 'SIDEWAYS';
    const recentPrices = prices.slice(-period);
    const firstHalf = recentPrices.slice(0, Math.floor(period / 2));
    const secondHalf = recentPrices.slice(Math.floor(period / 2));
    const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
    const change = ((secondAvg - firstAvg) / firstAvg) * 100;
    if (change > 2)
        return 'UPTREND';
    if (change < -2)
        return 'DOWNTREND';
    return 'SIDEWAYS';
}
//# sourceMappingURL=helpers.js.map