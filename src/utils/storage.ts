import { Suggestion, SuggestionHistory, ExtensionSettings } from '../types';

export class StorageManager {
  private static instance: StorageManager;
  private readonly HISTORY_KEY = 'suggestionHistory';
  private readonly SETTINGS_KEY = 'extensionSettings';
  private readonly CLEANUP_DAYS = 7;

  static getInstance(): StorageManager {
    if (!StorageManager.instance) {
      StorageManager.instance = new StorageManager();
    }
    return StorageManager.instance;
  }

  /**
   * Stores a new suggestion in history
   */
  async storeSuggestion(suggestion: Suggestion): Promise<void> {
    try {
      const history = await this.getSuggestionHistory();

      // Check for duplicates based on screenshot hash and summary similarity
      const isDuplicate = history.suggestions.some(existing =>
        existing.screenshotHash === suggestion.screenshotHash &&
        this.areSuggestionsSimilar(existing, suggestion)
      );

      if (!isDuplicate) {
        history.suggestions.unshift(suggestion); // Add to beginning

        // Limit history size
        const maxSuggestions = await this.getMaxSuggestions();
        if (history.suggestions.length > maxSuggestions) {
          history.suggestions = history.suggestions.slice(0, maxSuggestions);
        }

        await chrome.storage.local.set({ [this.HISTORY_KEY]: history });
      }

    } catch (error) {
      console.error('Failed to store suggestion:', error);
    }
  }

  /**
   * Records user action on a suggestion (applied, dismissed, not now)
   */
  async recordSuggestionAction(suggestionId: string, action: 'applied' | 'dismissed' | 'not_now'): Promise<void> {
    try {
      const history = await this.getSuggestionHistory();
      const suggestion = history.suggestions.find(s => s.id === suggestionId);

      if (suggestion) {
        // For dismissed suggestions, learn the pattern
        if (action === 'dismissed') {
          const pattern = this.extractDismissalPattern(suggestion);
          if (pattern && !history.dismissedPatterns.includes(pattern)) {
            history.dismissedPatterns.push(pattern);
            // Limit patterns to prevent memory bloat
            if (history.dismissedPatterns.length > 50) {
              history.dismissedPatterns = history.dismissedPatterns.slice(-50);
            }
          }
        }

        // Mark suggestion as handled (could add action tracking here)
        await chrome.storage.local.set({ [this.HISTORY_KEY]: history });
      }

    } catch (error) {
      console.error('Failed to record suggestion action:', error);
    }
  }

  /**
   * Gets suggestion history
   */
  async getSuggestionHistory(): Promise<SuggestionHistory> {
    try {
      const result = await chrome.storage.local.get([this.HISTORY_KEY]);
      const history = result[this.HISTORY_KEY] as SuggestionHistory | undefined;

      if (history) {
        // Clean up old suggestions
        await this.cleanupOldSuggestions(history);
        return history;
      }

      // Return default empty history
      return {
        suggestions: [],
        dismissedPatterns: [],
        lastCleanup: Date.now(),
        appliedSuggestions: [],
        userPreferences: {
          preferredLanguages: [],
          commonErrorTypes: [],
          favoritePatterns: [],
          avoidedSuggestions: [],
          optimalSuggestionTiming: {
            afterError: 2,
            afterSave: 1,
            duringPause: 5
          }
        },
        apiUsage: {
          totalRequests: 0,
          totalTokens: 0,
          totalCost: 0,
          lastReset: Date.now(),
          dailyUsage: []
        }
      };

    } catch (error) {
      console.error('Failed to get suggestion history:', error);
      return {
        suggestions: [],
        dismissedPatterns: [],
        lastCleanup: Date.now(),
        appliedSuggestions: [],
        userPreferences: {
          preferredLanguages: [],
          commonErrorTypes: [],
          favoritePatterns: [],
          avoidedSuggestions: [],
          optimalSuggestionTiming: {
            afterError: 2,
            afterSave: 1,
            duringPause: 5
          }
        },
        apiUsage: {
          totalRequests: 0,
          totalTokens: 0,
          totalCost: 0,
          lastReset: Date.now(),
          dailyUsage: []
        }
      };
    }
  }

  /**
   * Checks if a screenshot hash has been analyzed recently
   */
  async isScreenshotAnalyzed(hash: string): Promise<boolean> {
    try {
      const history = await this.getSuggestionHistory();
      return history.suggestions.some(s => s.screenshotHash === hash);
    } catch (error) {
      console.error('Failed to check screenshot analysis:', error);
      return false;
    }
  }

  /**
   * Gets recent suggestion summaries for context
   */
  async getRecentSuggestions(limit: number = 5): Promise<string[]> {
    try {
      const history = await this.getSuggestionHistory();
      return history.suggestions
        .slice(0, limit)
        .map(s => s.summary);
    } catch (error) {
      console.error('Failed to get recent suggestions:', error);
      return [];
    }
  }

  /**
   * Checks if a suggestion matches dismissed patterns
   */
  async shouldSuppressSuggestion(suggestion: Suggestion): Promise<boolean> {
    try {
      const history = await this.getSuggestionHistory();

      return history.dismissedPatterns.some(pattern => {
        const summary = suggestion.summary.toLowerCase();
        const details = suggestion.details.toLowerCase();

        return summary.includes(pattern.toLowerCase()) ||
               details.includes(pattern.toLowerCase());
      });

    } catch (error) {
      console.error('Failed to check suggestion suppression:', error);
      return false;
    }
  }

  /**
   * Gets extension settings
   */
  async getSettings(): Promise<ExtensionSettings> {
    try {
      const result = await chrome.storage.sync.get([this.SETTINGS_KEY]);
      const settings = result[this.SETTINGS_KEY] as Partial<ExtensionSettings> | undefined;

      // Return with defaults
      return {
        anthropicApiKey: settings?.anthropicApiKey || '',
        enableAutoTriggers: settings?.enableAutoTriggers ?? true,
        enablePauseDetection: settings?.enablePauseDetection ?? true,
        enableErrorDetection: settings?.enableErrorDetection ?? true,
        sidebarPosition: settings?.sidebarPosition || 'right',
        maxSuggestions: settings?.maxSuggestions || 100,
        autoTriggerInterval: settings?.autoTriggerInterval || 30, // minutes
        pauseThreshold: settings?.pauseThreshold || 30 // seconds
      };

    } catch (error) {
      console.error('Failed to get settings:', error);
      return {
        anthropicApiKey: '',
        enableAutoTriggers: true,
        enablePauseDetection: true,
        enableErrorDetection: true,
        sidebarPosition: 'right',
        maxSuggestions: 100,
        autoTriggerInterval: 30,
        pauseThreshold: 30
      };
    }
  }

  /**
   * Updates extension settings
   */
  async updateSettings(settings: Partial<ExtensionSettings>): Promise<void> {
    try {
      const currentSettings = await this.getSettings();
      const updatedSettings = { ...currentSettings, ...settings };
      await chrome.storage.sync.set({ [this.SETTINGS_KEY]: updatedSettings });
    } catch (error) {
      console.error('Failed to update settings:', error);
      throw error;
    }
  }

  /**
   * Records when a suggestion is applied
   */
  async recordAppliedSuggestion(suggestionId: string, context: string): Promise<void> {
    try {
      const history = await this.getSuggestionHistory();
      const suggestion = history.suggestions.find(s => s.id === suggestionId);

      if (suggestion) {
        const appliedSuggestion = {
          id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          originalSuggestionId: suggestionId,
          timestamp: Date.now(),
          context,
          success: true, // Assume success unless marked otherwise
          timeToApply: Date.now() - suggestion.timestamp
        };

        history.appliedSuggestions.unshift(appliedSuggestion);

        // Keep only recent applied suggestions (last 100)
        if (history.appliedSuggestions.length > 100) {
          history.appliedSuggestions = history.appliedSuggestions.slice(0, 100);
        }

        await chrome.storage.local.set({ [this.HISTORY_KEY]: history });
      }
    } catch (error) {
      console.error('Failed to record applied suggestion:', error);
    }
  }

  /**
   * Records API usage for cost tracking
   */
  async recordApiUsage(tokens: number, cost: number): Promise<void> {
    try {
      const history = await this.getSuggestionHistory();
      const today = new Date().toISOString().split('T')[0];

      history.apiUsage.totalRequests += 1;
      history.apiUsage.totalTokens += tokens;
      history.apiUsage.totalCost += cost;

      // Update daily usage
      let todayEntry = history.apiUsage.dailyUsage.find(entry => entry.date === today);
      if (!todayEntry) {
        todayEntry = { date: today, requests: 0, tokens: 0, cost: 0 };
        history.apiUsage.dailyUsage.push(todayEntry);
      }

      todayEntry.requests += 1;
      todayEntry.tokens += tokens;
      todayEntry.cost += cost;

      // Keep only last 30 days
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      history.apiUsage.dailyUsage = history.apiUsage.dailyUsage.filter(
        entry => new Date(entry.date) >= thirtyDaysAgo
      );

      await chrome.storage.local.set({ [this.HISTORY_KEY]: history });
    } catch (error) {
      console.error('Failed to record API usage:', error);
    }
  }

  /**
   * Gets API usage statistics
   */
  async getApiUsage(): Promise<import('../types').ApiUsageStats> {
    try {
      const history = await this.getSuggestionHistory();
      return history.apiUsage;
    } catch (error) {
      console.error('Failed to get API usage:', error);
      return {
        totalRequests: 0,
        totalTokens: 0,
        totalCost: 0,
        lastReset: Date.now(),
        dailyUsage: []
      };
    }
  }

  /**
   * Updates user preferences based on behavior
   */
  async updateUserPreferences(): Promise<void> {
    try {
      const history = await this.getSuggestionHistory();

      // Analyze applied suggestions to learn preferences
      const appliedTypes = history.appliedSuggestions.map(applied => {
        const suggestion = history.suggestions.find(s => s.id === applied.originalSuggestionId);
        return suggestion?.type;
      }).filter(Boolean);

      // Update preferred suggestion types
      const typeCounts: Record<string, number> = {};
      appliedTypes.forEach(type => {
        typeCounts[type!] = (typeCounts[type!] || 0) + 1;
      });

      history.userPreferences.favoritePatterns = Object.entries(typeCounts)
        .sort(([,a], [,b]) => b - a)
        .slice(0, 3)
        .map(([type]) => type);

      await chrome.storage.local.set({ [this.HISTORY_KEY]: history });
    } catch (error) {
      console.error('Failed to update user preferences:', error);
    }
  }

  /**
   * Clears all suggestion history
   */
  async clearHistory(): Promise<void> {
    try {
      const emptyHistory: SuggestionHistory = {
        suggestions: [],
        dismissedPatterns: [],
        lastCleanup: Date.now(),
        appliedSuggestions: [],
        userPreferences: {
          preferredLanguages: [],
          commonErrorTypes: [],
          favoritePatterns: [],
          avoidedSuggestions: [],
          optimalSuggestionTiming: {
            afterError: 2,
            afterSave: 1,
            duringPause: 5
          }
        },
        apiUsage: {
          totalRequests: 0,
          totalTokens: 0,
          totalCost: 0,
          lastReset: Date.now(),
          dailyUsage: []
        }
      };
      await chrome.storage.local.set({ [this.HISTORY_KEY]: emptyHistory });
    } catch (error) {
      console.error('Failed to clear history:', error);
      throw error;
    }
  }

  /**
   * Gets storage usage information
   */
  async getStorageInfo(): Promise<{ used: number; available: number; historyCount: number }> {
    try {
      const history = await this.getSuggestionHistory();
      const settings = await this.getSettings();

      // Estimate storage usage (rough calculation)
      const historySize = JSON.stringify(history).length;
      const settingsSize = JSON.stringify(settings).length;
      const totalUsed = historySize + settingsSize;

      return {
        used: totalUsed,
        available: 5242880, // 5MB Chrome extension limit
        historyCount: history.suggestions.length
      };

    } catch (error) {
      console.error('Failed to get storage info:', error);
      return {
        used: 0,
        available: 5242880,
        historyCount: 0
      };
    }
  }

  /**
   * Private helper methods
   */

  private async getMaxSuggestions(): Promise<number> {
    const settings = await this.getSettings();
    return settings.maxSuggestions;
  }

  private areSuggestionsSimilar(s1: Suggestion, s2: Suggestion): boolean {
    // Simple similarity check based on summary
    const summary1 = s1.summary.toLowerCase().trim();
    const summary2 = s2.summary.toLowerCase().trim();

    // Exact match
    if (summary1 === summary2) return true;

    // Check for high similarity (basic implementation)
    const words1 = summary1.split(/\s+/);
    const words2 = summary2.split(/\s+/);

    const commonWords = words1.filter(word =>
      words2.includes(word) && word.length > 3 // Ignore short words
    );

    // If more than 70% of significant words match, consider similar
    const significantWords = Math.max(words1.length, words2.length);
    return significantWords > 0 && (commonWords.length / significantWords) > 0.7;
  }

  private extractDismissalPattern(suggestion: Suggestion): string | null {
    // Extract key patterns from dismissed suggestions
    const summary = suggestion.summary.toLowerCase();

    // Look for common dismissal triggers
    const patterns = [
      'add comment',
      'add type',
      'add interface',
      'add prop',
      'add key',
      'missing import',
      'unused variable',
      'unused import',
      'style guide',
      'naming convention',
      'accessibility'
    ];

    for (const pattern of patterns) {
      if (summary.includes(pattern)) {
        return pattern;
      }
    }

    return null;
  }

  private async cleanupOldSuggestions(history: SuggestionHistory): Promise<void> {
    const now = Date.now();
    const cutoffTime = now - (this.CLEANUP_DAYS * 24 * 60 * 60 * 1000);

    // Only cleanup once per day
    if (history.lastCleanup > (now - 24 * 60 * 60 * 1000)) {
      return;
    }

    // Remove old suggestions
    history.suggestions = history.suggestions.filter(s => s.timestamp > cutoffTime);
    history.lastCleanup = now;

    try {
      await chrome.storage.local.set({ [this.HISTORY_KEY]: history });
    } catch (error) {
      console.error('Failed to cleanup old suggestions:', error);
    }
  }
}

// Export singleton instance
export const storageManager = StorageManager.getInstance();
