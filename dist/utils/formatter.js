export function formatNumber(num, decimals = 6) {
    return num.toFixed(decimals);
}
export function formatPercentage(num, decimals = 2) {
    return `${num > 0 ? '+' : ''}${num.toFixed(decimals)}%`;
}
export function formatEth(wei) {
    const ethValue = typeof wei === 'string' ? wei : wei.toString();
    return parseFloat(ethValue).toFixed(6);
}
export function formatUSD(amount) {
    return `$${amount.toFixed(2)}`;
}
export function formatTimestamp(timestamp) {
    return new Date(timestamp).toLocaleString();
}
export function shortenAddress(address) {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
export function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    if (days > 0)
        return `${days}d ${hours % 24}h`;
    if (hours > 0)
        return `${hours}h ${minutes % 60}m`;
    if (minutes > 0)
        return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
}
export function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
export function parseTokenAmount(amount, decimals = 18) {
    const parts = amount.split('.');
    const whole = parts[0] || '0';
    const fraction = (parts[1] || '').padEnd(decimals, '0').slice(0, decimals);
    return BigInt(whole + fraction);
}
//# sourceMappingURL=formatter.js.map