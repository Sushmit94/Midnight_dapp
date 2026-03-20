import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import Home from './pages/Home';
import Poll from './pages/Poll';
import {
  initializeMidnightProvider,
  getWalletAddress,
  getConnectionStatus,
  getAppMode,
  isLaceWalletAvailable,
  type AppMode,
  type ConnectionStatus,
} from './lib/midnight';
import { truncateHash } from './utils';
import './App.css';

/**
 * Main Application Component
 *
 * Handles:
 *   - Midnight provider initialization (auto-detects Lace wallet)
 *   - Mode indicator: REAL (🟢) vs DEMO (🟡) mode
 *   - Wallet connection status in the navbar
 *   - Route setup for Home and Poll pages
 */
export default function App() {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [address, setAddress] = useState<string | null>(null);
  const [mode, setMode] = useState<AppMode>('demo');
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    connectMidnight();
  }, []);

  async function connectMidnight() {
    setInitializing(true);
    try {
      const result = await initializeMidnightProvider();
      setStatus(result);
      setAddress(getWalletAddress());
      setMode(getAppMode());
    } catch (error) {
      console.error('Midnight initialization error:', error);
      setStatus('error');
    }
    setInitializing(false);
  }

  async function handleConnectWallet() {
    if (status === 'connected' && mode === 'real') return;
    await connectMidnight();
  }

  return (
    <BrowserRouter>
      <div className="app">
        {/* Mode Banner */}
        {!initializing && (
          <div
            className={`mode-banner ${mode === 'real' ? 'mode-real' : 'mode-demo'}`}
          >
            {mode === 'real' ? (
              <>
                🟢 <strong>REAL MODE</strong> — Connected to Midnight testnet
                via Lace wallet. Transactions use real ZK proofs.
              </>
            ) : (
              <>
                🟡 <strong>DEMO MODE</strong> — Lace wallet not detected.
                Using simulated state.{' '}
                <a
                  href="https://midnight.network"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'inherit', textDecoration: 'underline' }}
                >
                  Install Lace Midnight Preview
                </a>{' '}
                for real blockchain transactions.
              </>
            )}
          </div>
        )}

        {/* Navbar */}
        <nav className="navbar">
          <div className="container navbar-content">
            <Link to="/" className="navbar-brand">
              <span className="navbar-logo">🗳️</span>
              <span className="navbar-title">Midnight Vote</span>
              <span className={`badge ${mode === 'real' ? 'badge-real' : 'badge-demo'}`}>
                {mode === 'real' ? '🟢 REAL' : 'ZK-PRIVATE'}
              </span>
            </Link>

            <div className="navbar-links">
              <Link to="/" className="navbar-link">
                Polls
              </Link>
            </div>

            <div className="navbar-wallet">
              {initializing ? (
                <div className="wallet-status connecting">
                  <span className="spinner" />
                  <span>Detecting wallet...</span>
                </div>
              ) : status === 'connected' && address ? (
                <div
                  className={`wallet-status connected ${mode === 'real' ? 'wallet-real' : ''}`}
                  title={`Mode: ${mode.toUpperCase()} | Address: ${address}`}
                >
                  <span className="wallet-dot" />
                  <span className="wallet-address">
                    {truncateHash(address, 8, 6)}
                  </span>
                </div>
              ) : (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={handleConnectWallet}
                >
                  {isLaceWalletAvailable()
                    ? 'Connect Lace'
                    : 'Connect Wallet'}
                </button>
              )}
            </div>
          </div>
        </nav>

        {/* Main Content */}
        <main className="container main-content">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/poll/:pollId" element={<Poll />} />
          </Routes>
        </main>

        {/* Footer */}
        <footer className="footer">
          <div className="container">
            <div className="footer-content">
              <span className="footer-brand">
                Midnight Private Voting · Built on Midnight Network
              </span>
              <span className="footer-mode">
                Mode: <strong>{mode.toUpperCase()}</strong> |{' '}
                {mode === 'real'
                  ? 'Lace wallet connected'
                  : 'Simulated providers'}
              </span>
              <span className="footer-links">
                <a
                  href="https://midnight.network"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Midnight
                </a>
                <a
                  href="https://docs.midnight.network"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Docs
                </a>
                <a
                  href="https://github.com"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  GitHub
                </a>
              </span>
            </div>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
}
