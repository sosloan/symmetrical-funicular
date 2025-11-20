import React, { useState, useEffect } from 'react';
import { ExtensionSettings } from '../types';
import './popup.css';

const Popup: React.FC = () => {
  const [settings, setSettings] = useState<Partial<ExtensionSettings>>({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [apiKeyTested, setApiKeyTested] = useState<boolean | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{ used: number; available: number; historyCount: number } | null>(null);

  useEffect(() => {
    loadSettings();
    loadStorageInfo();

    // Add keyboard shortcut listener
    const handleKeyDown = (event: KeyboardEvent) => {
      // Cmd+Shift+K or Ctrl+Shift+K to trigger analysis
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key === 'K') {
        event.preventDefault();
        handleManualTrigger();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleManualTrigger = async () => {
    setIsAnalyzing(true);
    try {
      const result = await chrome.runtime.sendMessage({ action: 'MANUAL_TRIGGER' });
      if (result.success) {
        showToast('Screen analysis started!');
      } else {
        showToast('Analysis failed: ' + result.error);
      }
    } catch (error) {
      console.error('Manual trigger failed:', error);
      showToast('Failed to start analysis');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const loadSettings = async () => {
    try {
      const result = await chrome.runtime.sendMessage({ action: 'GET_SETTINGS' });
      setSettings(result.settings || {});
    } catch (error) {
      console.error('Failed to load settings:', error);
    }
  };

  const loadStorageInfo = async () => {
    try {
      const result = await chrome.runtime.sendMessage({ action: 'GET_STORAGE_INFO' });
      setStorageInfo(result.storageInfo);
    } catch (error) {
      console.error('Failed to load storage info:', error);
    }
  };

  const handleSettingChange = (key: keyof ExtensionSettings, value: any) => {
    const newSettings = { ...settings, [key]: value };
    setSettings(newSettings);
  };

  const saveSettings = async () => {
    try {
      await chrome.runtime.sendMessage({
        action: 'UPDATE_SETTINGS',
        settings
      });
      showToast('Settings saved!');
      setShowSettings(false);
    } catch (error) {
      console.error('Failed to save settings:', error);
      showToast('Failed to save settings');
    }
  };

  const testApiKey = async () => {
    if (!settings.anthropicApiKey) {
      setApiKeyTested(false);
      return;
    }

    try {
      const result = await chrome.runtime.sendMessage({
        action: 'TEST_API_KEY',
        apiKey: settings.anthropicApiKey
      });
      setApiKeyTested(result.success);
      if (result.success) {
        showToast('API key is valid!');
      } else {
        showToast('API key test failed');
      }
    } catch (error) {
      console.error('API key test failed:', error);
      setApiKeyTested(false);
      showToast('API key test failed');
    }
  };

  const clearHistory = async () => {
    if (confirm('Are you sure you want to clear all suggestion history?')) {
      try {
        await chrome.runtime.sendMessage({ action: 'CLEAR_HISTORY' });
        showToast('History cleared!');
        loadStorageInfo();
      } catch (error) {
        console.error('Failed to clear history:', error);
        showToast('Failed to clear history');
      }
    }
  };

  const showToast = (message: string) => {
    // Simple toast implementation for popup
    const existingToast = document.querySelector('.popup-toast');
    if (existingToast) {
      existingToast.remove();
    }

    const toast = document.createElement('div');
    toast.className = 'popup-toast';
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3000);
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  return (
    <div className="popup-container">
      {/* Main View */}
      {!showSettings && (
        <div className="popup-main">
          <div className="popup-header">
            <h2>🤖 AI Code Assistant</h2>
            <button
              className="settings-btn"
              onClick={() => setShowSettings(true)}
              title="Settings"
            >
              ⚙️
            </button>
          </div>

          <div className="popup-content">
            <button
              className={`analyze-btn ${isAnalyzing ? 'loading' : ''}`}
              onClick={handleManualTrigger}
              disabled={isAnalyzing}
            >
              {isAnalyzing ? (
                <>
                  <span className="spinner"></span>
                  Analyzing...
                </>
              ) : (
                <>
                  🔍 Analyze Screen
                </>
              )}
            </button>

            <div className="status-info">
              {storageInfo && (
                <div className="storage-status">
        <small>
          {storageInfo.historyCount} suggestions • {formatBytes(storageInfo.used)} used
          <br />
          <kbd>⌘⇧K</kbd> to analyze
        </small>
                </div>
              )}

              {settings.anthropicApiKey ? (
                <div className="api-status">
                  <small style={{ color: apiKeyTested === false ? '#dc3545' : '#28a745' }}>
                    API: {apiKeyTested === null ? 'Not tested' : apiKeyTested ? 'Connected' : 'Invalid'}
                  </small>
                </div>
              ) : (
                <div className="api-status">
                  <small style={{ color: '#ffc107' }}>
                    API key needed
                  </small>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Settings View */}
      {showSettings && (
        <div className="popup-settings">
          <div className="popup-header">
            <h2>Settings</h2>
            <button
              className="back-btn"
              onClick={() => setShowSettings(false)}
              title="Back"
            >
              ←
            </button>
          </div>

          <div className="settings-content">
            {/* API Key Section */}
            <div className="setting-group">
              <h3>Anthropic API</h3>
              <div className="api-key-input">
                <input
                  type="password"
                  placeholder="Enter your Anthropic API key"
                  value={settings.anthropicApiKey || ''}
                  onChange={(e) => handleSettingChange('anthropicApiKey', e.target.value)}
                />
                <button
                  className="test-btn"
                  onClick={testApiKey}
                  disabled={!settings.anthropicApiKey}
                >
                  Test
                </button>
              </div>
              <small>Get your API key from <a href="https://console.anthropic.com/" target="_blank" rel="noopener">Anthropic Console</a></small>
            </div>

            {/* Trigger Settings */}
            <div className="setting-group">
              <h3>Automatic Triggers</h3>
              <label className="setting-toggle">
                <input
                  type="checkbox"
                  checked={settings.enableAutoTriggers || false}
                  onChange={(e) => handleSettingChange('enableAutoTriggers', e.target.checked)}
                />
                <span className="toggle-slider"></span>
                Enable automatic analysis
              </label>

              <label className="setting-toggle">
                <input
                  type="checkbox"
                  checked={settings.enablePauseDetection || false}
                  onChange={(e) => handleSettingChange('enablePauseDetection', e.target.checked)}
                />
                <span className="toggle-slider"></span>
                Detect when you pause coding
              </label>

              <label className="setting-toggle">
                <input
                  type="checkbox"
                  checked={settings.enableErrorDetection || false}
                  onChange={(e) => handleSettingChange('enableErrorDetection', e.target.checked)}
                />
                <span className="toggle-slider"></span>
                Monitor for compilation errors
              </label>

              <div className="setting-input">
                <label>Pause threshold (seconds)</label>
                <input
                  type="number"
                  min="10"
                  max="300"
                  value={settings.pauseThreshold || 30}
                  onChange={(e) => handleSettingChange('pauseThreshold', parseInt(e.target.value))}
                />
              </div>

              <div className="setting-input">
                <label>Auto-check interval (minutes)</label>
                <input
                  type="number"
                  min="5"
                  max="120"
                  value={settings.autoTriggerInterval || 30}
                  onChange={(e) => handleSettingChange('autoTriggerInterval', parseInt(e.target.value))}
                />
              </div>
            </div>

            {/* History Settings */}
            <div className="setting-group">
              <h3>Data Management</h3>
              <div className="setting-input">
                <label>Max suggestions to keep</label>
                <input
                  type="number"
                  min="10"
                  max="1000"
                  value={settings.maxSuggestions || 100}
                  onChange={(e) => handleSettingChange('maxSuggestions', parseInt(e.target.value))}
                />
              </div>

              {storageInfo && (
                <div className="storage-info">
                  <small>
                    Storage: {formatBytes(storageInfo.used)} / {formatBytes(storageInfo.available)}
                  </small>
                  <br />
                  <small>{storageInfo.historyCount} suggestions stored</small>
                </div>
              )}

              <button
                className="clear-history-btn"
                onClick={clearHistory}
              >
                Clear History
              </button>
            </div>

            <div className="settings-actions">
              <button className="save-btn" onClick={saveSettings}>
                Save Settings
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Popup;
