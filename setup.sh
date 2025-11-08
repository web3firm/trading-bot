#!/bin/bash

echo "🚀 Starting Trading Bot Setup..."

# Install Node.js dependencies
echo "📦 Installing Node.js dependencies..."
npm install

# Create Python virtual environment if it doesn't exist
if [ ! -d "venv" ]; then
    echo "🐍 Creating Python virtual environment..."
    python3 -m venv venv
fi

# Install Python dependencies in virtual environment
echo "🐍 Installing Python dependencies..."
source venv/bin/activate
pip install --upgrade pip
pip install -r python/requirements.txt
deactivate

echo "✅ Setup complete!"
echo ""
echo "📝 Next steps:"
echo "1. Configure your .env file with your credentials"
echo "2. Review config/config.json for trading parameters"
echo "3. Start AI server: ./start-ai.sh (in separate terminal)"
echo "4. Start bot: npm run dev"
echo ""
echo "📱 Telegram Commands:"
echo "  /help - Show all commands"
echo "  /starttrading - Begin automated trading"
echo "  /status - Check bot status"
