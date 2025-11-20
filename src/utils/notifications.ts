export interface NotificationOptions {
  title: string;
  message: string;
  iconUrl?: string;
  type?: 'basic' | 'image' | 'list' | 'progress';
  priority?: number;
  requireInteraction?: boolean;
  silent?: boolean;
  actions?: NotificationAction[];
  data?: any;
  onClick?: () => void;
  onClose?: () => void;
  onAction?: (actionIndex: number) => void;
}

export interface NotificationAction {
  action: string;
  title: string;
  icon?: string;
}

export interface NotificationQueueItem extends NotificationOptions {
  id: string;
  timestamp: number;
  expiresAt?: number;
}

export class NotificationManager {
  private static instance: NotificationManager;
  private notificationQueue: Map<string, NotificationQueueItem> = new Map();
  private maxConcurrentNotifications = 3;
  private activeNotifications = 0;
  private permissionGranted = false;

  static getInstance(): NotificationManager {
    if (!NotificationManager.instance) {
      NotificationManager.instance = new NotificationManager();
    }
    return NotificationManager.instance;
  }

  /**
   * Check if notifications are supported
   */
  static isSupported(): boolean {
    return !!(chrome?.notifications?.create);
  }

  /**
   * Request notification permission
   */
  async requestPermission(): Promise<boolean> {
    try {
      if (!NotificationManager.isSupported()) {
        console.warn('Chrome notifications not supported');
        return false;
      }

      // For Chrome extensions, permissions are handled in manifest
      // We can still check if notifications are enabled
      this.permissionGranted = true;
      console.log('Notification permission granted');
      return true;
    } catch (error) {
      console.error('Notification permission request failed:', error);
      return false;
    }
  }

  /**
   * Show a notification
   */
  async show(options: NotificationOptions): Promise<string | null> {
    if (!this.permissionGranted) {
      console.warn('Notification permission not granted');
      return null;
    }

    if (this.activeNotifications >= this.maxConcurrentNotifications) {
      // Queue the notification
      return this.queueNotification(options);
    }

    try {
      const notificationId = `ai-assistant-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      const notificationOptions: chrome.notifications.NotificationOptions = {
        type: options.type || 'basic',
        iconUrl: options.iconUrl || chrome.runtime.getURL('icon128.png'),
        title: options.title,
        message: options.message,
        priority: options.priority || 0,
        requireInteraction: options.requireInteraction || false,
        silent: options.silent || false,
        ...(options.actions && { buttons: options.actions.map(action => ({ title: action.title })) })
      } as chrome.notifications.NotificationOptions;

      await new Promise<string>((resolve) => {
        chrome.notifications.create(notificationId, notificationOptions as any, (createdId) => {
          resolve(createdId);
        });
      });

      // Set up event listeners
      this.setupNotificationListeners(notificationId, options);

      this.activeNotifications++;
      console.log(`Notification shown: ${options.title}`);

      return notificationId;

    } catch (error) {
      console.error('Failed to show notification:', error);
      return null;
    }
  }

  /**
   * Queue a notification when max concurrent limit is reached
   */
  private queueNotification(options: NotificationOptions): string {
    const queueItem: NotificationQueueItem = {
      ...options,
      id: `queued-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      timestamp: Date.now(),
      expiresAt: Date.now() + (5 * 60 * 1000) // Expire after 5 minutes
    };

    this.notificationQueue.set(queueItem.id, queueItem);
    console.log(`Notification queued: ${options.title}`);

    return queueItem.id;
  }

  /**
   * Process queued notifications
   */
  private async processQueue(): Promise<void> {
    if (this.activeNotifications >= this.maxConcurrentNotifications) {
      return;
    }

    // Clean expired notifications
    const now = Date.now();
    for (const [id, item] of this.notificationQueue) {
      if (item.expiresAt && now > item.expiresAt) {
        this.notificationQueue.delete(id);
      }
    }

    // Show next queued notification
    const nextItem = this.notificationQueue.values().next().value;
    if (nextItem) {
      this.notificationQueue.delete(nextItem.id);
      await this.show(nextItem);
    }
  }

  /**
   * Set up notification event listeners
   */
  private setupNotificationListeners(notificationId: string, options: NotificationOptions): void {
    // Handle notification click
    const onClicked = (clickedId: string) => {
      if (clickedId === notificationId) {
        options.onClick?.();
        this.clear(notificationId);
        chrome.notifications.onClicked.removeListener(onClicked);
      }
    };

    // Handle notification close
    const onClosed = (closedId: string) => {
      if (closedId === notificationId) {
        options.onClose?.();
        this.activeNotifications = Math.max(0, this.activeNotifications - 1);
        this.processQueue();
        chrome.notifications.onClosed.removeListener(onClosed);
      }
    };

    // Handle button clicks
    const onButtonClicked = (clickedId: string, buttonIndex: number) => {
      if (clickedId === notificationId) {
        options.onAction?.(buttonIndex);
        this.clear(notificationId);
        chrome.notifications.onButtonClicked.removeListener(onButtonClicked);
      }
    };

    chrome.notifications.onClicked.addListener(onClicked);
    chrome.notifications.onClosed.addListener(onClosed);
    chrome.notifications.onButtonClicked.addListener(onButtonClicked);
  }

  /**
   * Clear a specific notification
   */
  clear(notificationId: string): void {
    try {
      chrome.notifications.clear(notificationId);
      this.activeNotifications = Math.max(0, this.activeNotifications - 1);
      this.processQueue();
    } catch (error) {
      console.error('Failed to clear notification:', error);
    }
  }

  /**
   * Clear all notifications
   */
  clearAll(): void {
    try {
      // Clear all active notifications
      chrome.notifications.getAll((notifications) => {
        const ids = Object.keys(notifications);
        ids.forEach(id => chrome.notifications.clear(id));
      });

      this.activeNotifications = 0;
      this.notificationQueue.clear();
    } catch (error) {
      console.error('Failed to clear all notifications:', error);
    }
  }

  /**
   * Predefined notification templates
   */
  async showSuggestionReady(suggestionCount: number, context: string): Promise<string | null> {
    return this.show({
      title: 'AI Assistant Ready',
      message: `Found ${suggestionCount} suggestion${suggestionCount > 1 ? 's' : ''} for ${context}`,
      iconUrl: chrome.runtime.getURL('icon128.png'),
      requireInteraction: false,
      silent: true,
      actions: [
        { action: 'view', title: 'View Suggestions' },
        { action: 'dismiss', title: 'Later' }
      ],
      onClick: () => {
        // Focus the sidebar or popup
        chrome.runtime.sendMessage({ action: 'SHOW_SUGGESTIONS' });
      },
      onAction: (actionIndex) => {
        if (actionIndex === 0) {
          chrome.runtime.sendMessage({ action: 'SHOW_SUGGESTIONS' });
        }
      }
    });
  }

  async showErrorStuck(errorMessage: string, timeStuck: number): Promise<string | null> {
    const minutes = Math.floor(timeStuck / 60);
    const message = minutes > 0
      ? `You've been stuck on this error for ${minutes} minute${minutes > 1 ? 's' : ''}`
      : `You've been seeing this error for ${Math.floor(timeStuck)} seconds`;

    return this.show({
      title: 'Need Help?',
      message,
      iconUrl: chrome.runtime.getURL('icon128.png'),
      requireInteraction: true,
      priority: 1,
      actions: [
        { action: 'analyze', title: 'Get Suggestions' },
        { action: 'ignore', title: 'I\'m Good' }
      ],
      onAction: (actionIndex) => {
        if (actionIndex === 0) {
          chrome.runtime.sendMessage({ action: 'MANUAL_TRIGGER' });
        }
      }
    });
  }

  async showTypingPauseDetected(pauseTime: number): Promise<string | null> {
    return this.show({
      title: 'Taking a Break?',
      message: `You've been paused for ${pauseTime}s. Need coding suggestions?`,
      iconUrl: chrome.runtime.getURL('icon128.png'),
      requireInteraction: false,
      silent: true,
      actions: [
        { action: 'analyze', title: 'Analyze Screen' },
        { action: 'continue', title: 'Keep Working' }
      ],
      onAction: (actionIndex) => {
        if (actionIndex === 0) {
          chrome.runtime.sendMessage({ action: 'MANUAL_TRIGGER' });
        }
      }
    });
  }

  async showApiUsageWarning(usage: { requests: number; cost: number }, limit: number): Promise<string | null> {
    return this.show({
      title: 'API Usage Alert',
      message: `You've used ${usage.requests} requests this month ($${usage.cost.toFixed(2)}). ${limit - usage.requests} remaining.`,
      iconUrl: chrome.runtime.getURL('icon128.png'),
      requireInteraction: true,
      priority: 2,
      actions: [
        { action: 'view', title: 'View Usage' },
        { action: 'settings', title: 'Adjust Settings' }
      ],
      onAction: (actionIndex) => {
        if (actionIndex === 0) {
          // Focus extension popup by creating a new window
          chrome.windows.create({
            url: chrome.runtime.getURL('popup/popup.html'),
            type: 'popup',
            width: 400,
            height: 600
          });
        }
      }
    });
  }

  async showWelcome(): Promise<string | null> {
    return this.show({
      title: 'AI Assistant Active',
      message: 'I\'m watching your coding session. Use Cmd+Shift+K for manual analysis.',
      iconUrl: chrome.runtime.getURL('icon128.png'),
      requireInteraction: false,
      silent: true
    });
  }

  /**
   * Get notification statistics
   */
  getStats(): {
    active: number;
    queued: number;
    permissionGranted: boolean;
  } {
    return {
      active: this.activeNotifications,
      queued: this.notificationQueue.size,
      permissionGranted: this.permissionGranted
    };
  }

  /**
   * Update notification settings
   */
  updateSettings(settings: {
    maxConcurrent?: number;
    enableNotifications?: boolean;
  }): void {
    if (settings.maxConcurrent !== undefined) {
      this.maxConcurrentNotifications = settings.maxConcurrent;
    }

    if (settings.enableNotifications !== undefined) {
      this.permissionGranted = settings.enableNotifications;
    }
  }
}

// Export singleton instance
export const notificationManager = NotificationManager.getInstance();
