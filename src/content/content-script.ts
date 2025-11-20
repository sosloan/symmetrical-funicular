import { ContentMessage } from '../types';
import { triggerSystem } from '../utils/triggers';

// Content script that runs on all web pages
// Detects file saves, errors, and injects the sidebar UI

class ContentScript {
  private isInitialized = false;
  private lastSavedContent = '';
  private errorObserver: MutationObserver | null = null;
  private consoleErrors: string[] = [];
  private originalConsoleError: typeof console.error | null = null;

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    console.log('AI Code Assistant content script initializing...');

    // Set up event listeners
    this.setupFileSaveDetection();
    this.setupErrorDetection();
    this.setupConsoleMonitoring();

    // Notify background script that page loaded
    await this.sendMessage({
      action: 'PAGE_LOADED',
      payload: {
        url: window.location.href
      }
    });

    this.isInitialized = true;
    console.log('AI Code Assistant content script initialized');
  }

  private setupFileSaveDetection(): void {
    // Monitor for common file save indicators

    // Keyboard shortcuts (Ctrl+S, Cmd+S)
    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 's') {
        event.preventDefault(); // Prevent browser save dialog
        this.handleFileSave();
      }
    });

    // Track typing activity for intent detection
    let typingBuffer = '';
    let lastTypingTime = 0;

    document.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement | HTMLTextAreaElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || (target as any).contentEditable === 'true')) {
        const now = Date.now();

        // Accumulate typing
        if (now - lastTypingTime < 1000) { // Within 1 second
          typingBuffer += target.value?.slice(-10) || 'x'; // Rough character count
        } else {
          // Send accumulated typing
          if (typingBuffer.length > 0) {
            triggerSystem.recordActivity('typing', typingBuffer.length);
          }
          typingBuffer = target.value?.slice(-10) || 'x';
        }

        lastTypingTime = now;
      }
    });

    // Monitor for file input changes (upload dialogs)
    document.addEventListener('change', (event) => {
      const target = event.target as HTMLInputElement;
      if (target.type === 'file' && target.files && target.files.length > 0) {
        this.handleFileSave(target.files[0].name);
      }
    });

    // Monitor for content changes in code editors
    this.monitorCodeEditors();

    // Monitor for form submissions (could indicate saving)
    document.addEventListener('submit', () => {
      this.handleFileSave();
    });

    // Track mouse movements for cursor behavior analysis
    let lastMousePosition = { x: 0, y: 0 };
    document.addEventListener('mousemove', (event) => {
      const currentPosition = { x: event.clientX, y: event.clientY };

      // Only record significant movements to avoid spam
      const distance = Math.sqrt(
        Math.pow(currentPosition.x - lastMousePosition.x, 2) +
        Math.pow(currentPosition.y - lastMousePosition.y, 2)
      );

      // Cursor tracking disabled for now
      lastMousePosition = currentPosition;
    });

    // Additional activity tracking could be added here later
  }

  private monitorCodeEditors(): void {
    // Common code editor selectors and monitoring strategies

    const editorSelectors = [
      // Monaco Editor (VS Code)
      '.monaco-editor',
      // CodeMirror
      '.CodeMirror',
      // Ace Editor
      '.ace_editor',
      // Generic contenteditable with code
      '[contenteditable][data-language]',
      '[contenteditable].language-*',
      // Textarea with syntax highlighting
      'textarea[data-lang]',
      'textarea.language-*'
    ];

    // Check for editors periodically
    const checkForEditors = () => {
      for (const selector of editorSelectors) {
        const editors = document.querySelectorAll(selector);
        editors.forEach((editor) => {
          this.attachEditorMonitor(editor as HTMLElement);
        });
      }
    };

    // Initial check
    checkForEditors();

    // Check periodically for dynamically loaded editors
    setInterval(checkForEditors, 5000);

    // Also check when DOM changes
    const observer = new MutationObserver(() => {
      checkForEditors();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  private attachEditorMonitor(editor: HTMLElement): void {
    // Avoid duplicate monitoring
    if (editor.hasAttribute('data-ai-monitored')) return;
    editor.setAttribute('data-ai-monitored', 'true');

    // Different monitoring strategies for different editors
    if (editor.classList.contains('monaco-editor')) {
      this.monitorMonacoEditor(editor);
    } else if (editor.classList.contains('CodeMirror')) {
      this.monitorCodeMirror(editor);
    } else if (editor.classList.contains('ace_editor')) {
      this.monitorAceEditor(editor);
    } else if (editor.contentEditable === 'true') {
      this.monitorContentEditable(editor);
    }
  }

  private monitorMonacoEditor(editor: HTMLElement): void {
    // Monitor Monaco editor model changes
    const checkContent = () => {
      try {
        // This is a simplified approach - in practice, you'd need to access the Monaco API
        const currentContent = editor.textContent || '';
        if (currentContent !== this.lastSavedContent && currentContent.length > 0) {
          this.lastSavedContent = currentContent;
          // Monaco often autosaves, so we don't trigger on every change
          // Record typing activity for intent detection
          triggerSystem.recordActivity('typing', { keyCount: Math.max(1, currentContent.length - (this.lastSavedContent?.length || 0)) });
        }
      } catch (error) {
        // Ignore errors in content checking
      }
    };

    // Check periodically
    setInterval(checkContent, 10000);
  }

  private monitorCodeMirror(editor: HTMLElement): void {
    // Monitor CodeMirror changes
    const checkContent = () => {
      try {
        const currentContent = editor.textContent || '';
        if (currentContent !== this.lastSavedContent && currentContent.length > 0) {
          this.lastSavedContent = currentContent;
          // Record typing activity
          triggerSystem.recordActivity('typing', { keyCount: Math.max(1, currentContent.length - (this.lastSavedContent?.length || 0)) });
        }
      } catch (error) {
        // Ignore errors
      }
    };

    setInterval(checkContent, 10000);
  }

  private monitorAceEditor(editor: HTMLElement): void {
    // Monitor Ace editor changes
    const checkContent = () => {
      try {
        const currentContent = editor.textContent || '';
        if (currentContent !== this.lastSavedContent && currentContent.length > 0) {
          this.lastSavedContent = currentContent;
        }
      } catch (error) {
        // Ignore errors
      }
    };

    setInterval(checkContent, 10000);
  }

  private monitorContentEditable(editor: HTMLElement): void {
    // Monitor contenteditable changes
    let timeout: number;
    let keyCount = 0;
    editor.addEventListener('input', () => {
      keyCount++;
      clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        // Record typing activity
        if (keyCount > 0) {
          triggerSystem.recordActivity('typing', { keyCount });
          keyCount = 0;
        }

        const currentContent = editor.textContent || '';
        if (currentContent !== this.lastSavedContent && currentContent.length > 0) {
          this.lastSavedContent = currentContent;
        }
      }, 1000);
    });
  }

  private setupErrorDetection(): void {
    // Monitor for error messages in the DOM
    this.errorObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            this.checkForErrors(node);
          });
        }
      }
    });

    this.errorObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style']
    });

    // Also check for existing error messages
    this.checkForErrors(document.body);
  }

  private checkForErrors(node: Node): void {
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const element = node as Element;

    // Common error indicators
    const errorSelectors = [
      '.error',
      '.errors',
      '.compilation-error',
      '.syntax-error',
      '.build-error',
      '.lint-error',
      '[class*="error"]',
      '[class*="Error"]',
      '.alert-danger',
      '.notification-error'
    ];

    for (const selector of errorSelectors) {
      if (element.matches && element.matches(selector)) {
        const errorText = element.textContent?.trim();
        if (errorText && errorText.length > 10 && !this.consoleErrors.includes(errorText)) {
          this.consoleErrors.push(errorText);
          triggerSystem.recordActivity('error');
          this.handleErrorDetected(errorText);
        }
        break;
      }
    }

    // Check child elements
    element.querySelectorAll(errorSelectors.join(', ')).forEach((errorEl) => {
      const errorText = errorEl.textContent?.trim();
      if (errorText && errorText.length > 10 && !this.consoleErrors.includes(errorText)) {
        this.consoleErrors.push(errorText);
        this.handleErrorDetected(errorText);
      }
    });
  }

  private setupConsoleMonitoring(): void {
    // Monitor console.error calls
    this.originalConsoleError = console.error;

    console.error = (...args) => {
      // Call original
      if (this.originalConsoleError) {
        this.originalConsoleError.apply(console, args);
      }

      // Extract error message
      const errorMessage = args.map(arg =>
        typeof arg === 'string' ? arg : String(arg)
      ).join(' ');

      if (errorMessage.length > 10 && !this.consoleErrors.includes(errorMessage)) {
        this.consoleErrors.push(errorMessage);
        triggerSystem.recordActivity('error');
        this.handleErrorDetected(errorMessage);
      }
    };

    // Monitor for unhandled errors
    window.addEventListener('error', (event) => {
      const errorMessage = `${event.message} at ${event.filename}:${event.lineno}`;
      if (!this.consoleErrors.includes(errorMessage)) {
        this.consoleErrors.push(errorMessage);
        triggerSystem.recordActivity('error');
        this.handleErrorDetected(errorMessage);
      }
    });

    // Monitor for unhandled promise rejections
    window.addEventListener('unhandledrejection', (event) => {
      const errorMessage = `Unhandled promise rejection: ${String(event.reason)}`;
      if (!this.consoleErrors.includes(errorMessage)) {
        this.consoleErrors.push(errorMessage);
        triggerSystem.recordActivity('error');
        this.handleErrorDetected(errorMessage);
      }
    });

    // Clean up error history periodically
    setInterval(() => {
      if (this.consoleErrors.length > 50) {
        this.consoleErrors = this.consoleErrors.slice(-25);
      }
    }, 300000); // 5 minutes
  }

  private async handleFileSave(fileName?: string): Promise<void> {
    try {
      const filename = fileName || this.extractFileName();

      // Record activity for intent detection
      triggerSystem.recordActivity('file_save', { filename });

      await this.sendMessage({
        action: 'FILE_SAVED',
        payload: {
          fileName: filename,
          url: window.location.href
        }
      });
    } catch (error) {
      console.error('Failed to send file save message:', error);
    }
  }

  private async handleErrorDetected(errorMessage: string): Promise<void> {
    try {
      // Record activity for intent detection
      triggerSystem.recordActivity('error', { message: errorMessage });

      await this.sendMessage({
        action: 'ERROR_DETECTED',
        payload: {
          error: errorMessage,
          url: window.location.href
        }
      });
    } catch (error) {
      console.error('Failed to send error message:', error);
    }
  }

  private extractFileName(): string {
    // Try to extract filename from URL or page title
    const url = window.location.href;
    const title = document.title;

    // Check URL for file extension
    const urlMatch = url.match(/[\/\\]([^\/\\]+\.[a-zA-Z0-9]+)(?:\?|#|$)/);
    if (urlMatch) {
      return urlMatch[1];
    }

    // Check title for file pattern
    const titleMatch = title.match(/([^\/\\]+\.[a-zA-Z0-9]+)(?:\s|$)/);
    if (titleMatch) {
      return titleMatch[1];
    }

    // Fallback to hostname
    try {
      return new URL(url).hostname;
    } catch {
      return 'unknown';
    }
  }

  private async sendMessage(message: ContentMessage): Promise<void> {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response && response.success) {
          resolve();
        } else {
          reject(new Error(response?.error || 'Unknown error'));
        }
      });
    });
  }

  cleanup(): void {
    // Restore original console.error
    if (this.originalConsoleError) {
      (console as any).error = this.originalConsoleError;
    }

    // Disconnect observers
    if (this.errorObserver) {
      this.errorObserver.disconnect();
    }

    this.isInitialized = false;
  }
}

// Create and initialize content script
const contentScript = new ContentScript();

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    contentScript.initialize();
  });
} else {
  contentScript.initialize();
}

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
  contentScript.cleanup();
});

// Export for potential testing
export { contentScript };
