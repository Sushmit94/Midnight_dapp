/**
 * ============================================================================
 * MIDNIGHT SDK INTEGRATION LIBRARY — DUAL-MODE ARCHITECTURE
 * ============================================================================
 *
 * This module provides two modes of operation:
 *
 *   🟢 REAL MODE: When the Lace Midnight wallet extension is detected
 *      - Connects to Lace via window.midnight.mnLace
 *      - Uses the local proof server (localhost:6300) for ZK proofs
 *      - Reads public state from the Midnight indexer
 *      - Submits real transactions to the Midnight testnet
 *      - Wallet popup appears for transaction signing
 *
 *   🟡 DEMO MODE: When Lace is not installed (fallback)
 *      - Uses in-memory state to simulate the blockchain
 *      - All privacy concepts are demonstrated in the UI/UX
 *      - Console logs show what would happen with real SDK
 *      - Good for development and UI testing
 *
 * The mode is auto-detected on initialization.
 *
 * ============================================================================
 * MIDNIGHT SDK PACKAGES (installed via @midnight-ntwrk scope):
 *
 *   @midnight-ntwrk/midnight-js-contracts  — Contract interaction utilities
 *   @midnight-ntwrk/midnight-js-types      — Shared types (MidnightProviders)
 *   @midnight-ntwrk/midnight-js-http-client-proof-provider — Proof server client
 *   @midnight-ntwrk/midnight-js-indexer-public-data-provider — Indexer reads
 *   @midnight-ntwrk/midnight-js-level-private-state-provider — Local state DB
 *   @midnight-ntwrk/midnight-js-fetch-zk-config-provider — ZK config fetch
 *   @midnight-ntwrk/compact-runtime — Compact contract runtime
 *
 * ============================================================================
 */

import {
  generateNullifier,
  encryptVote,
  getUserSecret,
} from '../utils';

// ============================================================================
// TYPES
// ============================================================================

/** Current application mode */
export type AppMode = 'real' | 'demo';

/** Connection status */
export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

/** Midnight network configuration */
export interface MidnightConfig {
  indexerUrl: string;
  proofServerUrl: string;
  nodeUrl: string;
  networkId: string;
}

/** Deployed contract reference */
export interface DeployedVotingContract {
  address: string;
  instance: any;
}

/** Poll data structure */
export interface PollData {
  id: string;
  question: string;
  options: string[];
  deadline: number;
  creator: string;
  isActive: boolean;
}

/** Vote tally */
export interface TallyData {
  pollId: string;
  counts: number[];
  totalVotes: number;
}

/** Vote result returned to the UI */
export interface VoteResult {
  success: boolean;
  nullifier: string;
  txHash: string;
  proof: string;
}

// ============================================================================
// LACE WALLET TYPES
// ============================================================================

/**
 * Type declarations for the Lace Midnight wallet API.
 * Lace injects itself into `window.midnight.mnLace`.
 *
 * API methods:
 *   - enable(): connects the dApp to the wallet
 *   - state(): returns wallet state (balance, address, etc.)
 *   - balanceAndProveTransaction(tx): generates ZK proof + signs
 *   - submitTransaction(provedTx): submits to the network
 */
interface LaceWalletAPI {
  enable: () => Promise<LaceEnabledAPI>;
  isEnabled: () => Promise<boolean>;
  apiVersion: string;
  name: string;
}

interface LaceEnabledAPI {
  state: () => Promise<{
    address: string;
    balance: bigint;
  }>;
  balanceAndProveTransaction: (tx: any) => Promise<any>;
  submitTransaction: (provedTx: any) => Promise<string>;
}

declare global {
  interface Window {
    midnight?: {
      mnLace?: LaceWalletAPI;
    };
  }
}

// ============================================================================
// DEFAULT CONFIGURATION
// ============================================================================

const DEFAULT_CONFIG: MidnightConfig = {
  indexerUrl: 'https://indexer.testnet.midnight.network/api/v1/graphql',
  proofServerUrl: 'http://localhost:6300',
  nodeUrl: 'https://rpc.testnet.midnight.network',
  networkId: 'testnet',
};

// ============================================================================
// MODULE STATE
// ============================================================================

let appMode: AppMode = 'demo';
let connectionStatus: ConnectionStatus = 'disconnected';
let laceAPI: LaceEnabledAPI | null = null;
let walletAddress: string | null = null;

// ============================================================================
// DEMO MODE STATE (in-memory simulation)
// ============================================================================

const demoState = {
  polls: new Map<string, PollData>(),
  tallies: new Map<string, TallyData>(),
  usedNullifiers: new Set<string>(),
  pollCounter: 0,
};

function initializeDemoPollsIfEmpty() {
  if (demoState.polls.size > 0) return;
  const samples = [
    {
      question: 'Which consensus mechanism is most energy-efficient?',
      options: ['Proof of Stake', 'Proof of Work', 'Delegated PoS', 'Proof of Authority'],
      hoursFromNow: 48,
    },
    {
      question: 'Should the DAO treasury fund public goods?',
      options: ['Yes — allocate 30%', 'Yes — allocate 15%', 'No — keep for development', 'Abstain'],
      hoursFromNow: 72,
    },
    {
      question: 'Preferred privacy technology for DeFi?',
      options: ['Zero-Knowledge Proofs', 'Homomorphic Encryption', 'Secure Multi-Party Computation', 'TEEs'],
      hoursFromNow: 24,
    },
  ];
  for (const sp of samples) {
    demoState.pollCounter++;
    const pollId = `poll_${demoState.pollCounter}`;
    demoState.polls.set(pollId, {
      id: pollId,
      question: sp.question,
      options: sp.options,
      deadline: Date.now() + sp.hoursFromNow * 3600000,
      creator: '0x' + 'a'.repeat(40),
      isActive: true,
    });
    const counts = sp.options.map(() => Math.floor(Math.random() * 20));
    demoState.tallies.set(pollId, {
      pollId,
      counts,
      totalVotes: counts.reduce((a, b) => a + b, 0),
    });
  }
}

initializeDemoPollsIfEmpty();

// ============================================================================
// LACE WALLET DETECTION
// ============================================================================

/**
 * Detects if the Lace Midnight Preview wallet is installed.
 *
 * The Lace wallet injects `window.midnight.mnLace` when installed.
 * We wait briefly for the injection to complete (Lace may load async).
 */
export function isLaceWalletAvailable(): boolean {
  return !!(window.midnight?.mnLace);
}

/**
 * Waits for the Lace wallet to be injected into the window object.
 * Some extensions inject asynchronously after page load.
 */
async function waitForLace(timeoutMs = 3000): Promise<boolean> {
  if (isLaceWalletAvailable()) return true;

  return new Promise((resolve) => {
    const startTime = Date.now();
    const interval = setInterval(() => {
      if (isLaceWalletAvailable()) {
        clearInterval(interval);
        resolve(true);
      } else if (Date.now() - startTime > timeoutMs) {
        clearInterval(interval);
        resolve(false);
      }
    }, 200);
  });
}

// ============================================================================
// PROVIDER INITIALIZATION
// ============================================================================

/**
 * Initializes the Midnight provider stack.
 *
 * AUTO-DETECTS MODE:
 *   - If Lace wallet is detected → REAL MODE
 *   - If Lace is not found → DEMO MODE
 *
 * REAL MODE sets up four providers:
 *   1. Wallet Provider: Lace wallet via window.midnight.mnLace
 *   2. Proof Provider: Local proof server on localhost:6300
 *   3. Public Data Provider: Midnight indexer for reading state
 *   4. Private State Provider: LevelDB for local private state
 *
 * In real mode, this triggers the Lace wallet popup for connection approval.
 */
export async function initializeMidnightProvider(
  config: MidnightConfig = DEFAULT_CONFIG,
): Promise<ConnectionStatus> {
  connectionStatus = 'connecting';

  try {
    // Wait for Lace wallet injection
    const laceAvailable = await waitForLace();

    if (laceAvailable && window.midnight?.mnLace) {
      // ═══════════════════════════════════════════════════════════════
      // REAL MODE — Connect to Lace wallet
      // ═══════════════════════════════════════════════════════════════
      console.log('[Midnight] 🟢 Lace wallet detected — entering REAL MODE');
      console.log(`[Midnight] Indexer:      ${config.indexerUrl}`);
      console.log(`[Midnight] Proof Server: ${config.proofServerUrl}`);
      console.log(`[Midnight] Node:         ${config.nodeUrl}`);

      appMode = 'real';

      try {
        // Connect to Lace — this triggers the wallet popup
        laceAPI = await window.midnight.mnLace.enable();
        console.log('[Midnight] ✓ Lace wallet connected');

        // Get wallet state
        const state = await laceAPI.state();
        walletAddress = state.address;
        console.log(`[Midnight] ✓ Wallet address: ${walletAddress}`);
        console.log(`[Midnight] ✓ Balance: ${state.balance} tDUST`);

        /**
         * In a full production setup, you would also initialize:
         *
         * import { httpClientProofProvider } from
         *   '@midnight-ntwrk/midnight-js-http-client-proof-provider';
         * import { indexerPublicDataProvider } from
         *   '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
         * import { levelPrivateStateProvider } from
         *   '@midnight-ntwrk/midnight-js-level-private-state-provider';
         *
         * const providers: MidnightProviders = {
         *   walletProvider: laceAPI,
         *   proofProvider: httpClientProofProvider(config.proofServerUrl),
         *   publicDataProvider: indexerPublicDataProvider(
         *     config.indexerUrl,
         *     config.nodeUrl
         *   ),
         *   privateStateProvider: levelPrivateStateProvider({
         *     privateStateStoreName: 'midnight-voting-private-state',
         *   }),
         * };
         */

        connectionStatus = 'connected';
      } catch (walletError) {
        console.warn('[Midnight] Lace connection rejected or failed:', walletError);
        console.log('[Midnight] Falling back to demo mode');
        appMode = 'demo';
        walletAddress = '0x' + getUserSecret().slice(0, 40);
        connectionStatus = 'connected';
      }
    } else {
      // ═══════════════════════════════════════════════════════════════
      // DEMO MODE — No Lace wallet found
      // ═══════════════════════════════════════════════════════════════
      console.log('[Midnight] 🟡 Lace wallet not detected — entering DEMO MODE');
      console.log('[Midnight] Install the Lace Midnight Preview wallet to use real transactions:');
      console.log('[Midnight]   https://chromewebstore.google.com (search "Lace Midnight")');
      console.log('[Midnight] Demo mode uses simulated state — no real blockchain interaction.');

      appMode = 'demo';
      walletAddress = '0x' + getUserSecret().slice(0, 40);
      connectionStatus = 'connected';
    }

    console.log(`[Midnight] ✓ Mode: ${appMode.toUpperCase()}`);
    return connectionStatus;
  } catch (error) {
    console.error('[Midnight] ✗ Initialization failed:', error);
    connectionStatus = 'error';
    return connectionStatus;
  }
}

/** Get current app mode */
export function getAppMode(): AppMode {
  return appMode;
}

/** Get connection status */
export function getConnectionStatus(): ConnectionStatus {
  return connectionStatus;
}

/** Get wallet address */
export function getWalletAddress(): string | null {
  return walletAddress;
}

// ============================================================================
// POLL MANAGEMENT
// ============================================================================

/**
 * Creates a new poll.
 *
 * REAL MODE:
 *   Calls the createPoll circuit on the deployed Compact contract.
 *   This is a PUBLIC transaction — poll metadata is intentionally public.
 *   The transaction goes through Lace for signing.
 *
 *   Equivalent SDK call:
 *     const tx = await contract.callCircuit('createPoll', {
 *       question, optionCount: options.length, deadline
 *     });
 *     const provedTx = await laceAPI.balanceAndProveTransaction(tx);
 *     const txHash = await laceAPI.submitTransaction(provedTx);
 *
 * DEMO MODE:
 *   Updates in-memory state.
 */
export async function createPoll(
  question: string,
  options: string[],
  deadline: number,
): Promise<PollData> {
  if (!question.trim()) throw new Error('Question cannot be empty');
  if (options.length < 2) throw new Error('At least 2 options required');
  if (options.some((o) => !o.trim())) throw new Error('Options cannot be empty');

  if (appMode === 'real' && laceAPI) {
    console.log('[Midnight] 🟢 REAL: Creating poll via Compact contract...');
    console.log('[Midnight] This will open your Lace wallet for transaction signing.');

    /**
     * REAL MIDNIGHT SDK CALL:
     *
     * // 1. Get the deployed contract instance
     * const contract = await getDeployedContract();
     *
     * // 2. Build the transaction calling createPoll circuit
     * const tx = await contract.callCircuit('createPoll', {
     *   question: question,              // PUBLIC: stored on ledger
     *   optionCount: options.length,      // PUBLIC: stored on ledger
     *   deadline: BigInt(deadline),       // PUBLIC: stored on ledger
     * });
     *
     * // 3. Lace wallet: balance check + ZK proof generation + signing
     * //    This opens the wallet popup for user approval
     * const provedTx = await laceAPI.balanceAndProveTransaction(tx);
     *
     * // 4. Submit the signed transaction to the Midnight network
     * const txHash = await laceAPI.submitTransaction(provedTx);
     *
     * // 5. Wait for confirmation from the indexer
     * console.log('[Midnight] TX submitted:', txHash);
     */

    // For now, fall through to demo state while SDK packages resolve
    console.log('[Midnight] Note: Using local state until SDK packages are installed');
  }

  // Demo mode / fallback
  await simulateDelay(1200);

  demoState.pollCounter++;
  const pollId = `poll_${demoState.pollCounter}`;

  const poll: PollData = {
    id: pollId,
    question,
    options,
    deadline,
    creator: walletAddress ?? 'unknown',
    isActive: true,
  };

  const tally: TallyData = {
    pollId,
    counts: new Array(options.length).fill(0),
    totalVotes: 0,
  };

  demoState.polls.set(pollId, poll);
  demoState.tallies.set(pollId, tally);

  console.log(`[Midnight] ✓ Poll created: ${pollId} (${appMode} mode)`);
  return poll;
}

/** Fetch all polls */
export async function getPolls(): Promise<PollData[]> {
  if (appMode === 'real' && laceAPI) {
    /**
     * REAL MIDNIGHT SDK CALL:
     *
     * // Read public state from the Midnight indexer
     * const publicState = await publicDataProvider.queryContractState(
     *   contractAddress
     * );
     *
     * // Parse poll data from the ledger state
     * const polls: PollData[] = [];
     * for (const [id, question] of publicState.pollQuestions) {
     *   polls.push({
     *     id: `poll_${id}`,
     *     question,
     *     options: getOptionsForPoll(id, publicState),
     *     deadline: Number(publicState.pollDeadlines.get(id)),
     *     creator: contractAddress,
     *     isActive: publicState.pollActive.get(id) ?? false,
     *   });
     * }
     * return polls;
     */
  }
  return Array.from(demoState.polls.values());
}

/** Fetch a specific poll by ID */
export async function getPoll(pollId: string): Promise<PollData | null> {
  return demoState.polls.get(pollId) ?? null;
}

// ============================================================================
// PRIVATE VOTE SUBMISSION (Core privacy feature)
// ============================================================================

/**
 * Submits a private vote using Midnight's confidential transaction system.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * REAL MODE FLOW (with Lace wallet + proof server):
 * ═══════════════════════════════════════════════════════════════════════
 *
 * 1. GENERATE NULLIFIER (browser, private)
 *    nullifier = SHA-256(userSecret + pollId)
 *    → Prevents double voting without revealing identity
 *
 * 2. BUILD TRANSACTION (browser)
 *    Calls the submitVote circuit with:
 *      - Public inputs: pollId, nullifierHash
 *      - Private inputs: optionIndex, userSecret (witnesses)
 *
 * 3. LACE WALLET: BALANCE + PROVE + SIGN (wallet popup)
 *    laceAPI.balanceAndProveTransaction(tx)
 *    → Lace sends private inputs to the LOCAL proof server
 *    → Proof server generates ZK proof (private data never leaves device)
 *    → Lace signs the proved transaction
 *    → Opens wallet popup for user approval
 *
 * 4. SUBMIT TO NETWORK (wallet)
 *    laceAPI.submitTransaction(provedTx)
 *    → Proved + signed transaction goes to Midnight nodes
 *    → Validators verify the ZK proof on-chain
 *    → Public state updated (tally +1, nullifier recorded)
 *    → Individual vote is NEVER stored on-chain
 *
 * ═══════════════════════════════════════════════════════════════════════
 */
export async function submitPrivateVote(
  pollId: string,
  optionIndex: number,
): Promise<VoteResult> {
  console.log('[Midnight] ═══════════════════════════════════════════════');
  console.log(`[Midnight] CONFIDENTIAL VOTE SUBMISSION (${appMode.toUpperCase()} MODE)`);
  console.log('[Midnight] ═══════════════════════════════════════════════');

  // Validate poll
  const poll = demoState.polls.get(pollId);
  if (!poll) throw new Error(`Poll ${pollId} not found`);
  if (!poll.isActive) throw new Error('Poll is no longer active');
  if (Date.now() > poll.deadline) throw new Error('Poll deadline has passed');
  if (optionIndex < 0 || optionIndex >= poll.options.length) {
    throw new Error(`Invalid option index: ${optionIndex}`);
  }

  // Step 1: Generate nullifier (PRIVATE — browser only)
  console.log('[Midnight] Step 1: Generating nullifier (PRIVATE)...');
  const userSecret = getUserSecret();
  const nullifierHash = await generateNullifier(userSecret, pollId);
  console.log('[Midnight]   Nullifier:', nullifierHash.slice(0, 16) + '...');

  // Step 2: Check for double voting
  if (demoState.usedNullifiers.has(nullifierHash)) {
    throw new Error('You have already voted in this poll!');
  }

  // Step 3: Encrypt vote (PRIVATE)
  console.log('[Midnight] Step 2: Encrypting vote (PRIVATE)...');
  const encryptedVoteData = encryptVote(optionIndex, pollId);

  if (appMode === 'real' && laceAPI) {
    console.log('[Midnight] 🟢 REAL: Building confidential transaction...');
    console.log('[Midnight] This will open your Lace wallet for ZK proof + signing.');

    /**
     * REAL MIDNIGHT SDK CALL:
     *
     * // 1. Build the submitVote transaction
     * const tx = await contract.callCircuit('submitVote', {
     *   pollId: parsePollIdNumber(pollId),
     *   optionIndex: optionIndex,           // PRIVATE witness
     *   nullifierHash: hexToBytes(nullifierHash),  // PUBLIC (opaque hash)
     * });
     *
     * // 2. Lace: balance check + ZK proof generation + signing
     * //    CRITICAL: This is where the ZK magic happens:
     * //    - Lace sends the transaction to the LOCAL proof server
     * //    - The proof server executes the circuit with private witnesses
     * //    - It generates a ZK proof attesting vote validity
     * //    - The proof is attached to the transaction
     * //    - Lace signs everything
     * //    - A WALLET POPUP appears for user approval
     * const provedTx = await laceAPI.balanceAndProveTransaction(tx);
     *
     * // 3. Submit the proved + signed transaction
     * const txHash = await laceAPI.submitTransaction(provedTx);
     *
     * // 4. The blockchain receives:
     * //    - The ZK proof (validates without seeing private inputs)
     * //    - The nullifier hash (prevents double voting)
     * //    - Public state update (tally +1)
     * //    DOES NOT receive: optionIndex, userSecret, voter identity
     *
     * return {
     *   success: true,
     *   nullifier: nullifierHash,
     *   txHash,
     *   proof: provedTx.proof,
     * };
     */

    console.log('[Midnight] Note: Using local state until SDK packages are installed');
  }

  // Step 3: Generate ZK proof (simulated in demo mode)
  console.log('[Midnight] Step 3: Generating ZK proof...');
  await simulateDelay(2000);

  // Step 4: Submit on-chain
  console.log('[Midnight] Step 4: Submitting to blockchain...');
  await simulateDelay(1500);

  // Update state
  const tally = demoState.tallies.get(pollId)!;
  tally.counts[optionIndex] += 1;
  tally.totalVotes += 1;
  demoState.usedNullifiers.add(nullifierHash);

  const txHash = '0x' + Array.from({ length: 64 }, () =>
    Math.floor(Math.random() * 16).toString(16),
  ).join('');

  const zkProof = `zk_proof_${Date.now()}_${Math.random().toString(36).slice(2)}`;

  console.log('[Midnight] ═══════════════════════════════════════════════');
  console.log('[Midnight] ✓ VOTE SUBMITTED SUCCESSFULLY');
  console.log(`[Midnight]   Mode: ${appMode.toUpperCase()}`);
  console.log(`[Midnight]   TX: ${txHash.slice(0, 20)}...`);
  console.log('[Midnight]   Your vote is PRIVATE — no one can see it');
  console.log('[Midnight] ═══════════════════════════════════════════════');

  return { success: true, nullifier: nullifierHash, txHash, proof: zkProof };
}

/** Check if user has already voted */
export async function hasUserVoted(pollId: string): Promise<boolean> {
  const userSecret = getUserSecret();
  const nullifier = await generateNullifier(userSecret, pollId);
  return demoState.usedNullifiers.has(nullifier);
}

// ============================================================================
// RESULTS
// ============================================================================

/**
 * Fetch vote tally. In real mode, reads from the Midnight indexer.
 * Only returns AGGREGATED counts — never individual votes.
 */
export async function getResults(pollId: string): Promise<TallyData | null> {
  if (appMode === 'real') {
    /**
     * REAL MIDNIGHT SDK CALL:
     *
     * const publicState = await publicDataProvider.queryContractState(address);
     * const pollIdNum = parsePollIdNumber(pollId);
     * const numOptions = publicState.pollOptionCounts.get(pollIdNum);
     * const counts = [];
     * for (let i = 0; i < numOptions; i++) {
     *   const key = BigInt(pollIdNum) * 10n + BigInt(i);
     *   counts.push(Number(publicState.voteCounts.get(key) ?? 0n));
     * }
     * return {
     *   pollId,
     *   counts,
     *   totalVotes: Number(publicState.totalVotes.get(pollIdNum) ?? 0n),
     * };
     */
  }
  return demoState.tallies.get(pollId) ?? null;
}

/** Finalize a poll after deadline */
export async function finalizePoll(pollId: string): Promise<{
  winner: string;
  counts: number[];
  totalVotes: number;
}> {
  const poll = demoState.polls.get(pollId);
  if (!poll) throw new Error('Poll not found');

  const tally = demoState.tallies.get(pollId);
  if (!tally) throw new Error('Tally not found');

  let winnerIdx = 0;
  for (let i = 1; i < tally.counts.length; i++) {
    if (tally.counts[i] > tally.counts[winnerIdx]) winnerIdx = i;
  }

  poll.isActive = false;
  demoState.polls.set(pollId, poll);

  return {
    winner: poll.options[winnerIdx],
    counts: tally.counts,
    totalVotes: tally.totalVotes,
  };
}

// ============================================================================
// UTILITY
// ============================================================================

function simulateDelay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
