import { ContextMetadata } from '../types';

export interface IntentPattern {
  id: string;
  name: string;
  description: string;
  priority: 'high' | 'medium' | 'low';
  conditions: IntentCondition[];
  cooldown: number; // milliseconds between triggers
  lastTriggered?: number;
}

export interface IntentCondition {
  type: 'tab_switches' | 'cursor_movement' | 'typing_speed' | 'error_frequency' | 'file_saves' | 'time_idle' | 'element_focus';
  threshold: number;
  timeWindow: number; // milliseconds
}

export interface IntentState {
  tabSwitches: Array<{ timestamp: number; fromTab: string; toTab: string }>;
  cursorMovements: Array<{ timestamp: number; line: number; column: number }>;
  typingEvents: Array<{ timestamp: number; keyCount: number }>;
  errors: Array<{ timestamp: number; message: string }>;
  fileSaves: Array<{ timestamp: number; filename: string }>;
  idlePeriods: Array<{ start: number; end: number }>;
  elementFocus: Array<{ timestamp: number; element: string }>;
}

export class IntentDetector {
  private static instance: IntentDetector;
  private intentState: IntentState;
  private patterns: IntentPattern[];
  private analysisInterval: number | null = null;

  static getInstance(): IntentDetector {
    if (!IntentDetector.instance) {
      IntentDetector.instance = new IntentDetector();
    }
    return IntentDetector.instance;
  }

  constructor() {
    this.intentState = this.initializeState();
    this.patterns = this.definePatterns();
    this.startAnalysis();
  }

  /**
   * Initialize the intent tracking state
   */
  private initializeState(): IntentState {
    return {
      tabSwitches: [],
      cursorMovements: [],
      typingEvents: [],
      errors: [],
      fileSaves: [],
      idlePeriods: [],
      elementFocus: []
    };
  }

  /**
   * Define intent patterns that trigger suggestions
   */
  private definePatterns(): IntentPattern[] {
    return [
      {
        id: 'rapid_typing_pause',
        name: 'Rapid Typing Followed by Pause',
        description: 'User typed quickly then paused - might need help',
        priority: 'high',
        cooldown: 30000, // 30 seconds
        conditions: [
          { type: 'typing_speed', threshold: 50, timeWindow: 10000 }, // 50 chars in 10s
          { type: 'time_idle', threshold: 3000, timeWindow: 5000 } // 3s idle after typing
        ]
      },
      {
        id: 'repeated_errors',
        name: 'Repeated Error Pattern',
        description: 'Same error appears multiple times',
        priority: 'high',
        cooldown: 60000, // 1 minute
        conditions: [
          { type: 'error_frequency', threshold: 3, timeWindow: 300000 } // 3 errors in 5 minutes
        ]
      },
      {
        id: 'file_switching',
        name: 'Rapid File Switching',
        description: 'Switching between files quickly - might need to connect concepts',
        priority: 'medium',
        cooldown: 45000, // 45 seconds
        conditions: [
          { type: 'tab_switches', threshold: 3, timeWindow: 60000 } // 3 switches in 1 minute
        ]
      },
      {
        id: 'prolonged_idle',
        name: 'Prolonged Idle Period',
        description: 'User has been idle for extended period during coding',
        priority: 'medium',
        cooldown: 120000, // 2 minutes
        conditions: [
          { type: 'time_idle', threshold: 30000, timeWindow: 60000 } // 30s idle in 1 minute
        ]
      },
      {
        id: 'error_after_save',
        name: 'Error After File Save',
        description: 'Error occurred shortly after saving - compilation issue',
        priority: 'high',
        cooldown: 30000, // 30 seconds
        conditions: [
          { type: 'file_saves', threshold: 1, timeWindow: 10000 }, // File saved
          { type: 'error_frequency', threshold: 1, timeWindow: 30000 } // Error within 30s
        ]
      },
      {
        id: 'documentation_focus',
        name: 'Documentation Focus',
        description: 'User is reading documentation - might need implementation help',
        priority: 'low',
        cooldown: 180000, // 3 minutes
        conditions: [
          { type: 'element_focus', threshold: 30000, timeWindow: 60000 } // 30s on documentation
        ]
      }
    ];
  }

  /**
   * Start periodic analysis of intent patterns
   */
  private startAnalysis(): void {
    this.analysisInterval = window.setInterval(() => {
      this.analyzePatterns();
    }, 5000); // Analyze every 5 seconds
  }

  /**
   * Stop intent analysis
   */
  stopAnalysis(): void {
    if (this.analysisInterval) {
      clearInterval(this.analysisInterval);
      this.analysisInterval = null;
    }
  }

  /**
   * Record a tab switch event
   */
  recordTabSwitch(fromTab: string, toTab: string): void {
    this.intentState.tabSwitches.push({
      timestamp: Date.now(),
      fromTab,
      toTab
    });

    // Keep only recent events (last 10 minutes)
    this.cleanupOldEvents('tabSwitches', 600000);
  }

  /**
   * Record cursor movement
   */
  recordCursorMovement(line: number, column: number): void {
    this.intentState.cursorMovements.push({
      timestamp: Date.now(),
      line,
      column
    });

    this.cleanupOldEvents('cursorMovements', 300000); // 5 minutes
  }

  /**
   * Record typing activity
   */
  recordTyping(keyCount: number): void {
    this.intentState.typingEvents.push({
      timestamp: Date.now(),
      keyCount
    });

    this.cleanupOldEvents('typingEvents', 300000); // 5 minutes
  }

  /**
   * Record an error event
   */
  recordError(message: string): void {
    this.intentState.errors.push({
      timestamp: Date.now(),
      message
    });

    this.cleanupOldEvents('errors', 600000); // 10 minutes
  }

  /**
   * Record a file save event
   */
  recordFileSave(filename: string): void {
    this.intentState.fileSaves.push({
      timestamp: Date.now(),
      filename
    });

    this.cleanupOldEvents('fileSaves', 600000); // 10 minutes
  }

  /**
   * Record idle period
   */
  recordIdlePeriod(start: number, end: number): void {
    this.intentState.idlePeriods.push({ start, end });
    this.cleanupOldEvents('idlePeriods', 300000); // 5 minutes
  }

  /**
   * Record element focus
   */
  recordElementFocus(element: string): void {
    this.intentState.elementFocus.push({
      timestamp: Date.now(),
      element
    });

    this.cleanupOldEvents('elementFocus', 300000); // 5 minutes
  }

  /**
   * Analyze current intent patterns and return triggered patterns
   */
  analyzePatterns(): IntentPattern[] {
    const now = Date.now();
    const triggeredPatterns: IntentPattern[] = [];

    for (const pattern of this.patterns) {
      // Check cooldown
      if (pattern.lastTriggered && (now - pattern.lastTriggered) < pattern.cooldown) {
        continue;
      }

      // Check if all conditions are met
      if (this.checkPatternConditions(pattern)) {
        pattern.lastTriggered = now;
        triggeredPatterns.push(pattern);
      }
    }

    return triggeredPatterns;
  }

  /**
   * Check if a pattern's conditions are met
   */
  private checkPatternConditions(pattern: IntentPattern): boolean {
    return pattern.conditions.every(condition =>
      this.checkCondition(condition)
    );
  }

  /**
   * Check if a specific condition is met
   */
  private checkCondition(condition: IntentCondition): boolean {
    const now = Date.now();
    const timeWindow = condition.timeWindow;

    switch (condition.type) {
      case 'tab_switches':
        const recentTabSwitches = this.intentState.tabSwitches.filter(
          event => (now - event.timestamp) <= timeWindow
        );
        return recentTabSwitches.length >= condition.threshold;

      case 'cursor_movement':
        const recentCursorMovements = this.intentState.cursorMovements.filter(
          event => (now - event.timestamp) <= timeWindow
        );
        return recentCursorMovements.length >= condition.threshold;

      case 'typing_speed':
        const recentTyping = this.intentState.typingEvents.filter(
          event => (now - event.timestamp) <= timeWindow
        );
        const totalChars = recentTyping.reduce((sum, event) => sum + event.keyCount, 0);
        return totalChars >= condition.threshold;

      case 'error_frequency':
        const recentErrors = this.intentState.errors.filter(
          event => (now - event.timestamp) <= timeWindow
        );
        return recentErrors.length >= condition.threshold;

      case 'file_saves':
        const recentSaves = this.intentState.fileSaves.filter(
          event => (now - event.timestamp) <= timeWindow
        );
        return recentSaves.length >= condition.threshold;

      case 'time_idle':
        const recentIdle = this.intentState.idlePeriods.filter(
          period => (now - period.end) <= timeWindow
        );
        const totalIdleTime = recentIdle.reduce((sum, period) => sum + (period.end - period.start), 0);
        return totalIdleTime >= condition.threshold;

      case 'element_focus':
        const recentFocus = this.intentState.elementFocus.filter(
          event => (now - event.timestamp) <= timeWindow &&
                   event.element === 'documentation'
        );
        const focusTime = recentFocus.length * 5000; // Approximate 5s per focus event
        return focusTime >= condition.threshold;

      default:
        return false;
    }
  }

  /**
   * Clean up old events from state
   */
  private cleanupOldEvents<T extends keyof IntentState>(
    arrayKey: T,
    maxAge: number
  ): void {
    const now = Date.now();
    const array = this.intentState[arrayKey] as any[];

    if (Array.isArray(array)) {
      const filtered = array.filter((event: any) => {
        const timestamp = event.timestamp || event.end || event.start;
        return (now - timestamp) <= maxAge;
      });

      (this.intentState[arrayKey] as any[]) = filtered;
    }
  }

  /**
   * Get current intent state for debugging
   */
  getIntentState(): IntentState {
    return { ...this.intentState };
  }

  /**
   * Get pattern statistics
   */
  getPatternStats(): Array<{ pattern: IntentPattern; triggerCount: number; lastTriggered?: number }> {
    return this.patterns.map(pattern => ({
      pattern,
      triggerCount: pattern.lastTriggered ? 1 : 0, // Simplified - would track actual counts
      lastTriggered: pattern.lastTriggered
    }));
  }

  /**
   * Reset intent state (useful for testing)
   */
  resetState(): void {
    this.intentState = this.initializeState();
  }
}

// Export singleton instance
export const intentDetector = IntentDetector.getInstance();