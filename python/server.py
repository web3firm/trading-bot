import numpy as np
from flask import Flask, request, jsonify
from sklearn.preprocessing import MinMaxScaler
from sklearn.linear_model import LinearRegression
from collections import deque
import logging

app = Flask(__name__)
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class PricePredictionModel:
    def __init__(self, sequence_length=10):
        self.sequence_length = sequence_length
        self.scaler = MinMaxScaler()
        self.model = LinearRegression()
        self.price_history = deque(maxlen=100)
        self.is_trained = False
        
    def _build_model(self):
        """Build Linear Regression model for price prediction"""
        return LinearRegression()
    
    def prepare_data(self, prices):
        """Prepare price data for prediction"""
        if len(prices) < self.sequence_length:
            return None, None
            
        # Scale the data
        scaled_prices = self.scaler.fit_transform(np.array(prices).reshape(-1, 1))
        
        # Create sequences
        X = []
        for i in range(len(scaled_prices) - self.sequence_length):
            X.append(scaled_prices[i:i + self.sequence_length])
        
        return np.array(X), scaled_prices
    
    def train(self, prices, epochs=10):
        """Train the model with historical prices"""
        if len(prices) < self.sequence_length + 1:
            return False
        
        # Prepare data for linear regression
        X = []
        y = []
        for i in range(len(prices) - self.sequence_length):
            X.append(list(range(i, i + self.sequence_length)))
            y.append(prices[i + self.sequence_length])
        
        X = np.array(X)
        y = np.array(y)
        
        # Train model
        self.model.fit(X, y)
        self.is_trained = True
        logger.info("Model trained successfully")
        return True
    
    def predict(self, prices):
        """Predict next price and direction"""
        if len(prices) < self.sequence_length:
            return None
        
        # Prepare last sequence
        scaled_prices = self.scaler.fit_transform(np.array(prices).reshape(-1, 1))
        last_sequence = scaled_prices[-self.sequence_length:].reshape(1, self.sequence_length, 1)
        
        # Predict
        scaled_prediction = self.model.predict(last_sequence, verbose=0)
        prediction = self.scaler.inverse_transform(scaled_prediction)[0][0]
        
        # Determine direction and confidence
        current_price = prices[-1]
        price_change = (prediction - current_price) / current_price
        
        direction = 'up' if price_change > 0 else 'down'
        confidence = min(abs(price_change) * 10, 1.0)  # Scale confidence
        
        return {
            'predicted_price': float(prediction),
            'current_price': float(current_price),
            'direction': direction,
            'confidence': float(confidence),
            'price_change_percent': float(price_change * 100)
        }

# Initialize model
predictor = PricePredictionModel()

@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint"""
    return jsonify({'status': 'healthy'})

@app.route('/predict', methods=['POST'])
def predict():
    """Predict next price movement"""
    try:
        data = request.get_json()
        prices = data.get('prices', [])
        
        if len(prices) < predictor.sequence_length:
            return jsonify({
                'error': f'Need at least {predictor.sequence_length} price points'
            }), 400
        
        # Auto-train if we have enough data
        if len(prices) >= 30:
            predictor.train(prices[-50:], epochs=5)
        
        # Make prediction
        result = predictor.predict(prices)
        
        if result is None:
            return jsonify({'error': 'Prediction failed'}), 500
        
        logger.info(f"Prediction: {result['direction']} with {result['confidence']:.2f} confidence")
        return jsonify(result)
        
    except Exception as e:
        logger.error(f"Error in prediction: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/train', methods=['POST'])
def train():
    """Train model with historical data"""
    try:
        data = request.get_json()
        prices = data.get('prices', [])
        epochs = data.get('epochs', 10)
        
        if len(prices) < 30:
            return jsonify({'error': 'Need at least 30 price points for training'}), 400
        
        success = predictor.train(prices, epochs=epochs)
        
        if success:
            return jsonify({'status': 'trained', 'epochs': epochs})
        else:
            return jsonify({'error': 'Training failed'}), 500
            
    except Exception as e:
        logger.error(f"Error in training: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/analyze', methods=['POST'])
def analyze():
    """Analyze price trends and patterns"""
    try:
        data = request.get_json()
        prices = data.get('prices', [])
        
        if len(prices) < 10:
            return jsonify({'error': 'Need at least 10 price points'}), 400
        
        prices_array = np.array(prices)
        
        # Calculate various indicators
        volatility = np.std(prices_array) / np.mean(prices_array)
        
        # Trend detection
        if len(prices) >= 20:
            recent_avg = np.mean(prices_array[-10:])
            older_avg = np.mean(prices_array[-20:-10])
            trend = 'uptrend' if recent_avg > older_avg else 'downtrend'
        else:
            trend = 'sideways'
        
        # Momentum
        momentum = (prices[-1] - prices[0]) / prices[0] * 100
        
        result = {
            'volatility': float(volatility),
            'trend': trend,
            'momentum': float(momentum),
            'current_price': float(prices[-1]),
            'min_price': float(np.min(prices_array)),
            'max_price': float(np.max(prices_array)),
            'avg_price': float(np.mean(prices_array))
        }
        
        logger.info(f"Analysis: {trend} trend, {volatility:.4f} volatility")
        return jsonify(result)
        
    except Exception as e:
        logger.error(f"Error in analysis: {str(e)}")
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    logger.info("Starting AI Model Server on port 5000")
    app.run(host='0.0.0.0', port=5000, debug=False)
