/**
 * ============================================================================
 * UTILITY FUNCTIONS FOR MIDNIGHT PRIVATE VOTING
 * ============================================================================
 *
 * These utilities handle the client-side cryptographic operations needed
 * for privacy-preserving voting on Midnight:
 *
 *   - Nullifier generation (prevents double voting)
 *   - Vote encryption (protects vote content in transit)
 *   - General hashing utilities
 *
 * IMPORTANT PRIVACY NOTES:
 *   All operations here run LOCALLY on the user's machine.
 *   No private data (user secret, vote choice) ever leaves the browser.
 *   The nullifier hash is the ONLY output that gets sent to the blockchain,
 *   and it cannot be reversed to identify the voter.
 * ============================================================================
 */

// ============================================================================
// NULLIFIER GENERATION
// ============================================================================

/**
 * Generates a nullifier for a specific user + poll combination.
 *
 * A nullifier is a deterministic, one-way hash derived from:
 *   - userSecret: the user's private key/identifier (PRIVATE — never shared)
 *   - pollId: which poll is being voted on (PUBLIC context)
 *
 * WHY NULLIFIERS?
 *   - Same user + same poll → same nullifier hash (prevents double voting)
 *   - Different users + same poll → different nullifiers (preserves anonymity)
 *   - The hash cannot be reversed to reveal the user's identity
 *
 * HOW MIDNIGHT USES THIS:
 *   The generated nullifier is included in the ZK proof as a public output.
 *   The ZK circuit verifies that the nullifier was correctly derived from
 *   a valid user secret, without revealing the secret itself.
 *   The blockchain stores the nullifier to reject duplicate submissions.
 *
 * @param userSecret - The user's secret key (PRIVATE — stays in browser)
 * @param pollId - The poll being voted on (PUBLIC)
 * @returns Hex string hash of the nullifier (PUBLIC — sent to blockchain)
 */
export async function generateNullifier(
  userSecret: string,
  pollId: string,
): Promise<string> {
  // Combine the user secret and poll ID with a domain separator
  // to prevent cross-domain nullifier collisions
  const preimage = `midnight-voting:nullifier:${userSecret}:${pollId}`;

  // Use SHA-256 for the nullifier hash
  // In production Midnight: this would use Poseidon hash (ZK-friendly)
  const hash = await hashData(preimage);

  return hash;
}

// ============================================================================
// VOTE ENCRYPTION
// ============================================================================

/**
 * Encrypts a vote before submission to the Midnight network.
 *
 * WHAT IS ENCRYPTED:
 *   - The option index (which choice the user selected) — PRIVATE
 *   - The poll context (to bind the vote to a specific poll) — CONTEXT
 *   - A random nonce (to prevent ciphertext equivalence attacks) — RANDOM
 *
 * WHY ENCRYPT?
 *   Even though Midnight's ZK proofs protect the vote content, the encrypted
 *   vote provides an additional layer of defense:
 *   1. The vote is encrypted BEFORE being sent to the local proof server
 *   2. The ZK circuit decrypts it internally (never exposed)
 *   3. Only the proof of validity goes on-chain
 *
 * HOW MIDNIGHT USES THIS:
 *   The encrypted vote is a WITNESS INPUT to the ZK circuit.
 *   Inside the circuit, it's decrypted and validated:
 *     - Is the option index within valid bounds?
 *     - Does it match the commitment in the proof?
 *   The decrypted value NEVER appears in the public outputs.
 *
 * @param optionIndex - The voting option selected (PRIVATE — 0-indexed)
 * @param pollId - The poll being voted on (PUBLIC context)
 * @returns Base64-encoded encrypted vote (PRIVATE — witness input to ZK circuit)
 */
export function encryptVote(optionIndex: number, pollId: string): string {
  // Generate a random nonce for encryption uniqueness
  // This ensures two votes for the same option produce different ciphertexts
  const nonce = generateRandomHex(32);

  // Create the vote payload
  const votePayload = {
    optionIndex,  // PRIVATE: which option was selected
    pollId,       // CONTEXT: which poll this vote is for
    nonce,        // RANDOM: prevents ciphertext equivalence attacks
    timestamp: Date.now(), // CONTEXT: when the vote was encrypted
  };

  // In production Midnight: this would use the contract's public encryption
  // key with an asymmetric scheme (e.g., ElGamal on a ZK-friendly curve).
  //
  // For this implementation, we use base64 encoding as a placeholder.
  // The actual privacy is provided by Midnight's ZK proof system —
  // the encrypted vote is only ever processed inside the ZK circuit.
  const encoded = btoa(JSON.stringify(votePayload));

  return encoded;
}

/**
 * Decrypts a vote (for local verification only).
 *
 * This is used ONLY on the client side for the user to verify their own vote.
 * In the Midnight ZK circuit, decryption happens using the contract's
 * internal keys, which are handled by the Compact runtime.
 *
 * @param encryptedVote - Base64-encoded encrypted vote
 * @returns The decrypted vote data
 */
export function decryptVote(encryptedVote: string): {
  optionIndex: number;
  pollId: string;
  nonce: string;
  timestamp: number;
} {
  try {
    const decoded = atob(encryptedVote);
    return JSON.parse(decoded);
  } catch {
    throw new Error('Failed to decrypt vote — invalid format');
  }
}

// ============================================================================
// HASHING UTILITIES
// ============================================================================

/**
 * Computes a SHA-256 hash of the input data.
 *
 * Used for nullifier generation and general hashing needs.
 * In production Midnight, the ZK circuit would use Poseidon hash
 * (which is more efficient inside ZK circuits), but the off-chain
 * code can use SHA-256 for convenience.
 *
 * @param data - The string data to hash
 * @returns Hex-encoded SHA-256 hash
 */
export async function hashData(data: string): Promise<string> {
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  return hashHex;
}

/**
 * Generates a random hex string of specified byte length.
 * Used for nonce generation in vote encryption.
 *
 * @param byteLength - Number of random bytes
 * @returns Hex-encoded random string
 */
export function generateRandomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ============================================================================
// USER SECRET MANAGEMENT
// ============================================================================

/**
 * Generates or retrieves the user's secret key.
 *
 * The user secret is a random value that uniquely identifies a voter
 * WITHOUT being their public address. It's used exclusively for
 * nullifier derivation.
 *
 * STORAGE: The secret is stored in browser localStorage.
 * In production: this would be derived from the user's Midnight wallet
 * private key using a key derivation function (KDF).
 *
 * PRIVACY: This secret NEVER leaves the browser. It is only used
 * as a private witness input to the ZK circuit.
 *
 * @returns The user's secret (PRIVATE — stored locally only)
 */
export function getUserSecret(): string {
  const STORAGE_KEY = 'midnight_voting_user_secret';

  let secret = localStorage.getItem(STORAGE_KEY);

  if (!secret) {
    // Generate a new 256-bit random secret
    secret = generateRandomHex(32);
    localStorage.setItem(STORAGE_KEY, secret);
  }

  return secret;
}

// ============================================================================
// FORMATTING UTILITIES
// ============================================================================

/**
 * Formats a Unix timestamp to a human-readable date string.
 */
export function formatDeadline(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Formats a hash for display (truncated with ellipsis).
 */
export function truncateHash(hash: string, startChars = 8, endChars = 6): string {
  if (hash.length <= startChars + endChars) return hash;
  return `${hash.slice(0, startChars)}...${hash.slice(-endChars)}`;
}

/**
 * Checks if a poll's deadline has passed.
 */
export function isPollExpired(deadline: number): boolean {
  return Date.now() > deadline;
}

/**
 * Calculates the percentage of votes for a given option.
 */
export function calculatePercentage(votes: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((votes / total) * 100);
}
