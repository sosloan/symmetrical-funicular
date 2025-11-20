import { screenCapture } from '../utils/screenCapture';
import { anthropicClient } from '../utils/anthropic';
import { contextDetector } from '../utils/context';
import { contextEnrichment } from '../utils/contextEnrichment';
import { triggerSystem } from '../utils/triggers';
import { storageManager } from '../utils/storage';
import { domSnapshotExtractor } from '../utils/domSnapshot';
import { alarmManager } from '../utils/alarms';
import { tabCaptureManager } from '../utils/tabCapture';
import { accessibilityTreeExtractor } from '../utils/accessibilityTree';
import { idleDetector } from '../utils/idleDetection';
import { notificationManager } from '../utils/notifications';
import { BackgroundMessage, SidebarMessage, ContentMessage, PopupMessage, Suggestion, TriggerContext } from '../types';

// Background service worker for Chrome extension
// Handles coordination between all components

class BackgroundService {
  private isInitialized = false;

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    console.log('AI Code Assistant background service initializing...');

    // Set up message listeners
    this.setupMessageListeners();

    // Initialize alarms for background tasks
    await this.initializeAlarms();

    // Initialize trigger system
    triggerSystem.addTriggerCallback(this.handleTrigger.bind(this));
    await triggerSystem.start();

    // Initialize context monitoring
    contextDetector.startTabMonitoring();

    // Initialize idle detection
    await idleDetector.start({
      threshold: 30, // 30 seconds
      onIdle: () => {
        console.log('User became idle');
        // Could trigger gentle reminders or background analysis
      },
      onActive: () => {
        console.log('User became active');
        // Could cancel pending notifications
        notificationManager.clearAll();
      },
      onLocked: () => {
        console.log('Screen locked');
        // Stop all active captures and clear sensitive data
        tabCaptureManager.stopAllCaptures();
      }
    });

    // Initialize notifications
    await notificationManager.requestPermission();

    // Show welcome notification
    setTimeout(() => {
      notificationManager.showWelcome();
    }, 5000); // Show after 5 seconds

    this.isInitialized = true;
    console.log('AI Code Assistant background service initialized');
  }

  private setupMessageListeners(): void {
    // Listen for messages from popup, content scripts, and sidebar
    chrome.runtime.onMessage.addListener(
      (message: BackgroundMessage | SidebarMessage | ContentMessage | PopupMessage, sender, sendResponse) => {
        this.handleMessage(message, sender, sendResponse);
        // Return true to keep message channel open for async responses
        return true;
      }
    );

    // Listen for content script messages (file saves, errors)
    chrome.runtime.onMessageExternal?.addListener(
      (message: ContentMessage, sender, sendResponse) => {
        this.handleContentMessage(message, sender, sendResponse);
        return true;
      }
    );
  }

  private async handleMessage(
    message: BackgroundMessage | SidebarMessage | ContentMessage | PopupMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: any) => void
  ): Promise<void> {
    try {
      switch (message.action) {
        // Manual trigger from popup
        case 'MANUAL_TRIGGER':
          await this.handleManualTrigger();
          sendResponse({ success: true });
          break;

        // Get suggestions from storage
        case 'GET_SUGGESTIONS':
          const suggestions = await this.getRecentSuggestions();
          sendResponse({ suggestions });
          break;

        // Store new suggestion
        case 'STORE_SUGGESTION':
          if ((message as any).payload?.suggestion) {
            await storageManager.storeSuggestion((message as any).payload.suggestion);
          }
          sendResponse({ success: true });
          break;

        // Get extension settings
        case 'GET_SETTINGS':
          const settings = await storageManager.getSettings();
          sendResponse({ settings });
          break;

        // Update extension settings
        case 'UPDATE_SETTINGS':
          if ((message as any).payload?.settings) {
            await storageManager.updateSettings((message as any).payload.settings);
            await triggerSystem.updateSettings(); // Update trigger system with new settings
          }
          sendResponse({ success: true });
          break;

        // Clear suggestion history
        case 'CLEAR_HISTORY':
          await storageManager.clearHistory();
          sendResponse({ success: true });
          break;

        // Get storage information
        case 'GET_STORAGE_INFO':
          const storageInfo = await storageManager.getStorageInfo();
          sendResponse({ storageInfo });
          break;

        // Test API key
        case 'TEST_API_KEY':
          if ((message as any).payload?.apiKey) {
            const success = await anthropicClient.testApiKey((message as any).payload.apiKey);
            sendResponse({ success });
          } else {
            sendResponse({ success: false });
          }
          break;

        // Record suggestion action (apply/dismiss)
        case 'APPLY_SUGGESTION':
        case 'DISMISS_SUGGESTION':
          if ((message as any).payload?.suggestionId) {
            await storageManager.recordSuggestionAction(
              (message as any).payload.suggestionId,
              message.action === 'APPLY_SUGGESTION' ? 'applied' : 'dismissed'
            );

            // Record applied suggestion for learning
            if (message.action === 'APPLY_SUGGESTION' && (message as any).payload?.context) {
              await storageManager.recordAppliedSuggestion(
                (message as any).payload.suggestionId,
                (message as any).payload.context
              );
            }
          }
          sendResponse({ success: true });
          break;

        // Get API usage stats
        case 'GET_API_USAGE':
          const apiUsage = await storageManager.getApiUsage();
          sendResponse({ apiUsage });
          break;

        // Periodic analysis trigger
        case 'PERIODIC_ANALYSIS':
          await this.handlePeriodicAnalysis();
          sendResponse({ success: true });
          break;

        // Delayed analysis trigger
        case 'DELAYED_ANALYSIS':
          await this.handleDelayedAnalysis();
          sendResponse({ success: true });
          break;

        // Cleanup data
        case 'CLEANUP_DATA':
          await this.handleCleanup();
          sendResponse({ success: true });
          break;

        // Reset API usage
        case 'RESET_API_USAGE':
          await storageManager.clearHistory(); // This resets everything including API usage
          sendResponse({ success: true });
          break;

        default:
          console.warn('Unknown message action:', message.action);
          sendResponse({ success: false, error: 'Unknown action' });
      }
    } catch (error) {
      console.error('Message handling error:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  private async handleContentMessage(
    message: ContentMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: any) => void
  ): Promise<void> {
    try {
      switch (message.action) {
        case 'FILE_SAVED':
          await triggerSystem.triggerOnFileSave(message.payload?.fileName);
          sendResponse({ success: true });
          break;

        case 'ERROR_DETECTED':
          await triggerSystem.triggerOnError(message.payload?.error);
          sendResponse({ success: true });
          break;

        case 'PAGE_LOADED':
          // Could trigger context analysis here
          sendResponse({ success: true });
          break;

        default:
          console.warn('Unknown content message action:', message.action);
          sendResponse({ success: false, error: 'Unknown action' });
      }
    } catch (error) {
      console.error('Content message handling error:', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  private async handleManualTrigger(): Promise<void> {
    await triggerSystem.triggerManual();
  }

  private async handleTrigger(context: TriggerContext): Promise<void> {
    console.log('Processing trigger:', context);

    try {
      // First, try DOM snapshot for cheaper analysis
      const domSnapshot = await domSnapshotExtractor.extractFromActiveTab();

      let suggestions: Suggestion[] = [];

      if (domSnapshot && domSnapshotExtractor.isSnapshotSufficient(domSnapshot)) {
        console.log('Using DOM snapshot for analysis (cost-effective)');

        // Get coding context from DOM
        const codingContext = domSnapshotExtractor.getCodingContextFromSnapshot(domSnapshot);

        // Use DOM data + basic context for analysis
        const basicContext = await contextDetector.getCurrentContext();
        const suggestionSummaries = await storageManager.getRecentSuggestions(3);

        // Analyze with DOM context first
        suggestions = await anthropicClient.analyzeWithDomContext(
          domSnapshot,
          {
            focusedApp: basicContext.focusedApp,
            activeTab: basicContext.activeTab,
            previousSuggestions: suggestionSummaries,
            domContext: codingContext
          }
        );

        // If DOM analysis didn't yield good results, fall back to vision
        if (suggestions.length === 0 || suggestions.every(s => s.confidence < 0.5)) {
          console.log('DOM analysis insufficient, falling back to vision analysis');
          await this.performVisionAnalysis(context, domSnapshot);
          return;
        }
      } else {
        console.log('DOM snapshot insufficient or unavailable, using vision analysis');
        await this.performVisionAnalysis(context);
        return;
      }

      // Process suggestions (filter, store, notify)
      await this.processSuggestions(suggestions);

    } catch (error) {
      console.error('Trigger processing failed:', error);
    }
  }

  private async performVisionAnalysis(context: TriggerContext, existingDomSnapshot?: any): Promise<void> {
    try {
      // Get basic context first
      const basicContext = await contextDetector.getCurrentContext();

      // Try Tab Capture for browser-only scenarios (more efficient than full screen)
      let tabScreenshot: string | null = null;
      let accessibilitySnapshot: any = null;

      if (basicContext.activeTab?.url) {
        console.log('Attempting tab capture for browser content');

        try {
          // Capture active tab if it's a browser tab
          const capturedTab = await tabCaptureManager.captureActiveTab({
            video: false, // We just need a screenshot
            audio: false
          });

          if (capturedTab) {
            // Convert stream to screenshot
            tabScreenshot = await tabCaptureManager.streamToScreenshot(capturedTab.stream, 0.85);
            tabCaptureManager.stopCapture(capturedTab.tabId);

            if (tabScreenshot) {
              console.log('Tab capture successful, using for analysis');
            }
          }
        } catch (error) {
          console.warn('Tab capture failed, falling back to full screen:', error);
        }

        // Get accessibility tree for semantic understanding
        try {
          accessibilitySnapshot = await accessibilityTreeExtractor.getAccessibilityTree();
          if (accessibilitySnapshot) {
            console.log('Accessibility tree extracted, enhancing context analysis');
          }
        } catch (error) {
          console.warn('Accessibility tree extraction failed:', error);
        }
      }

      // Capture full screen (fallback or when tab capture insufficient)
      const screenData = await screenCapture.captureScreen();

      // Enrich context with structured data
      const enrichedContext = await contextEnrichment.enrichContext(screenData, basicContext);

      // Add tab screenshot and accessibility data to enriched context
      if (tabScreenshot) {
        enrichedContext.metadata.tabScreenshot = tabScreenshot;
      }
      if (accessibilitySnapshot) {
        enrichedContext.metadata.accessibilityContext = accessibilityTreeExtractor.getContextSummary(accessibilitySnapshot);
        enrichedContext.metadata.semanticElements = accessibilitySnapshot.interactiveElements?.length || 0;
        enrichedContext.metadata.hasEditor = accessibilitySnapshot.root ? accessibilityTreeExtractor.getCodingContext(accessibilitySnapshot).hasEditor : false;
        enrichedContext.metadata.hasTerminal = accessibilitySnapshot.root ? accessibilityTreeExtractor.getCodingContext(accessibilitySnapshot).hasTerminal : false;
      }

      // Check for sensitive data before sending to AI
      const privacyCheck = await contextEnrichment.detectSensitiveData(enrichedContext);
      if (privacyCheck.hasSensitiveData) {
        console.warn('Sensitive data detected in screenshot, blurring before analysis');
        // Use blurred image for analysis
        enrichedContext.screenshot = privacyCheck.blurredImageData || enrichedContext.screenshot;
      }

      // Get recent suggestions for context
      const suggestionSummaries = await storageManager.getRecentSuggestions(3);

      // Analyze with AI using enriched context
      const suggestions = await anthropicClient.analyzeScreenshot(
        {
          imageData: enrichedContext.screenshot,
          timestamp: screenData.timestamp,
          resolution: screenData.resolution,
          metadata: {
            focusedApp: basicContext.focusedApp,
            activeTab: basicContext.activeTab,
            previousSuggestions: suggestionSummaries
          }
        },
        {
          focusedApp: enrichedContext.metadata.activeElement,
          activeTab: basicContext.activeTab,
          previousSuggestions: suggestionSummaries,
          enrichedContext: enrichedContext.metadata
        }
      );

      await this.processSuggestions(suggestions);
    } catch (error) {
      console.error('Vision analysis failed:', error);
    }
  }

  private async processSuggestions(suggestions: Suggestion[]): Promise<void> {
    try {
      // Filter out suggestions that should be suppressed
      const filteredSuggestions = [];
      for (const suggestion of suggestions) {
        const shouldSuppress = await storageManager.shouldSuppressSuggestion(suggestion);
        if (!shouldSuppress) {
          filteredSuggestions.push(suggestion);
        }
      }

      // Store suggestions
      for (const suggestion of filteredSuggestions) {
        await storageManager.storeSuggestion(suggestion);
      }

      // Notify sidebar to show suggestions
      if (filteredSuggestions.length > 0) {
        await this.notifySidebar(filteredSuggestions);

        // Show notification for new suggestions
        await notificationManager.showSuggestionReady(
          filteredSuggestions.length,
          filteredSuggestions[0]?.summary || 'your code'
        );
      }

      console.log(`Generated ${filteredSuggestions.length} suggestions with enriched context`);
    } catch (error) {
      console.error('Failed to process suggestions:', error);
    }
  }

  private async notifySidebar(suggestions: Suggestion[]): Promise<void> {
    try {
      // Send message to sidebar (if it's open)
      const tabs = await chrome.tabs.query({});
      for (const tab of tabs) {
        try {
          await chrome.tabs.sendMessage(tab.id!, {
            action: 'SHOW_SUGGESTIONS',
            payload: { suggestions }
          } as SidebarMessage);
        } catch (error) {
          // Tab might not have sidebar injected, ignore
        }
      }
    } catch (error) {
      console.error('Failed to notify sidebar:', error);
    }
  }

  private async getRecentSuggestions(limit: number = 10): Promise<Suggestion[]> {
    try {
      const history = await storageManager.getSuggestionHistory();
      return history.suggestions.slice(0, limit);
    } catch (error) {
      console.error('Failed to get recent suggestions:', error);
      return [];
    }
  }

  private async initializeAlarms(): Promise<void> {
    try {
      // Schedule periodic analysis (every 30 minutes)
      await alarmManager.schedulePeriodicAnalysis(30);

      // Schedule daily cleanup
      await alarmManager.scheduleCleanup();

      // Schedule API usage tracking reset
      await alarmManager.scheduleApiUsageReset();

      console.log('Background alarms initialized');
    } catch (error) {
      console.error('Failed to initialize alarms:', error);
    }
  }

  private async handlePeriodicAnalysis(): Promise<void> {
    try {
      console.log('Running periodic analysis...');

      // Only run if we're in a coding context
      const context = await contextDetector.getCurrentContext();
      const isCoding = await contextDetector.isCodingContext();

      if (isCoding) {
        await triggerSystem.triggerManual();
      }
    } catch (error) {
      console.error('Periodic analysis failed:', error);
    }
  }

  private async handleDelayedAnalysis(): Promise<void> {
    try {
      console.log('Running delayed analysis...');
      await triggerSystem.triggerManual();
    } catch (error) {
      console.error('Delayed analysis failed:', error);
    }
  }

  private async handleCleanup(): Promise<void> {
    try {
      console.log('Running data cleanup...');
      // This is already handled by the storage manager's cleanupOldSuggestions
      // Could add additional cleanup logic here
    } catch (error) {
      console.error('Cleanup failed:', error);
    }
  }

  // Cleanup on extension unload
  async cleanup(): Promise<void> {
    console.log('AI Code Assistant background service cleaning up...');

    await triggerSystem.stop();
    contextDetector.stopTabMonitoring();

    this.isInitialized = false;
  }
}

// Create and initialize the service
const backgroundService = new BackgroundService();

// Initialize when service worker starts
chrome.runtime.onStartup.addListener(() => {
  backgroundService.initialize();
});

chrome.runtime.onInstalled.addListener(() => {
  backgroundService.initialize();
});

// Cleanup on unload
chrome.runtime.onSuspend.addListener(() => {
  backgroundService.cleanup();
});

// Export for potential testing
export { backgroundService };
