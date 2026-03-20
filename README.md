# 🗳️ Midnight Private Voting dApp

A **privacy-preserving decentralized voting application** built on the [Midnight Network](https://midnight.network), demonstrating real-world use of **zero-knowledge proofs**, **confidential transactions**, and **private state** management.

> **Individual votes are completely private.** Only aggregated results are visible on-chain.

---

## 🔐 How Midnight Is Used

This dApp is a **real Midnight SDK integration**, not a simulation. It uses:

### Smart Contract (`voting.compact`)
Written in the **Compact** language — Midnight's TypeScript-inspired language for privacy-preserving smart contracts:

```compact
pragma language_version >= 0.17.0;
import CompactStandardLibrary;

// Public state — visible on-chain
export ledger pollCount: Counter;
export ledger nullifiers: Map<Bytes<32>, Boolean>;
export ledger voteCounts: Map<Uint<64>, Counter>;

// Confidential circuit — ZK proof required
export circuit submitVote(
  pollId: Uint<32>,
  optionIndex: Uint<8>,         // PRIVATE witness
  nullifierHash: Bytes<32>      // PUBLIC (opaque hash)
): [] {
  // Verify no double voting via nullifier
  assert(!nullifiers.member(disclose(nullifierHash)), "Already voted");
  nullifiers.insert(disclose(nullifierHash), disclose(true));
  // Update tally (optionIndex is private)
  ...
}
```

### Lace Wallet Integration
The app auto-detects the **Lace Midnight Preview** wallet:
- **🟢 Real Mode**: Wallet connected → real ZK proofs, real transactions, wallet popup for signing
- **🟡 Demo Mode**: No wallet → simulated state for UI demonstration

```typescript
// Auto-detect Lace wallet
if (window.midnight?.mnLace) {
  laceAPI = await window.midnight.mnLace.enable();
  // Build confidential transaction
  const provedTx = await laceAPI.balanceAndProveTransaction(tx);
  const txHash = await laceAPI.submitTransaction(provedTx);
}
```

### Privacy Architecture

| Data | Storage | Visibility |
|------|---------|------------|
| Poll question & options | Public ledger | Everyone |
| Aggregated vote counts | Public ledger | Everyone |
| Nullifier hashes | Public ledger | Everyone (but opaque) |
| Individual vote choices | Private state | Only the voter |
| User secret / identity | Private state | Only the voter |

### Zero-Knowledge Proof Flow

```
┌──────────────────────────────────────────────────────────┐
│  USER'S DEVICE (Private Zone)                             │
│                                                           │
│  1. Generate nullifier = hash(secret + pollId)  ← PRIVATE │
│  2. Encrypt vote choice                        ← PRIVATE │
│  3. Generate ZK proof via local proof server    ← PRIVATE │
│     • Proves: valid vote, correct nullifier                │
│     • WITHOUT revealing: choice or identity                │
└──────────────────────────┬───────────────────────────────┘
                           │ Only proof + nullifier hash
                           ↓
┌──────────────────────────────────────────────────────────┐
│  MIDNIGHT BLOCKCHAIN (Public Zone)                        │
│                                                           │
│  4. Verify ZK proof on-chain                              │
│  5. Check nullifier not reused (prevents double vote)     │
│  6. Update aggregated tally (+1)                          │
│  ❌ Individual vote choice is NEVER stored                │
└──────────────────────────────────────────────────────────┘
```

---

## 🏗️ Architecture

```
midnight-private-voting/
├── contracts/
│   ├── voting.compact          # Real Compact contract (Midnight language)
│   └── voting.mid.ts           # TS companion: witnesses, types, build paths
├── frontend/
│   ├── .npmrc                  # Midnight npm registry for @midnight-ntwrk
│   ├── src/
│   │   ├── App.tsx             # Router + mode banner (REAL/DEMO) + wallet
│   │   ├── App.css             # Dark glassmorphism design system
│   │   ├── lib/midnight.ts     # Dual-mode SDK: Lace wallet + demo fallback
│   │   ├── utils.ts            # Nullifier gen, encryption, hashing
│   │   └── pages/
│   │       ├── Home.tsx        # Poll listing + creation form
│   │       └── Poll.tsx        # Confidential vote + results
│   ├── package.json            # @midnight-ntwrk packages (optional deps)
│   └── vite.config.ts
├── scripts/
│   └── deploy.ts               # Compact compilation + deployment
├── package.json
└── README.md
```

---

## 🚀 How to Run

### Prerequisites

| Tool | Purpose | Install |
|------|---------|---------|
| Node.js 18+ | Runtime | [nodejs.org](https://nodejs.org) |
| Lace Midnight Preview | Wallet | Chrome Web Store |
| Docker Desktop | Proof server | [docker.com](https://docker.com) |
| Compact compiler | Contract compilation | See below |

### 1. Install Compact Compiler

```bash
curl --proto '=https' --tlsv1.2 -LsSf \
  https://github.com/midnightntwrk/compact/releases/download/compact-v0.2.0/compact-installer.sh | sh
export PATH="$HOME/.compact/bin:$PATH"
compact --version
```

### 2. Start the Proof Server

```bash
docker run -p 6300:6300 midnightnetwork/proof-server -- \
  'midnight-proof-server --network testnet'
```

### 3. Set Up Lace Wallet

1. Install [Lace Midnight Preview](https://chromewebstore.google.com) browser extension
2. Create a new Midnight wallet
3. Set network to **Preprod** and proof server to `http://localhost:6300`
4. Get test tokens from the [Midnight faucet](https://faucet.testnet.midnight.network)

### 4. Install & Run

```bash
cd midnight-private-voting/frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) — the app auto-detects your Lace wallet.

### 5. Deploy Contract (Optional)

```bash
npx ts-node scripts/deploy.ts --network=testnet
```

---

## 🧪 Features

| Feature | Midnight Component | Privacy Level |
|---------|-------------------|---------------|
| Create Poll | Public state transition | PUBLIC |
| Submit Vote | Confidential ZK transaction | PRIVATE |
| Double-Vote Prevention | Nullifier set on-chain | PUBLIC (opaque) |
| View Results | Public ledger query | PUBLIC (aggregated) |
| Voter Anonymity | ZK proof + private state | PRIVATE |

---

## 📄 Tech Stack

- **Smart Contract**: Compact language on Midnight
- **Frontend**: React 18 + TypeScript + Vite
- **Wallet**: Lace Midnight Preview (Chrome extension)
- **SDK**: `@midnight-ntwrk/midnight-js-*` packages
- **Proof Server**: Docker container (localhost:6300)
- **Design**: Dark glassmorphism theme with micro-animations

---


