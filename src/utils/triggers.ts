import { TriggerContext, ExtensionSettings } from '../types';
import { contextDetector } from './context';
import { intentDetector } from './intentDetector';
import { storageManager } from './storage';

export type TriggerCallback = (context: TriggerContext) => Promise<void>;

export class TriggerSystem {
  private static instance: TriggerSystem;
  private callbacks: Set<TriggerCallback> = new Set();
  private isActive = false;

  // Timers for automatic triggers
  private pauseDetectionTimer: number | null = null;
  private intervalTimer: number | null = null;
  private intentAnalysisTimer: number | null = null;
  private lastActivityTime = Date.now();
  private lastScreenshotHash = '';

  // State tracking
  private consecutiveErrors = 0;
  private lastErrorTime = 0;

  static getInstance(): TriggerSystem {
    if (!TriggerSystem.instance) {
      TriggerSystem.instance = new TriggerSystem();
    }
    return TriggerSystem.instance;
  }

  /**
   * Starts the trigger system
   */
  async start(): Promise<void> {
    if (this.isActive) return;

    this.isActive = true;
    console.log('Trigger system started');

    // Start context monitoring
    contextDetector.startTabMonitoring();

    // Start intent analysis
    this.startIntentAnalysis();

    // Start automatic triggers
    await this.startAutomaticTriggers();

    // Listen for manual triggers
    this.setupManualTriggerListener();
  }

  /**
   * Stops the trigger system
   */
  async stop(): Promise<void> {
    if (!this.isActive) return;

    this.isActive = false;
    console.log('Trigger system stopped');

    // Stop context monitoring
    contextDetector.stopTabMonitoring();

    // Stop intent analysis
    this.stopIntentAnalysis();

    // Clear timers
    this.clearTimers();

    // Remove listeners
    this.callbacks.clear();
  }

  /**
   * Registers a callback for trigger events
   */
  addTriggerCallback(callback: TriggerCallback): void {
    this.callbacks.add(callback);
  }

  /**
   * Unregisters a trigger callback
   */
  removeTriggerCallback(callback: TriggerCallback): void {
    this.callbacks.delete(callback);
  }

  /**
   * Manually triggers analysis
   */
  async triggerManual(): Promise<void> {
    await this.fireTrigger({
      type: 'manual',
      timestamp: Date.now()
    });
  }

  /**
   * Triggers analysis after file save
   */
  async triggerOnFileSave(fileName?: string): Promise<void> {
    if (!(await this.shouldTrigger('auto-save'))) return;

    await this.fireTrigger({
      type: 'auto-save',
      timestamp: Date.now(),
      reason: `File saved: ${fileName || 'unknown'}`
    });
  }

  /**
   * Triggers analysis after error detection
   */
  async triggerOnError(errorMessage?: string): Promise<void> {
    if (!(await this.shouldTrigger('auto-error'))) return;

    this.consecutiveErrors++;
    this.lastErrorTime = Date.now();

    // Only trigger on repeated errors or significant errors
    if (this.consecutiveErrors >= 2 || this.isSignificantError(errorMessage)) {
      await this.fireTrigger({
        type: 'auto-error',
        timestamp: Date.now(),
        reason: `Error detected: ${errorMessage || 'unknown error'}`
      });
    }

    // Reset error counter after some time
    setTimeout(() => {
      this.consecutiveErrors = Math.max(0, this.consecutiveErrors - 1);
    }, 30000); // 30 seconds
  }

  /**
   * Triggers analysis after user pause
   */
  async triggerOnPause(): Promise<void> {
    if (!(await this.shouldTrigger('auto-pause'))) return;

    await this.fireTrigger({
      type: 'auto-pause',
      timestamp: Date.now(),
      reason: 'User paused for extended period'
    });
  }

  /**
   * Triggers analysis on interval
   */
  async triggerOnInterval(): Promise<void> {
    if (!(await this.shouldTrigger('auto-interval'))) return;

    // Only trigger if context suggests coding activity
    const isCoding = await contextDetector.isCodingContext();
    if (!isCoding) return;

    await this.fireTrigger({
      type: 'auto-interval',
      timestamp: Date.now(),
      reason: 'Periodic check during coding activity'
    });
  }

  /**
   * Private methods
   */

  private async startAutomaticTriggers(): Promise<void> {
    const settings = await storageManager.getSettings();

    if (settings.enablePauseDetection) {
      this.startPauseDetection(settings.pauseThreshold);
    }

    if (settings.enableAutoTriggers) {
      this.startIntervalTrigger(settings.autoTriggerInterval);
    }
  }

  private startPauseDetection(thresholdSeconds: number): void {
    this.clearPauseDetection();

    this.pauseDetectionTimer = window.setInterval(async () => {
      try {
        const context = await contextDetector.getCurrentContext();
        // Analyze intent patterns
        const triggeredPatterns = intentDetector.analyzePatterns();

        // Smart pause detection - trigger if no recent activity and patterns suggest need for help
        const shouldTrigger = triggeredPatterns.length > 0 || (Date.now() - this.lastActivityTime) > (thresholdSeconds * 1000);

        if (shouldTrigger) {
          await this.triggerOnPause();
          this.lastActivityTime = Date.now(); // Reset to prevent spam
        }
      } catch (error) {
        console.error('Smart pause detection error:', error);
      }
    }, 15000); // Check every 15 seconds (less frequent for performance)
  }

  private startIntervalTrigger(intervalMinutes: number): void {
    this.clearIntervalTrigger();

    const intervalMs = intervalMinutes * 60 * 1000;
    this.intervalTimer = window.setInterval(() => {
      this.triggerOnInterval();
    }, intervalMs);
  }

  private clearTimers(): void {
    this.clearPauseDetection();
    this.clearIntervalTrigger();
    this.stopIntentAnalysis();
  }

  private clearPauseDetection(): void {
    if (this.pauseDetectionTimer) {
      clearInterval(this.pauseDetectionTimer);
      this.pauseDetectionTimer = null;
    }
  }

  private clearIntervalTrigger(): void {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  private setupManualTriggerListener(): void {
    // Listen for manual trigger messages from popup/content scripts
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'MANUAL_TRIGGER') {
        this.triggerManual().then(() => {
          sendResponse({ success: true });
        }).catch((error) => {
          sendResponse({ success: false, error: error.message });
        });
        return true; // Keep message channel open for async response
      }
    });
  }

  private async shouldTrigger(triggerType: TriggerContext['type']): Promise<boolean> {
    if (!this.isActive) return false;

    const settings = await storageManager.getSettings();

    // Check if this trigger type is enabled
    switch (triggerType) {
      case 'manual':
        return true; // Manual triggers are always allowed
      case 'auto-save':
        return settings.enableAutoTriggers;
      case 'auto-error':
        return settings.enableErrorDetection;
      case 'auto-pause':
        return settings.enablePauseDetection;
      case 'auto-interval':
        return settings.enableAutoTriggers;
      default:
        return false;
    }
  }

  private async fireTrigger(context: TriggerContext): Promise<void> {
    try {
      // Update activity time
      this.lastActivityTime = Date.now();

      // Fire all callbacks
      const promises = Array.from(this.callbacks).map(callback =>
        callback(context).catch(error => {
          console.error('Trigger callback error:', error);
        })
      );

      await Promise.allSettled(promises);

    } catch (error) {
      console.error('Failed to fire trigger:', error);
    }
  }

  private isSignificantError(errorMessage?: string): boolean {
    if (!errorMessage) return false;

    const significantPatterns = [
      'syntaxerror',
      'referenceerror',
      'typeerror',
      'compilation failed',
      'build failed',
      'cannot resolve',
      'module not found',
      'unexpected token'
    ];

    const lowerMessage = errorMessage.toLowerCase();
    return significantPatterns.some(pattern => lowerMessage.includes(pattern));
  }

  /**
   * Updates trigger settings (called when settings change)
   */
  async updateSettings(): Promise<void> {
    const settings = await storageManager.getSettings();

    // Restart automatic triggers with new settings
    this.clearTimers();
    await this.startAutomaticTriggers();
  }

  /**
   * Gets trigger system status
   */
  getStatus(): {
    isActive: boolean;
    pauseDetectionActive: boolean;
    intervalTriggerActive: boolean;
    lastActivityTime: number;
    consecutiveErrors: number;
  } {
    return {
      isActive: this.isActive,
      pauseDetectionActive: !!this.pauseDetectionTimer,
      intervalTriggerActive: !!this.intervalTimer,
      lastActivityTime: this.lastActivityTime,
      consecutiveErrors: this.consecutiveErrors
    };
  }

  /**
   * Resets error tracking (useful for testing)
   */
  resetErrorTracking(): void {
    this.consecutiveErrors = 0;
    this.lastErrorTime = 0;
  }

  /**
   * Smart pause detection based on user intent
   */
  private async shouldTriggerSmartPause(intent: any, thresholdSeconds: number): Promise<boolean> {
    const now = Date.now();
    const timeSinceActivity = (now - this.lastActivityTime) / 1000;

    // Don't trigger if not enough time has passed
    if (timeSinceActivity < thresholdSeconds) {
      return false;
    }

    // Don't trigger for idle users
    if (intent.intent === 'idle') {
      return false;
    }

    // High confidence triggers
    if (intent.confidence > 0.7) {
      // Trigger for debugging intent (user might be stuck)
      if (intent.intent === 'debugging') {
        return true;
      }

      // Trigger for coding intent with errors
      if (intent.intent === 'coding' && intent.context.errorFrequency > 0) {
        return true;
      }

      // Trigger for learning intent (might need help)
      if (intent.intent === 'learning') {
        return true;
      }
    }

    // Medium confidence triggers with additional conditions
    if (intent.confidence > 0.5) {
      // Trigger if user has been focused for a while but paused
      if (intent.intent === 'coding' && intent.context.typingPatterns.focusTime > thresholdSeconds * 2) {
        return true;
      }

      // Trigger if reviewing with low activity (might be confused)
      if (intent.intent === 'reviewing' && intent.context.cursorBehavior.movement === 'static') {
        return true;
      }
    }

    // Low confidence fallback - only trigger for very long pauses in coding context
    if (intent.intent === 'coding' && timeSinceActivity > thresholdSeconds * 2) {
      return true;
    }

    return false;
  }

  /**
   * Forces activity update (useful for testing pause detection)
   */
  updateActivity(): void {
    this.lastActivityTime = Date.now();
  }

  /**
   * Starts periodic intent analysis
   */
  private startIntentAnalysis(): void {
    this.stopIntentAnalysis();

    this.intentAnalysisTimer = window.setInterval(() => {
      this.analyzeIntentPatterns();
    }, 5000); // Analyze every 5 seconds
  }

  /**
   * Stops intent analysis
   */
  private stopIntentAnalysis(): void {
    if (this.intentAnalysisTimer) {
      clearInterval(this.intentAnalysisTimer);
      this.intentAnalysisTimer = null;
    }
  }

  /**
   * Analyzes current intent patterns and triggers if needed
   */
  private async analyzeIntentPatterns(): Promise<void> {
    try {
      const triggeredPatterns = intentDetector.analyzePatterns();

      for (const pattern of triggeredPatterns) {
        console.log(`Intent pattern triggered: ${pattern.name}`);

        // Trigger analysis with intent context
        await this.fireTrigger({
          type: 'auto-intent',
          timestamp: Date.now(),
          reason: `Intent detected: ${pattern.description}`,
          intentPattern: pattern.id
        });
      }
    } catch (error) {
      console.error('Intent analysis error:', error);
    }
  }

  /**
   * Records user activity for intent detection
   */
  recordActivity(type: 'tab_switch' | 'typing' | 'error' | 'file_save' | 'element_focus', data?: any): void {
    switch (type) {
      case 'tab_switch':
        if (data?.fromTab && data?.toTab) {
          intentDetector.recordTabSwitch(data.fromTab, data.toTab);
        }
        break;
      case 'typing':
        intentDetector.recordTyping(data?.keyCount || 1);
        break;
      case 'error':
        if (data?.message) {
          intentDetector.recordError(data.message);
        }
        break;
      case 'file_save':
        if (data?.filename) {
          intentDetector.recordFileSave(data.filename);
        }
        break;
      case 'element_focus':
        if (data?.element) {
          intentDetector.recordElementFocus(data.element);
        }
        break;
    }

    // Update activity time for pause detection
    this.lastActivityTime = Date.now();
  }

}

// Export singleton instance
export const triggerSystem = TriggerSystem.getInstance();
