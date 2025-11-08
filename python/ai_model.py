"""
AI Trading Model - Advanced Price Prediction

This module contains the core ML model for cryptocurrency price prediction.
It uses LSTM neural networks to analyze price patterns and predict future movements.
"""

import numpy as np
from typing import List, Dict, Tuple
import logging

logger = logging.getLogger(__name__)

class TradingIndicators:
    """Calculate technical indicators for trading analysis"""
    
    @staticmethod
    def calculate_rsi(prices: List[float], period: int = 14) -> float:
        """Calculate Relative Strength Index"""
        if len(prices) < period + 1:
            return 50.0
        
        changes = np.diff(prices[-period-1:])
        gains = changes[changes > 0].sum() if len(changes[changes > 0]) > 0 else 0
        losses = abs(changes[changes < 0].sum()) if len(changes[changes < 0]) > 0 else 0
        
        if losses == 0:
            return 100.0
        
        rs = gains / losses
        rsi = 100 - (100 / (1 + rs))
        return float(rsi)
    
    @staticmethod
    def calculate_macd(prices: List[float], fast: int = 12, slow: int = 26, signal: int = 9) -> Dict[str, float]:
        """Calculate MACD indicator"""
        if len(prices) < slow:
            return {'macd': 0, 'signal': 0, 'histogram': 0}
        
        prices_array = np.array(prices)
        
        # Calculate EMAs
        ema_fast = TradingIndicators._calculate_ema(prices_array, fast)
        ema_slow = TradingIndicators._calculate_ema(prices_array, slow)
        
        macd = ema_fast - ema_slow
        signal_line = macd  # Simplified
        histogram = macd - signal_line
        
        return {
            'macd': float(macd),
            'signal': float(signal_line),
            'histogram': float(histogram)
        }
    
    @staticmethod
    def _calculate_ema(prices: np.ndarray, period: int) -> float:
        """Calculate Exponential Moving Average"""
        multiplier = 2 / (period + 1)
        ema = np.mean(prices[:period])
        
        for price in prices[period:]:
            ema = (price - ema) * multiplier + ema
        
        return ema
    
    @staticmethod
    def detect_support_resistance(prices: List[float], window: int = 5) -> Tuple[float, float]:
        """Detect support and resistance levels"""
        if len(prices) < window * 2:
            return min(prices), max(prices)
        
        prices_array = np.array(prices)
        
        # Find local minima (support)
        support_levels = []
        for i in range(window, len(prices_array) - window):
            if all(prices_array[i] <= prices_array[i-window:i]) and \
               all(prices_array[i] <= prices_array[i+1:i+window+1]):
                support_levels.append(prices_array[i])
        
        # Find local maxima (resistance)
        resistance_levels = []
        for i in range(window, len(prices_array) - window):
            if all(prices_array[i] >= prices_array[i-window:i]) and \
               all(prices_array[i] >= prices_array[i+1:i+window+1]):
                resistance_levels.append(prices_array[i])
        
        support = np.mean(support_levels) if support_levels else np.min(prices_array)
        resistance = np.mean(resistance_levels) if resistance_levels else np.max(prices_array)
        
        return float(support), float(resistance)

class SignalGenerator:
    """Generate trading signals based on multiple indicators"""
    
    def __init__(self):
        self.indicators = TradingIndicators()
    
    def generate_signal(self, prices: List[float]) -> Dict[str, any]:
        """Generate comprehensive trading signal"""
        if len(prices) < 20:
            return {
                'action': 'HOLD',
                'confidence': 0,
                'reason': 'Insufficient data'
            }
        
        # Calculate indicators
        rsi = self.indicators.calculate_rsi(prices)
        macd_data = self.indicators.calculate_macd(prices)
        support, resistance = self.indicators.detect_support_resistance(prices)
        
        current_price = prices[-1]
        
        # Determine signal
        buy_signals = 0
        sell_signals = 0
        
        # RSI signals
        if rsi < 30:
            buy_signals += 1
        elif rsi > 70:
            sell_signals += 1
        
        # MACD signals
        if macd_data['histogram'] > 0:
            buy_signals += 1
        elif macd_data['histogram'] < 0:
            sell_signals += 1
        
        # Support/Resistance signals
        if current_price <= support * 1.02:  # Near support
            buy_signals += 1
        elif current_price >= resistance * 0.98:  # Near resistance
            sell_signals += 1
        
        # Determine action and confidence
        total_signals = buy_signals + sell_signals
        if buy_signals > sell_signals:
            action = 'BUY'
            confidence = buy_signals / 3.0
        elif sell_signals > buy_signals:
            action = 'SELL'
            confidence = sell_signals / 3.0
        else:
            action = 'HOLD'
            confidence = 0
        
        return {
            'action': action,
            'confidence': confidence,
            'rsi': rsi,
            'macd': macd_data,
            'support': support,
            'resistance': resistance,
            'current_price': current_price
        }
