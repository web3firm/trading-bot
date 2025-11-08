# 🤖 Trading Bot - Production Deployment Guide

## 🚀 Quick Start

### Deploy the Bot
```bash
cd /root/trading-bot
./deploy.sh
```

### Alternative Commands
```bash
npm run deploy        # Same as ./deploy.sh
./start.sh           # Quick restart
npm run pm2:start    # Start with PM2
```

## 📊 Management Commands

### View Status
```bash
pm2 status                # Overall status
pm2 show trading-bot      # Detailed info
pm2 monit                 # Live monitoring dashboard
```

### View Logs
```bash
pm2 logs trading-bot            # Live tail logs
pm2 logs trading-bot --lines 100  # Last 100 lines
pm2 logs trading-bot --err        # Error logs only
npm run pm2:logs                  # Shortcut
```

### Control Bot
```bash
pm2 restart trading-bot     # Restart bot
pm2 stop trading-bot        # Stop bot
pm2 start trading-bot       # Start bot
pm2 delete trading-bot      # Remove from PM2
```

### Log Files
- Output: `/root/trading-bot/logs/output.log`
- Errors: `/root/trading-bot/logs/error.log`
- Combined: `/root/trading-bot/logs/combined.log`

## 🔧 Configuration

### Edit Config
```bash
nano config/config.json
```

### Edit Environment Variables
```bash
nano .env
```

### Apply Changes
```bash
npm run build              # Rebuild after code changes
pm2 restart trading-bot    # Restart to apply changes
```

## 🎯 Features

### Active Scanners
- ✅ **DexScreener**: Monitors trending WBNB pairs (30 second intervals)
- ✅ **Chain Scanner**: Detects new token deployments (real-time)
- ✅ **Multi-Strategy Analysis**: Enterprise + AI + Risk Management

### Safety Features
- Contract analysis (safety score 0-100)
- Honeypot detection
- Liquidity verification
- Tax checks (buy/sell)
- Ownership verification

### Trading Parameters
- **Max Positions**: 10 concurrent positions
- **Trade Amount**: 0.01 BNB per trade
- **Stop Loss**: 5%
- **Take Profit**: 10%
- **Min Safety Score**: 60/100

## 📱 Telegram Bot

### Commands
- `/start` - Bot status
- `/balance` - Wallet balance
- `/stats` - Trading statistics
- `/config` - View configuration
- `/positions` - Active positions

### Telegram Chat ID
Current: `1674347811`
Bot: `@Tamiltebot`

## 🔄 Auto-Start on Reboot

The bot is configured to auto-start on server reboot via systemd.

### Check Auto-Start Status
```bash
systemctl status pm2-root
```

### Disable Auto-Start
```bash
pm2 unstartup systemd
```

### Re-enable Auto-Start
```bash
pm2 startup systemd
pm2 save
```

## 🐛 Troubleshooting

### Bot Not Starting
```bash
pm2 logs trading-bot --err    # Check error logs
pm2 restart trading-bot       # Try restart
```

### Check if Bot is Running
```bash
pm2 status
ps aux | grep "node dist/index.js"
```

### Kill All Instances (Emergency)
```bash
pkill -f "node dist/index.js"
pm2 delete trading-bot
```

### Rebuild from Scratch
```bash
npm run clean
npm install
npm run build
./deploy.sh
```

## 📈 Monitoring

### Resource Usage
```bash
pm2 monit              # Interactive monitoring
pm2 status             # Quick status
htop                   # Server resources
```

### Trading Activity
```bash
# Follow logs in real-time
pm2 logs trading-bot | grep -E "Analyzing|BUY|SELL"

# Check token detections
pm2 logs trading-bot | grep "New token"

# Monitor DexScreener activity
pm2 logs trading-bot | grep "DexScreener"
```

## 🎯 Current Status

**Deployment**: ✅ ACTIVE
**Mode**: Production (PM2)
**Auto-Restart**: Enabled
**Auto-Start on Reboot**: Enabled
**Scanners**: DexScreener + ChainScanner
**Telegram**: Connected

## 📝 Update Workflow

1. Edit code in `src/` directory
2. Run `npm run build`
3. Run `pm2 restart trading-bot`
4. Check logs: `pm2 logs trading-bot`

## 🚨 Emergency Stop

```bash
pm2 stop trading-bot && pm2 save
```

## ✅ Health Check

```bash
# Quick health check
pm2 status && echo "✅ Bot Status: OK" || echo "❌ Bot Not Running"
```

---

**Last Updated**: November 8, 2025
**Bot Version**: 1.0.0
**Node Version**: 22.21.0
