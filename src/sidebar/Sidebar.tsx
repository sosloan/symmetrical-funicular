import React, { useState, useEffect } from 'react';
import { Suggestion, SidebarMessage } from '../types';
import { SuggestionCard } from './SuggestionCard';
import '../styles/sidebar.css';

interface SidebarProps {
  initialSuggestions?: Suggestion[];
}

export const Sidebar: React.FC<SidebarProps> = ({ initialSuggestions = [] }) => {
  const [suggestions, setSuggestions] = useState<Suggestion[]>(initialSuggestions);
  const [isVisible, setIsVisible] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);

  // Listen for messages from background script
  useEffect(() => {
    const messageListener = (message: SidebarMessage) => {
      switch (message.action) {
        case 'SHOW_SUGGESTIONS':
          if (message.payload?.suggestions) {
            setSuggestions(message.payload.suggestions);
            setIsVisible(true);
          }
          break;

        case 'HIDE_SIDEBAR':
          setIsVisible(false);
          break;
      }
    };

    chrome.runtime.onMessage.addListener(messageListener);

    return () => {
      chrome.runtime.onMessage.removeListener(messageListener);
    };
  }, []);

  const toggleVisibility = () => {
    setIsAnimating(true);
    setIsVisible(!isVisible);
    setTimeout(() => setIsAnimating(false), 300);
  };

  const handleApplySuggestion = async (suggestion: Suggestion) => {
    try {
      // Send message to background script to record the action
      await chrome.runtime.sendMessage({
        action: 'APPLY_SUGGESTION',
        suggestionId: suggestion.id,
        payload: { suggestion }
      });

      // Enhanced clipboard handling
      if (suggestion.codeSnippet) {
        await copyToClipboard(suggestion.codeSnippet);
        showToast('Code copied to clipboard!');

        // Try to focus the active code editor
        await focusCodeEditor();
      } else if (suggestion.details) {
        // Copy details if no code snippet
        await copyToClipboard(suggestion.details);
        showToast('Suggestion details copied!');
      }

      // Remove suggestion from UI after successful application
      setSuggestions(prev => prev.filter(s => s.id !== suggestion.id));

    } catch (error) {
      console.error('Failed to apply suggestion:', error);
      showToast('Failed to apply suggestion');
    }
  };

  const handleDismissSuggestion = async (suggestionId: string) => {
    try {
      await chrome.runtime.sendMessage({
        action: 'DISMISS_SUGGESTION',
        suggestionId
      });

      // Remove from UI
      setSuggestions(prev => prev.filter(s => s.id !== suggestionId));

    } catch (error) {
      console.error('Failed to dismiss suggestion:', error);
    }
  };

  const handleNotNowSuggestion = async (suggestionId: string) => {
    try {
      await chrome.runtime.sendMessage({
        action: 'DISMISS_SUGGESTION',
        suggestionId,
        notNow: true
      });

      // Hide temporarily (could implement timeout to re-show)
      setSuggestions(prev => prev.filter(s => s.id !== suggestionId));

    } catch (error) {
      console.error('Failed to handle not now:', error);
    }
  };

  const clearAllSuggestions = () => {
    setSuggestions([]);
    setIsVisible(false);
  };

  const copyToClipboard = async (text: string): Promise<void> => {
    try {
      // Try modern clipboard API first
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        // Fallback for older browsers
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();

        const successful = document.execCommand('copy');
        if (!successful) {
          throw new Error('Fallback clipboard copy failed');
        }

        document.body.removeChild(textArea);
      }
    } catch (error) {
      console.error('Clipboard copy failed:', error);
      throw error;
    }
  };

  const focusCodeEditor = async (): Promise<void> => {
    try {
      // Try to focus common code editor elements
      const editorSelectors = [
        'textarea[contenteditable="true"]',
        '.monaco-editor textarea',
        '.CodeMirror textarea',
        '.ace_text-input',
        'input[type="text"]',
        'textarea'
      ];

      for (const selector of editorSelectors) {
        const element = document.querySelector(selector) as HTMLElement;
        if (element && element.offsetParent !== null) { // Check if visible
          element.focus();
          element.scrollIntoView({ behavior: 'smooth', block: 'center' });
          break;
        }
      }
    } catch (error) {
      console.error('Failed to focus code editor:', error);
    }
  };

  const showToast = (message: string) => {
    // Simple toast implementation
    const toast = document.createElement('div');
    toast.className = 'sidebar-toast';
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3000);
  };

  return (
    <>
      {/* Sidebar toggle button */}
      <button
        className={`sidebar-toggle ${isVisible ? 'active' : ''}`}
        onClick={toggleVisibility}
        title="AI Code Assistant"
      >
        🤖
      </button>

      {/* Sidebar panel */}
      <div className={`sidebar-panel ${isVisible ? 'visible' : ''} ${isAnimating ? 'animating' : ''}`}>
        <div className="sidebar-header">
          <h3>AI Code Assistant</h3>
          <div className="sidebar-controls">
            <button
              className="control-btn clear-btn"
              onClick={clearAllSuggestions}
              title="Clear all suggestions"
            >
              🗑️
            </button>
            <button
              className="control-btn close-btn"
              onClick={() => setIsVisible(false)}
              title="Close sidebar"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="sidebar-content">
          {suggestions.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">🎯</div>
              <p>No suggestions yet</p>
              <small>I'll analyze your screen when you trigger me</small>
            </div>
          ) : (
            <div className="suggestions-list">
              {suggestions.map((suggestion) => (
                <SuggestionCard
                  key={suggestion.id}
                  suggestion={suggestion}
                  onApply={handleApplySuggestion}
                  onDismiss={handleDismissSuggestion}
                  onNotNow={handleNotNowSuggestion}
                />
              ))}
            </div>
          )}
        </div>

        <div className="sidebar-footer">
          <button
            className="manual-trigger-btn"
            onClick={async () => {
              try {
                await chrome.runtime.sendMessage({ action: 'MANUAL_TRIGGER' });
                showToast('Analyzing your screen...');
              } catch (error) {
                showToast('Failed to trigger analysis');
              }
            }}
          >
            🔍 Analyze Screen
          </button>
        </div>
      </div>

      {/* Backdrop for mobile */}
      {isVisible && (
        <div
          className="sidebar-backdrop"
          onClick={() => setIsVisible(false)}
        />
      )}
    </>
  );
};
