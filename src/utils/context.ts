import { ScreenCaptureData } from '../types';
import { triggerSystem } from './triggers';

export interface ContextMetadata {
  focusedApp?: string;
  activeTab?: chrome.tabs.Tab | null;
  activeWindow?: chrome.windows.Window | null;
  allTabs?: chrome.tabs.Tab[];
  timestamp: number;
  previousSuggestions?: string[];
}

export class ContextDetector {
  private static instance: ContextDetector;
  private lastActiveTab: chrome.tabs.Tab | null = null;
  private tabChangeTimer: number | null = null;

  static getInstance(): ContextDetector {
    if (!ContextDetector.instance) {
      ContextDetector.instance = new ContextDetector();
    }
    return ContextDetector.instance;
  }

  /**
   * Gets current context metadata including active tab, window, and app info
   */
  async getCurrentContext(): Promise<ContextMetadata> {
    try {
      const [activeTab, activeWindow, allTabs] = await Promise.all([
        this.getActiveTab(),
        this.getActiveWindow(),
        this.getAllTabs()
      ]);

      // Try to detect focused application (limited capabilities in web extensions)
      const focusedApp = await this.detectFocusedApplication(activeTab);

      return {
        focusedApp,
        activeTab,
        activeWindow,
        allTabs: allTabs || [],
        timestamp: Date.now()
      };

    } catch (error) {
      console.error('Failed to get context:', error);
      return {
        timestamp: Date.now()
      };
    }
  }

  /**
   * Gets the currently active tab
   */
  private async getActiveTab(): Promise<chrome.tabs.Tab | null> {
    // Check if chrome.tabs API is available (not available in content scripts)
    if (!chrome.tabs || !chrome.tabs.query) {
      return null;
    }
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return tabs[0] || null;
    } catch (error) {
      console.error('Failed to get active tab:', error);
      return null;
    }
  }

  /**
   * Gets the currently active window
   */
  private async getActiveWindow(): Promise<chrome.windows.Window | null> {
    // Check if chrome.windows API is available (not available in content scripts)
    if (!chrome.windows || !chrome.windows.getAll) {
      return null;
    }
    try {
      const windows = await chrome.windows.getAll({ populate: false });
      const focusedWindow = windows.find(w => w.focused);
      return focusedWindow || windows[0] || null;
    } catch (error) {
      console.error('Failed to get active window:', error);
      return null;
    }
  }

  /**
   * Gets all open tabs (limited to avoid performance issues)
   */
  private async getAllTabs(): Promise<chrome.tabs.Tab[]> {
    // Check if chrome.tabs API is available (not available in content scripts)
    if (!chrome.tabs || !chrome.tabs.query) {
      return [];
    }
    try {
      const tabs = await chrome.tabs.query({});
      // Limit to most recent 20 tabs for performance
      return tabs.slice(-20);
    } catch (error) {
      console.error('Failed to get all tabs:', error);
      return [];
    }
  }

  /**
   * Attempts to detect the focused application (very limited in web extensions)
   * This is mostly based on URL patterns and tab titles
   */
  private async detectFocusedApplication(activeTab?: chrome.tabs.Tab | null): Promise<string | undefined> {
    if (!activeTab?.url) return undefined;

    try {
      const url = new URL(activeTab.url);

      // Common development tools and IDEs
      if (url.hostname.includes('github.com')) return 'GitHub';
      if (url.hostname.includes('stackoverflow.com')) return 'Stack Overflow';
      if (url.hostname.includes('docs.google.com')) return 'Google Docs';
      if (url.hostname.includes('notion.so')) return 'Notion';
      if (url.hostname.includes('figma.com')) return 'Figma';
      if (url.hostname.includes('codepen.io')) return 'CodePen';
      if (url.hostname.includes('jsfiddle.net')) return 'JSFiddle';
      if (url.hostname.includes('replit.com')) return 'Replit';
      if (url.hostname.includes('codesandbox.io')) return 'CodeSandbox';

      // Code editors and IDEs
      if (url.hostname.includes('vscode.dev') || activeTab.title?.includes('Visual Studio Code')) return 'VS Code';
      if (url.hostname.includes('github.dev')) return 'GitHub.dev';

      // Documentation sites
      if (url.hostname.includes('developer.mozilla.org')) return 'MDN Web Docs';
      if (url.hostname.includes('reactjs.org') || url.hostname.includes('react.dev')) return 'React Docs';
      if (url.hostname.includes('vuejs.org')) return 'Vue.js Docs';
      if (url.hostname.includes('angular.io')) return 'Angular Docs';
      if (url.hostname.includes('nodejs.org')) return 'Node.js Docs';
      if (url.hostname.includes('typescriptlang.org')) return 'TypeScript Docs';

      // Package managers and tools
      if (url.hostname.includes('npmjs.com')) return 'NPM';
      if (url.hostname.includes('yarnpkg.com')) return 'Yarn';

      // Browser developer tools detection
      if (activeTab.title?.includes('DevTools') || activeTab.title?.includes('Developer Tools')) {
        return 'Browser DevTools';
      }

      // Generic detection based on title patterns
      const title = activeTab.title?.toLowerCase() || '';
      if (title.includes('terminal') || title.includes('console') || title.includes('command')) {
        return 'Terminal/Console';
      }

      if (title.includes('editor') || title.includes('ide') || title.includes('code')) {
        return 'Code Editor';
      }

      // Default to browser
      return 'Web Browser';

    } catch (error) {
      console.error('Failed to detect application:', error);
      return undefined;
    }
  }

  /**
   * Monitors for tab changes and activity
   */
  startTabMonitoring(): void {
    // Check if chrome.tabs API is available (not available in content scripts)
    if (!chrome.tabs || !chrome.tabs.onActivated) {
      return;
    }
    
    if (this.tabChangeTimer) return;

    // Listen for tab activation
    chrome.tabs.onActivated.addListener(async (activeInfo) => {
      try {
        const tab = await chrome.tabs.get(activeInfo.tabId);
        this.lastActiveTab = tab;
        this.onTabChanged(tab);
      } catch (error) {
        console.error('Tab activation monitoring error:', error);
      }
    });

    // Listen for tab updates (URL/title changes)
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (changeInfo.status === 'complete' && tab.active) {
        this.lastActiveTab = tab;
        this.onTabChanged(tab);
      }
    });

    // Periodic check for activity
    this.tabChangeTimer = window.setInterval(() => {
      this.checkForInactivity();
    }, 5000);
  }

  /**
   * Stops tab monitoring
   */
  stopTabMonitoring(): void {
    if (this.tabChangeTimer) {
      clearInterval(this.tabChangeTimer);
      this.tabChangeTimer = null;
    }
  }

  /**
   * Called when active tab changes
   */
  private onTabChanged(tab: chrome.tabs.Tab): void {
    // Record tab switch for intent detection
    if (this.lastActiveTab && this.lastActiveTab.id !== tab.id) {
      const fromTab = this.lastActiveTab.title || 'unknown';
      const toTab = tab.title || 'unknown';
      triggerSystem.recordActivity('tab_switch', { fromTab, toTab });
    }

    console.log('Active tab changed:', tab.title, tab.url);
  }

  /**
   * Checks for user inactivity (for pause detection)
   */
  private async checkForInactivity(): Promise<void> {
    try {
      const currentTab = await this.getActiveTab();
      if (currentTab && this.lastActiveTab) {
        // If same tab is active for extended period, could trigger pause analysis
        // This would be used by the trigger system
      }
    } catch (error) {
      console.error('Inactivity check error:', error);
    }
  }

  /**
   * Gets context-aware metadata for screenshot analysis
   */
  async enrichScreenshotData(screenData: ScreenCaptureData): Promise<ScreenCaptureData> {
    const context = await this.getCurrentContext();

    return {
      ...screenData,
      metadata: {
        focusedApp: context.focusedApp,
        activeTab: context.activeTab,
        // Could add previous suggestions here from storage
      }
    };
  }

  /**
   * Determines if the current context suggests coding activity
   */
  async isCodingContext(): Promise<boolean> {
    const context = await this.getCurrentContext();

    if (!context.activeTab?.url) return false;

    const url = context.activeTab.url.toLowerCase();
    const title = (context.activeTab.title || '').toLowerCase();

    // Check for common coding indicators
    const codingPatterns = [
      // URLs
      'github.com',
      'gitlab.com',
      'bitbucket.org',
      'vscode.dev',
      'github.dev',
      'codesandbox.io',
      'replit.com',
      'codepen.io',
      'jsfiddle.net',
      'localhost:',
      '127.0.0.1:',

      // File extensions in titles
      '.js', '.ts', '.jsx', '.tsx', '.py', '.java', '.cpp', '.c', '.html', '.css',
      '.php', '.rb', '.go', '.rs', '.swift', '.kt', '.scala',

      // IDE/Editor indicators
      'visual studio code',
      'webstorm',
      'intellij',
      'atom',
      'sublime',
      'vim',
      'emacs',
      'nano'
    ];

    return codingPatterns.some(pattern =>
      url.includes(pattern) || title.includes(pattern)
    );
  }

  /**
   * Gets development environment information
   */
  async getDevEnvironmentInfo(): Promise<{
    hasDevTools: boolean;
    hasTerminal: boolean;
    hasEditor: boolean;
    frameworks: string[];
  }> {
    const context = await this.getCurrentContext();

    const result = {
      hasDevTools: false,
      hasTerminal: false,
      hasEditor: false,
      frameworks: [] as string[]
    };

    if (!context.allTabs) return result;

    for (const tab of context.allTabs) {
      const title = (tab.title || '').toLowerCase();
      const url = (tab.url || '').toLowerCase();

      // Check for dev tools
      if (title.includes('devtools') || title.includes('developer tools') ||
          url.includes('chrome://devtools')) {
        result.hasDevTools = true;
      }

      // Check for terminal
      if (title.includes('terminal') || title.includes('console') ||
          title.includes('command') || title.includes('shell')) {
        result.hasTerminal = true;
      }

      // Check for code editors
      if (title.includes('vscode') || title.includes('code') ||
          title.includes('editor') || title.includes('ide')) {
        result.hasEditor = true;
      }

      // Detect frameworks (basic detection)
      if (url.includes('react')) result.frameworks.push('React');
      if (url.includes('vue')) result.frameworks.push('Vue');
      if (url.includes('angular')) result.frameworks.push('Angular');
      if (url.includes('svelte')) result.frameworks.push('Svelte');
      if (url.includes('next')) result.frameworks.push('Next.js');
      if (url.includes('nuxt')) result.frameworks.push('Nuxt.js');
    }

    // Remove duplicates
    result.frameworks = [...new Set(result.frameworks)];

    return result;
  }
}

// Export singleton instance
export const contextDetector = ContextDetector.getInstance();
