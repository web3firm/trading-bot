#!/bin/bash

# Activate virtual environment
#!/bin/bash

# Start AI server in background
echo "🤖 Starting AI Model Server..."
source venv/bin/activate
python python/server.py &
AI_PID=$!

# Wait for AI server to start
sleep 3

# Start trading bot
echo "🚀 Starting Trading Bot..."
npm run dev

# Cleanup on exit
trap "kill $AI_PID; deactivate" EXIT
