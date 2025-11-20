// Global type declaration for IdleDetector API
declare global {
  interface Window {
    IdleDetector?: any;
  }
}

export interface IdleState {
  state: 'active' | 'idle' | 'locked';
  timestamp: number;
  idleThreshold?: number;
}

export interface IdleDetectionOptions {
  threshold: number; // seconds
  onStateChange?: (state: IdleState) => void;
  onIdle?: () => void;
  onActive?: () => void;
  onLocked?: () => void;
}

export class IdleDetector {
  private static instance: IdleDetector;
  private idleState: IdleState = { state: 'active', timestamp: Date.now() };
  private options: IdleDetectionOptions | null = null;
  private intervalId: number | null = null;
  private lastActivityTime = Date.now();
  private screenLocked = false;

  static getInstance(): IdleDetector {
    if (!IdleDetector.instance) {
      IdleDetector.instance = new IdleDetector();
    }
    return IdleDetector.instance;
  }

  /**
   * Check if Idle Detection API is supported
   */
  static isSupported(): boolean {
    return !!((window as any)?.IdleDetector || (chrome && (chrome as any).idle));
  }

  /**
   * Start idle detection with options
   */
  async start(options: IdleDetectionOptions): Promise<void> {
    this.options = options;

    // Try modern Idle Detection API first
    if (window.IdleDetector) {
      await this.startModernIdleDetection(options);
    } else if (chrome && (chrome as any).idle) {
      // Fallback to Chrome's idle API
      this.startChromeIdleDetection(options);
    } else {
      console.warn('Idle Detection API not supported');
      // Fallback to activity-based detection
      this.startActivityBasedDetection(options);
    }
  }

  /**
   * Start modern Idle Detection API
   */
  private async startModernIdleDetection(options: IdleDetectionOptions): Promise<void> {
    try {
      const IdleDetectorClass = (window as any).IdleDetector;
      if (!IdleDetectorClass) {
        throw new Error('IdleDetector not available');
      }

      const idleDetector = new IdleDetectorClass();

      // Request permission if needed
      const state = await (idleDetector as any).requestPermission();
      if (state !== 'granted') {
        console.warn('Idle detection permission denied, using fallback');
        this.startActivityBasedDetection(options);
        return;
      }

      idleDetector.addEventListener('change', () => {
        const state = (idleDetector as any).state;
        const newIdleState: IdleState = {
          state,
          timestamp: Date.now(),
          idleThreshold: options.threshold
        };

        this.handleStateChange(newIdleState, options);
      });

      await idleDetector.start({
        threshold: options.threshold * 1000 // Convert to milliseconds
      });

      console.log(`Modern idle detection started with ${options.threshold}s threshold`);

    } catch (error) {
      console.error('Modern idle detection failed:', error);
      this.startActivityBasedDetection(options);
    }
  }

  /**
   * Start Chrome's idle detection API
   */
  private startChromeIdleDetection(options: IdleDetectionOptions): void {
    const chromeIdle = (chrome as any).idle;

    const checkIdleState = () => {
      chromeIdle.queryState(options.threshold, (idleState: string) => {
        const state = idleState === 'active' ? 'active' :
                     idleState === 'idle' ? 'idle' : 'locked';

        const newIdleState: IdleState = {
          state,
          timestamp: Date.now(),
          idleThreshold: options.threshold
        };

        this.handleStateChange(newIdleState, options);
      });
    };

    // Check every second
    this.intervalId = window.setInterval(checkIdleState, 1000);
    console.log(`Chrome idle detection started with ${options.threshold}s threshold`);
  }

  /**
   * Fallback activity-based detection
   */
  private startActivityBasedDetection(options: IdleDetectionOptions): void {
    const checkActivity = () => {
      const now = Date.now();
      const timeSinceActivity = (now - this.lastActivityTime) / 1000;

      let state: 'active' | 'idle' | 'locked' = 'active';
      if (this.screenLocked) {
        state = 'locked';
      } else if (timeSinceActivity >= options.threshold) {
        state = 'idle';
      }

      const newIdleState: IdleState = {
        state,
        timestamp: now,
        idleThreshold: options.threshold
      };

      if (newIdleState.state !== this.idleState.state) {
        this.handleStateChange(newIdleState, options);
      }
    };

    // Check every second
    this.intervalId = window.setInterval(checkActivity, 1000);
    console.log(`Activity-based idle detection started with ${options.threshold}s threshold`);

    // Track user activity
    this.setupActivityTracking();
  }

  /**
   * Set up activity tracking for fallback detection
   */
  private setupActivityTracking(): void {
    const updateActivity = () => {
      this.lastActivityTime = Date.now();
      this.screenLocked = false;
    };

    // Track various user interactions
    const events = [
      'mousedown', 'mousemove', 'keypress', 'scroll',
      'touchstart', 'click', 'focus', 'blur'
    ];

    events.forEach(event => {
      document.addEventListener(event, updateActivity, true);
    });

    // Track visibility changes (for lock detection)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        // User might have locked the screen or switched tabs
        // We'll assume locked after a short delay if no activity
        setTimeout(() => {
          if (Date.now() - this.lastActivityTime > 5000) {
            this.screenLocked = true;
          }
        }, 2000);
      } else {
        this.screenLocked = false;
        updateActivity();
      }
    });

    // Initial activity
    updateActivity();
  }

  /**
   * Handle idle state changes
   */
  private handleStateChange(newState: IdleState, options: IdleDetectionOptions): void {
    const previousState = this.idleState.state;
    this.idleState = newState;

    // Call general state change handler
    options.onStateChange?.(newState);

    // Call specific handlers
    if (newState.state === 'idle' && previousState !== 'idle') {
      options.onIdle?.();
    } else if (newState.state === 'active' && previousState !== 'active') {
      options.onActive?.();
    } else if (newState.state === 'locked' && previousState !== 'locked') {
      options.onLocked?.();
    }

    console.log(`Idle state changed: ${previousState} → ${newState.state}`);
  }

  /**
   * Stop idle detection
   */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }

    // Clean up event listeners if they exist
    // Note: In a real implementation, you'd want to track and remove specific listeners

    console.log('Idle detection stopped');
  }

  /**
   * Get current idle state
   */
  getCurrentState(): IdleState {
    return { ...this.idleState };
  }

  /**
   * Check if user is currently idle
   */
  isIdle(): boolean {
    return this.idleState.state === 'idle';
  }

  /**
   * Check if screen is locked
   */
  isLocked(): boolean {
    return this.idleState.state === 'locked';
  }

  /**
   * Get time since last activity (for activity-based detection)
   */
  getTimeSinceActivity(): number {
    return (Date.now() - this.lastActivityTime) / 1000;
  }

  /**
   * Force state update (useful for testing)
   */
  forceStateUpdate(state: 'active' | 'idle' | 'locked'): void {
    const newState: IdleState = {
      state,
      timestamp: Date.now(),
      idleThreshold: this.options?.threshold
    };

    this.handleStateChange(newState, this.options || {
      threshold: 30,
      onStateChange: () => {}
    });
  }
}

// Export singleton instance
export const idleDetector = IdleDetector.getInstance();
