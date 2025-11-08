#!/bin/bash

# Quick start script - stops old process and deploys
echo "🔄 Quick Deploy..."
pkill -f "node dist/index.js" 2>/dev/null || true
./deploy.sh
