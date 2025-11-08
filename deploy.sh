#!/bin/bash

# Trading Bot Production Deployment Script
# This script deploys and manages the trading bot in production

set -e

BOT_DIR="/root/trading-bot"
LOG_DIR="$BOT_DIR/logs"

echo "🚀 Trading Bot Production Deployment"
echo "===================================="
echo ""

# Create logs directory if it doesn't exist
mkdir -p "$LOG_DIR"

cd "$BOT_DIR"

# Check if .env file exists
if [ ! -f .env ]; then
    echo "❌ Error: .env file not found!"
    echo "Please create .env file with required variables"
    exit 1
fi

# Build the project
echo "📦 Building TypeScript..."
npm run build

if [ $? -ne 0 ]; then
    echo "❌ Build failed!"
    exit 1
fi

echo "✅ Build successful!"
echo ""

# Stop existing PM2 process if running
echo "🛑 Stopping existing bot..."
pm2 stop trading-bot 2>/dev/null || echo "No existing bot to stop"
pm2 delete trading-bot 2>/dev/null || echo "No existing bot to delete"

# Start with PM2
echo "🚀 Starting bot with PM2..."
pm2 start ecosystem.config.cjs

# Save PM2 configuration
echo "💾 Saving PM2 configuration..."
pm2 save

# Setup PM2 startup script (auto-start on server reboot)
echo "⚙️  Setting up auto-start on reboot..."
pm2 startup systemd -u root --hp /root 2>/dev/null || true

echo ""
echo "✅ Deployment Complete!"
echo ""
echo "📊 Bot Status:"
pm2 status

echo ""
echo "📝 Useful Commands:"
echo "  pm2 status           - View bot status"
echo "  pm2 logs trading-bot - View live logs"
echo "  pm2 restart trading-bot - Restart bot"
echo "  pm2 stop trading-bot - Stop bot"
echo "  pm2 monit            - Monitor resources"
echo ""
