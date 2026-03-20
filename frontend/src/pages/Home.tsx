import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  createPoll,
  getPolls,
  type PollData,
} from '../lib/midnight';
import { formatDeadline, isPollExpired } from '../utils';

/**
 * Home Page — Lists all polls and provides a form to create new ones.
 *
 * PRIVACY NOTE:
 * This page displays ONLY public data from the Midnight ledger:
 *   - Poll questions, options, and deadlines
 *   - Poll status (active/ended)
 * No private vote data or voter identities are accessible here.
 */
export default function Home() {
  const [polls, setPolls] = useState<PollData[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create Poll form state
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [deadlineDate, setDeadlineDate] = useState('');
  const [deadlineTime, setDeadlineTime] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createSuccess, setCreateSuccess] = useState('');

  useEffect(() => {
    loadPolls();
  }, []);

  async function loadPolls() {
    setLoading(true);
    try {
      const data = await getPolls();
      setPolls(data);
    } catch (err) {
      console.error('Failed to load polls:', err);
    }
    setLoading(false);
  }

  function addOption() {
    if (options.length < 8) {
      setOptions([...options, '']);
    }
  }

  function removeOption(index: number) {
    if (options.length > 2) {
      setOptions(options.filter((_, i) => i !== index));
    }
  }

  function updateOption(index: number, value: string) {
    const newOptions = [...options];
    newOptions[index] = value;
    setOptions(newOptions);
  }

  async function handleCreatePoll(e: React.FormEvent) {
    e.preventDefault();
    setCreateError('');
    setCreateSuccess('');

    // Validate
    if (!question.trim()) {
      setCreateError('Please enter a poll question');
      return;
    }
    const validOptions = options.filter((o) => o.trim());
    if (validOptions.length < 2) {
      setCreateError('Please provide at least 2 options');
      return;
    }
    if (!deadlineDate || !deadlineTime) {
      setCreateError('Please set a voting deadline');
      return;
    }

    const deadline = new Date(`${deadlineDate}T${deadlineTime}`).getTime();
    if (deadline <= Date.now()) {
      setCreateError('Deadline must be in the future');
      return;
    }

    setCreating(true);

    try {
      /**
       * MIDNIGHT INTEGRATION:
       * This call creates a PUBLIC transaction on the Midnight blockchain.
       * Poll metadata (question, options, deadline) is intentionally public.
       *
       * The transaction is:
       *   1. Constructed with the poll data
       *   2. Signed by the user's wallet
       *   3. Submitted to the Midnight network
       *   4. Validated and replicated by all nodes
       */
      const poll = await createPoll(question, validOptions, deadline);
      setCreateSuccess(`Poll "${poll.question}" created successfully! (ID: ${poll.id})`);
      setQuestion('');
      setOptions(['', '']);
      setDeadlineDate('');
      setDeadlineTime('');
      setShowCreateForm(false);
      await loadPolls();
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create poll');
    }

    setCreating(false);
  }

  return (
    <div className="fade-in">
      {/* Page Header */}
      <div className="page-header">
        <h1 className="page-title">Private Voting on Midnight</h1>
        <p className="page-subtitle">
          Cast your vote with zero-knowledge proofs. Your identity and choice
          remain private — only aggregated results are public.
        </p>
      </div>

      {/* Privacy Info */}
      <div className="privacy-info" style={{ marginBottom: 'var(--space-xl)' }}>
        <span className="privacy-info-icon">🔐</span>
        <div>
          <strong>How privacy works:</strong> When you vote, Midnight generates a
          zero-knowledge proof on your device. The proof confirms your vote is valid
          without revealing what you voted for. Only a nullifier hash (to prevent
          double voting) and the updated tally are stored on-chain.
        </div>
      </div>

      {/* Alerts */}
      {createSuccess && (
        <div className="alert alert-success" style={{ marginBottom: 'var(--space-lg)' }}>
          ✓ {createSuccess}
        </div>
      )}

      {/* Create Poll Section */}
      <div className="create-poll-section">
        {!showCreateForm ? (
          <button
            className="btn btn-primary btn-lg"
            onClick={() => setShowCreateForm(true)}
          >
            + Create New Poll
          </button>
        ) : (
          <div className="card fade-in">
            <div className="card-header">
              <h2 className="card-title">📝 Create a New Poll</h2>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setShowCreateForm(false)}
              >
                Cancel
              </button>
            </div>

            <form onSubmit={handleCreatePoll}>
              {/* Question */}
              <div className="form-group">
                <label className="form-label">Poll Question</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="What would you like to ask?"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={200}
                />
              </div>

              {/* Options */}
              <div className="form-group">
                <label className="form-label">Voting Options</label>
                <div className="options-list">
                  {options.map((opt, i) => (
                    <div key={i} className="option-input-row">
                      <span className="option-number">{i + 1}</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder={`Option ${i + 1}`}
                        value={opt}
                        onChange={(e) => updateOption(i, e.target.value)}
                        maxLength={100}
                      />
                      {options.length > 2 && (
                        <button
                          type="button"
                          className="btn-remove-option"
                          onClick={() => removeOption(i)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  {options.length < 8 && (
                    <button
                      type="button"
                      className="btn-add-option"
                      onClick={addOption}
                    >
                      + Add another option
                    </button>
                  )}
                </div>
                <p className="form-hint">Provide 2–8 options. All options are public.</p>
              </div>

              {/* Deadline */}
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">Deadline Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={deadlineDate}
                    onChange={(e) => setDeadlineDate(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Deadline Time</label>
                  <input
                    type="time"
                    className="form-input"
                    value={deadlineTime}
                    onChange={(e) => setDeadlineTime(e.target.value)}
                  />
                </div>
              </div>

              {/* Error */}
              {createError && (
                <div className="alert alert-error" style={{ marginBottom: 'var(--space-md)' }}>
                  ✗ {createError}
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                className="btn btn-success btn-lg btn-block"
                disabled={creating}
              >
                {creating ? (
                  <>
                    <span className="spinner" />
                    Creating on Midnight...
                  </>
                ) : (
                  <>🚀 Create Poll (Public Transaction)</>
                )}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Polls List */}
      <div>
        <h2 className="section-title">
          <span className="section-title-icon">📊</span>
          Active Polls
        </h2>

        {loading ? (
          <div className="loading-container">
            <span className="spinner spinner-lg" />
            <span>Loading polls from Midnight ledger...</span>
          </div>
        ) : polls.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon">🗳️</span>
            <span className="empty-state-title">No polls yet</span>
            <span>Create the first poll to get started!</span>
          </div>
        ) : (
          <div className="polls-grid">
            {polls.map((poll, idx) => {
              const expired = isPollExpired(poll.deadline);
              return (
                <Link
                  key={poll.id}
                  to={`/poll/${poll.id}`}
                  style={{ textDecoration: 'none' }}
                >
                  <div
                    className={`card card-clickable poll-card fade-in stagger-${Math.min(idx + 1, 4)}`}
                  >
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {expired ? (
                        <span className="badge badge-ended">Ended</span>
                      ) : (
                        <span className="badge badge-active">Active</span>
                      )}
                      <span className="badge badge-private">🛡️ ZK-Private</span>
                    </div>

                    <h3 className="poll-question">{poll.question}</h3>

                    <div className="poll-options-preview">
                      {poll.options.map((opt, i) => (
                        <span key={i} className="poll-option-chip">
                          {opt}
                        </span>
                      ))}
                    </div>

                    <div className="poll-footer">
                      <div className="poll-meta">
                        <span className="poll-meta-item">
                          ⏰ {expired ? 'Ended' : formatDeadline(poll.deadline)}
                        </span>
                      </div>
                      <span className="btn btn-secondary btn-sm">
                        {expired ? 'View Results' : 'Vote →'}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
