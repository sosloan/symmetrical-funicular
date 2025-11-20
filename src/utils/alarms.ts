export interface AlarmConfig {
  name: string;
  delayInMinutes?: number;
  periodInMinutes?: number;
  when?: number;
}

export type AlarmCallback = (alarm: chrome.alarms.Alarm) => Promise<void>;

export class AlarmManager {
  private static instance: AlarmManager;
  private callbacks: Map<string, AlarmCallback> = new Map();

  static getInstance(): AlarmManager {
    if (!AlarmManager.instance) {
      AlarmManager.instance = new AlarmManager();
    }
    return AlarmManager.instance;
  }

  constructor() {
    // Listen for alarm events
    chrome.alarms.onAlarm.addListener((alarm) => {
      this.handleAlarm(alarm);
    });
  }

  /**
   * Schedule a new alarm
   */
  async scheduleAlarm(config: AlarmConfig, callback: AlarmCallback): Promise<void> {
    try {
      // Store the callback
      this.callbacks.set(config.name, callback);

      // Clear existing alarm if it exists
      await this.clearAlarm(config.name);

      // Create new alarm
      await chrome.alarms.create(config.name, {
        delayInMinutes: config.delayInMinutes,
        periodInMinutes: config.periodInMinutes,
        when: config.when
      });

      console.log(`Alarm scheduled: ${config.name}`);
    } catch (error) {
      console.error('Failed to schedule alarm:', error);
      throw error;
    }
  }

  /**
   * Clear an existing alarm
   */
  async clearAlarm(name: string): Promise<boolean> {
    try {
      const wasCleared = await chrome.alarms.clear(name);
      if (wasCleared) {
        this.callbacks.delete(name);
        console.log(`Alarm cleared: ${name}`);
      }
      return wasCleared;
    } catch (error) {
      console.error('Failed to clear alarm:', error);
      return false;
    }
  }

  /**
   * Clear all alarms
   */
  async clearAllAlarms(): Promise<void> {
    try {
      await chrome.alarms.clearAll();
      this.callbacks.clear();
      console.log('All alarms cleared');
    } catch (error) {
      console.error('Failed to clear all alarms:', error);
    }
  }

  /**
   * Get all scheduled alarms
   */
  async getAllAlarms(): Promise<chrome.alarms.Alarm[]> {
    try {
      return await chrome.alarms.getAll();
    } catch (error) {
      console.error('Failed to get alarms:', error);
      return [];
    }
  }

  /**
   * Handle alarm firing
   */
  private async handleAlarm(alarm: chrome.alarms.Alarm): Promise<void> {
    const callback = this.callbacks.get(alarm.name);
    if (callback) {
      try {
        await callback(alarm);
      } catch (error) {
        console.error(`Alarm callback failed for ${alarm.name}:`, error);
      }
    } else {
      console.warn(`No callback found for alarm: ${alarm.name}`);
    }
  }

  /**
   * Schedule periodic context analysis
   */
  async schedulePeriodicAnalysis(intervalMinutes: number): Promise<void> {
    await this.scheduleAlarm({
      name: 'periodic-analysis',
      periodInMinutes: intervalMinutes
    }, async (alarm) => {
      console.log('Running periodic analysis...');

      // Trigger analysis if we're in a coding context
      try {
        const result = await chrome.runtime.sendMessage({
          action: 'PERIODIC_ANALYSIS'
        });

        if (result?.success) {
          console.log('Periodic analysis completed');
        }
      } catch (error) {
        console.error('Periodic analysis failed:', error);
      }
    });
  }

  /**
   * Schedule delayed analysis (useful for after errors or saves)
   */
  async scheduleDelayedAnalysis(delayMinutes: number): Promise<void> {
    await this.scheduleAlarm({
      name: 'delayed-analysis',
      delayInMinutes: delayMinutes
    }, async (alarm) => {
      console.log('Running delayed analysis...');

      try {
        const result = await chrome.runtime.sendMessage({
          action: 'DELAYED_ANALYSIS'
        });

        if (result?.success) {
          console.log('Delayed analysis completed');
        }
      } catch (error) {
        console.error('Delayed analysis failed:', error);
      }
    });
  }

  /**
   * Schedule cleanup tasks
   */
  async scheduleCleanup(): Promise<void> {
    await this.scheduleAlarm({
      name: 'daily-cleanup',
      periodInMinutes: 1440 // 24 hours
    }, async (alarm) => {
      console.log('Running daily cleanup...');

      try {
        const result = await chrome.runtime.sendMessage({
          action: 'CLEANUP_DATA'
        });

        if (result?.success) {
          console.log('Cleanup completed');
        }
      } catch (error) {
        console.error('Cleanup failed:', error);
      }
    });
  }

  /**
   * Schedule API usage tracking reset
   */
  async scheduleApiUsageReset(): Promise<void> {
    await this.scheduleAlarm({
      name: 'api-usage-reset',
      periodInMinutes: 1440 // Daily reset
    }, async (alarm) => {
      console.log('Resetting API usage counters...');

      try {
        const result = await chrome.runtime.sendMessage({
          action: 'RESET_API_USAGE'
        });

        if (result?.success) {
          console.log('API usage reset completed');
        }
      } catch (error) {
        console.error('API usage reset failed:', error);
      }
    });
  }

  /**
   * Update alarm schedules based on user preferences
   */
  async updateSchedules(settings: {
    analysisInterval?: number;
    enablePeriodicAnalysis?: boolean;
    enableCleanup?: boolean;
  }): Promise<void> {
    // Clear existing alarms
    await this.clearAllAlarms();

    // Schedule new alarms based on settings
    if (settings.enablePeriodicAnalysis && settings.analysisInterval) {
      await this.schedulePeriodicAnalysis(settings.analysisInterval);
    }

    if (settings.enableCleanup) {
      await this.scheduleCleanup();
      await this.scheduleApiUsageReset();
    }
  }
}

// Export singleton instance
export const alarmManager = AlarmManager.getInstance();
