import React, { useState } from 'react';
import { Suggestion } from '../types';
import CodeDisplay from './CodeDisplay';
import '../styles/sidebar.css';

interface SuggestionCardProps {
  suggestion: Suggestion;
  onApply?: (suggestion: Suggestion) => void;
  onDismiss: (suggestionId: string) => void;
  onNotNow: (suggestionId: string) => void;
}

export const SuggestionCard: React.FC<SuggestionCardProps> = ({
  suggestion,
  onApply,
  onDismiss,
  onNotNow
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);

  const handleExpand = () => {
    setIsAnimating(true);
    setIsExpanded(!isExpanded);
    setTimeout(() => setIsAnimating(false), 300);
  };

  const handleApply = () => {
    if (onApply) {
      onApply(suggestion);
    }
  };

  const handleDismiss = () => {
    onDismiss(suggestion.id);
  };

  const handleNotNow = () => {
    onNotNow(suggestion.id);
  };

  const getTypeColor = (type: Suggestion['type']) => {
    switch (type) {
      case 'code': return '#4CAF50';
      case 'refactor': return '#FF9800';
      case 'error-fix': return '#F44336';
      case 'optimization': return '#2196F3';
      case 'general': return '#9C27B0';
      default: return '#757575';
    }
  };

  const getTypeIcon = (type: Suggestion['type']) => {
    switch (type) {
      case 'code': return '💻';
      case 'refactor': return '🔄';
      case 'error-fix': return '🚨';
      case 'optimization': return '⚡';
      case 'general': return '💡';
      default: return '💭';
    }
  };

  const formatTimestamp = (timestamp: number) => {
    const now = Date.now();
    const diff = now - timestamp;
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  const confidencePercentage = Math.round(suggestion.confidence * 100);

  return (
    <div className={`suggestion-card ${isExpanded ? 'expanded' : ''} ${isAnimating ? 'animating' : ''}`}>
      {/* Header - Always visible */}
      <div className="suggestion-header" onClick={handleExpand}>
        <div className="suggestion-type" style={{ backgroundColor: getTypeColor(suggestion.type) }}>
          <span className="type-icon">{getTypeIcon(suggestion.type)}</span>
          <span className="type-label">{suggestion.type.replace('-', ' ')}</span>
        </div>

        <div className="suggestion-summary">
          <h4>{suggestion.summary}</h4>
          <div className="suggestion-meta">
            <span className="confidence">Confidence: {confidencePercentage}%</span>
            <span className="timestamp">{formatTimestamp(suggestion.timestamp)}</span>
          </div>
        </div>

        <div className="expand-toggle">
          {isExpanded ? '▼' : '▶'}
        </div>
      </div>

      {/* Details - Expandable */}
      <div className="suggestion-details">
        <div className="details-content">
          <p>{suggestion.details}</p>

          {suggestion.codeSnippet && (
            <div className="code-snippet">
              <CodeDisplay
                snippet={{
                  language: suggestion.language || 'javascript',
                  code: suggestion.codeSnippet,
                  filename: suggestion.filename,
                  explanation: suggestion.codeExplanation
                }}
                showLineNumbers={true}
                showCopyButton={true}
                showLanguage={true}
                maxHeight={300}
              />
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="suggestion-actions">
          {suggestion.codeSnippet && onApply && (
            <button
              className="action-btn apply-btn"
              onClick={handleApply}
              title="Apply this suggestion"
            >
              Apply
            </button>
          )}

          <button
            className="action-btn dismiss-btn"
            onClick={handleDismiss}
            title="Dismiss this suggestion"
          >
            Dismiss
          </button>

          <button
            className="action-btn not-now-btn"
            onClick={handleNotNow}
            title="Not now - hide temporarily"
          >
            Not Now
          </button>
        </div>
      </div>
    </div>
  );
};
