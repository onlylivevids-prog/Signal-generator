// Signal Generator - Processes real Binance data and generates trading signals
class SignalGenerator {
    constructor() {
        this.signals = [];
        this.binanceAPI = 'https://api.binance.com/api/v3';
        this.pairs = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'SOLUSDT', 'DOGEUSDT', 'LTCUSDT', 'MATICUSDT', 'AVAXUSDT', 'LINKUSDT', 'FTMUSDT'];
    }

    // Fetch real price data from Binance
    async fetchPriceData(symbol, interval = '4h', limit = 100) {
        try {
            const url = `${this.binanceAPI}/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
            const response = await fetch(url);
            if (!response.ok) throw new Error(`API error: ${response.status}`);
            const data = await response.json();
            
            return data.map(candle => ({
                time: candle[0],
                open: parseFloat(candle[1]),
                high: parseFloat(candle[2]),
                low: parseFloat(candle[3]),
                close: parseFloat(candle[4]),
                volume: parseFloat(candle[7])
            }));
        } catch (error) {
            console.error(`Error fetching ${symbol}:`, error);
            return [];
        }
    }

    // Calculate RSI (Relative Strength Index)
    calculateRSI(closes, period = 14) {
        if (closes.length < period + 1) return 50;

        let gains = 0, losses = 0;
        for (let i = 1; i <= period; i++) {
            const diff = closes[closes.length - i] - closes[closes.length - i - 1];
            if (diff > 0) gains += diff;
            else losses += Math.abs(diff);
        }

        const avgGain = gains / period;
        const avgLoss = losses / period;
        const rs = avgGain / (avgLoss || 1);
        const rsi = 100 - (100 / (1 + rs));
        return Math.round(rsi * 10) / 10;
    }

    // Calculate MACD
    calculateMACD(closes) {
        const ema12 = this.calculateEMA(closes, 12);
        const ema26 = this.calculateEMA(closes, 26);
        const macd = ema12 - ema26;
        const signal = this.calculateEMA(closes.slice(-9), 9);
        const histogram = macd - signal;
        return { macd: Math.round(macd * 10000) / 10000, signal, histogram };
    }

    // Calculate EMA (Exponential Moving Average)
    calculateEMA(closes, period) {
        if (closes.length < period) return closes[closes.length - 1];
        
        const k = 2 / (period + 1);
        let ema = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
        
        for (let i = period; i < closes.length; i++) {
            ema = closes[i] * k + ema * (1 - k);
        }
        return ema;
    }

    // Calculate SMA (Simple Moving Average)
    calculateSMA(closes, period) {
        if (closes.length < period) return closes[closes.length - 1];
        return closes.slice(-period).reduce((a, b) => a + b, 0) / period;
    }

    // Calculate Bollinger Bands
    calculateBollingerBands(closes, period = 20, stdDev = 2) {
        const sma = this.calculateSMA(closes, period);
        const variance = closes.slice(-period).reduce((sum, val) => {
            return sum + Math.pow(val - sma, 2);
        }, 0) / period;
        const std = Math.sqrt(variance);
        
        return {
            upper: Math.round((sma + std * stdDev) * 100) / 100,
            middle: Math.round(sma * 100) / 100,
            lower: Math.round((sma - std * stdDev) * 100) / 100
        };
    }

    // Calculate Stochastic
    calculateStochastic(candles, period = 14) {
        const closes = candles.map(c => c.close);
        const lows = candles.map(c => c.low);
        const highs = candles.map(c => c.high);

        const recentCandles = candles.slice(-period);
        const lowestLow = Math.min(...recentCandles.map(c => c.low));
        const highestHigh = Math.max(...recentCandles.map(c => c.high));
        
        const k = ((closes[closes.length - 1] - lowestLow) / (highestHigh - lowestLow)) * 100 || 50;
        return Math.round(k);
    }

    // Generate signal based on indicators
    generateSignal(pair, candles) {
        const closes = candles.map(c => c.close);
        
        // Get indicators
        const rsi = this.calculateRSI(closes, 14);
        const macd = this.calculateMACD(closes);
        const sma20 = this.calculateSMA(closes, 20);
        const sma50 = this.calculateSMA(closes, 50);
        const bb = this.calculateBollingerBands(closes, 20);
        const stochastic = this.calculateStochastic(candles, 14);
        
        const currentPrice = closes[closes.length - 1];
        const previousPrice = closes[closes.length - 2] || currentPrice;
        const change = ((currentPrice - previousPrice) / previousPrice) * 100;

        // Signal scoring
        let buyScore = 0;
        let sellScore = 0;
        const maxScore = 10;

        // RSI signals
        if (rsi < 30) buyScore += 2;
        if (rsi > 70) sellScore += 2;
        if (rsi > 40 && rsi < 60) buyScore += 1;

        // MACD signals
        if (macd.histogram > 0 && macd.macd > macd.signal) buyScore += 2;
        if (macd.histogram < 0 && macd.macd < macd.signal) sellScore += 2;

        // Moving Average signals
        if (sma20 > sma50) buyScore += 2;
        if (sma20 < sma50) sellScore += 2;

        // Bollinger Bands signals
        if (currentPrice < bb.lower) buyScore += 1;
        if (currentPrice > bb.upper) sellScore += 1;
        if (currentPrice > bb.middle) buyScore += 0.5;

        // Stochastic signals
        if (stochastic < 20) buyScore += 1;
        if (stochastic > 80) sellScore += 1;

        // Determine signal
        let signal = 'NEUTRAL';
        let strength = 50;

        if (buyScore > sellScore && buyScore > 4) {
            signal = 'BUY';
            strength = Math.min(95, 50 + (buyScore * 5));
        } else if (sellScore > buyScore && sellScore > 4) {
            signal = 'SELL';
            strength = Math.min(95, 50 + (sellScore * 5));
        } else {
            strength = 50 + ((buyScore - sellScore) * 2);
        }

        const entryPrice = currentPrice;
        const target = signal === 'BUY' 
            ? entryPrice * (1 + (strength / 100) * 0.05)
            : entryPrice * (1 - (strength / 100) * 0.05);
        const stopLoss = signal === 'BUY'
            ? entryPrice * 0.98
            : entryPrice * 1.02;

        return {
            symbol: pair,
            price: Math.round(currentPrice * 10000) / 10000,
            change: Math.round(change * 100) / 100,
            signal,
            strength: Math.round(strength),
            entryPrice: Math.round(entryPrice * 10000) / 10000,
            target: Math.round(target * 10000) / 10000,
            stopLoss: Math.round(stopLoss * 10000) / 10000,
            indicators: {
                rsi: Math.round(rsi * 10) / 10,
                macd: Math.round(macd.macd * 10000) / 10000,
                sma20: Math.round(sma20 * 10000) / 10000,
                sma50: Math.round(sma50 * 10000) / 10000,
                stochastic: stochastic,
                bb: {
                    upper: Math.round(bb.upper * 10000) / 10000,
                    middle: Math.round(bb.middle * 10000) / 10000,
                    lower: Math.round(bb.lower * 10000) / 10000
                }
            }
        };
    }

    // Generate all signals
    async generateAllSignals() {
        console.log('🔄 Generating signals from real Binance data...');
        const signals = [];

        for (const pair of this.pairs) {
            try {
                const candles = await this.fetchPriceData(pair, '4h', 100);
                if (candles.length > 0) {
                    const signal = this.generateSignal(pair, candles);
                    signals.push(signal);
                    console.log(`✅ ${pair}: ${signal.signal} (Strength: ${signal.strength}%)`);
                }
            } catch (error) {
                console.error(`❌ Error processing ${pair}:`, error);
            }
        }

        // Sort by strength
        signals.sort((a, b) => b.strength - a.strength);
        
        return signals;
    }
}

// Export for use in other files
if (typeof module !== 'undefined' && module.exports) {
    module.exports = SignalGenerator;
}
