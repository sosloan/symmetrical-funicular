export interface DOMSnapshot {
  visibleText: string[];
  codeBlocks: Array<{
    language: string;
    code: string;
    lineNumbers?: [number, number];
  }>;
  errorElements: Array<{
    text: string;
    severity: 'error' | 'warning' | 'info';
    selector: string;
  }>;
  inputElements: Array<{
    type: string;
    value: string;
    placeholder?: string;
    selector: string;
  }>;
  terminalContent?: string;
  url: string;
  timestamp: number;
}

export class DOMSnapshotExtractor {
  private static instance: DOMSnapshotExtractor;

  static getInstance(): DOMSnapshotExtractor {
    if (!DOMSnapshotExtractor.instance) {
      DOMSnapshotExtractor.instance = new DOMSnapshotExtractor();
    }
    return DOMSnapshotExtractor.instance;
  }

  /**
   * Extract structured data from the current tab's DOM
   */
  async extractFromActiveTab(): Promise<DOMSnapshot | null> {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const activeTab = tabs[0];

      if (!activeTab?.id) return null;

      // Inject content script to extract DOM data
      const result = await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        func: extractDOMData
      });

      if (result && result[0]?.result) {
        return {
          ...result[0].result,
          url: activeTab.url || '',
          timestamp: Date.now()
        } as DOMSnapshot;
      }

      return null;
    } catch (error) {
      console.error('DOM snapshot extraction failed:', error);
      return null;
    }
  }

  /**
   * Check if DOM snapshot is sufficient (contains code/text we can analyze)
   */
  isSnapshotSufficient(snapshot: DOMSnapshot): boolean {
    const hasCode = snapshot.codeBlocks.length > 0;
    const hasErrors = snapshot.errorElements.length > 0;
    const hasTerminal = !!snapshot.terminalContent;
    const hasSubstantialText = snapshot.visibleText.some(text => text.length > 50);

    return hasCode || hasErrors || hasTerminal || hasSubstantialText;
  }

  /**
   * Get coding context summary from DOM snapshot
   */
  getCodingContextFromSnapshot(snapshot: DOMSnapshot): string {
    const context: string[] = [];

    // Add visible code blocks
    if (snapshot.codeBlocks.length > 0) {
      context.push(`Found ${snapshot.codeBlocks.length} code block(s):`);
      snapshot.codeBlocks.slice(0, 2).forEach((block, i) => {
        const lang = block.language || 'code';
        const preview = block.code.substring(0, 100) + (block.code.length > 100 ? '...' : '');
        context.push(`  ${lang}: ${preview}`);
      });
    }

    // Add error information
    if (snapshot.errorElements.length > 0) {
      const errors = snapshot.errorElements.filter(e => e.severity === 'error');
      if (errors.length > 0) {
        context.push(`Found ${errors.length} error(s) on page`);
      }
    }

    // Add terminal content
    if (snapshot.terminalContent) {
      const preview = snapshot.terminalContent.substring(0, 100);
      context.push(`Terminal output: ${preview}${snapshot.terminalContent.length > 100 ? '...' : ''}`);
    }

    // Add substantial visible text
    const substantialText = snapshot.visibleText.filter(text => text.length > 50);
    if (substantialText.length > 0) {
      context.push(`Page contains substantial text content (${substantialText.length} sections)`);
    }

    return context.join('\n');
  }

  /**
   * Determine if we need vision analysis based on DOM snapshot
   */
  shouldUseVisionAnalysis(snapshot: DOMSnapshot): boolean {
    // Use vision if we have very little structured data
    const hasMinimalData = snapshot.codeBlocks.length === 0 &&
                          snapshot.errorElements.length === 0 &&
                          !snapshot.terminalContent &&
                          snapshot.visibleText.filter(t => t.length > 20).length < 3;

    // Always use vision for certain sites that need visual understanding
    const needsVisual = this.siteNeedsVisualAnalysis(snapshot.url);

    return hasMinimalData || needsVisual;
  }

  private siteNeedsVisualAnalysis(url: string): boolean {
    const visualSites = [
      'figma.com',
      'canva.com',
      'photoshop.adobe.com',
      'draw.io',
      'excalidraw.com',
      'miro.com',
      'lucidchart.com'
    ];

    return visualSites.some(site => url.includes(site));
  }
}

/**
 * Function executed in the page context to extract DOM data
 */
function extractDOMData(): Omit<DOMSnapshot, 'url' | 'timestamp'> {
  const result = {
    visibleText: [] as string[],
    codeBlocks: [] as DOMSnapshot['codeBlocks'],
    errorElements: [] as DOMSnapshot['errorElements'],
    inputElements: [] as DOMSnapshot['inputElements'],
    terminalContent: undefined as string | undefined
  };

  // Extract visible text from elements
  const textElements = document.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, td, th, span, div');
  textElements.forEach(element => {
    const text = element.textContent?.trim();
    if (text && text.length > 10 && isElementVisible(element)) {
      result.visibleText.push(text);
    }
  });

  // Extract code blocks
  const codeSelectors = [
    'pre code', 'pre', 'code', '.code', '.syntax-highlight', '.highlight',
    '[class*="code"]', '[class*="syntax"]', '.language-*'
  ];

  codeSelectors.forEach(selector => {
    document.querySelectorAll(selector).forEach(element => {
      if (isElementVisible(element)) {
        const code = element.textContent?.trim();
        if (code && code.length > 5) {
          // Try to detect language from class names
          let language = 'text';
          const classes = element.className.split(' ');
          const langClass = classes.find(cls => cls.startsWith('language-') || cls.startsWith('lang-'));
          if (langClass) {
            language = langClass.split('-')[1];
          }

          result.codeBlocks.push({
            language,
            code: code.substring(0, 1000) // Limit size
          });
        }
      }
    });
  });

  // Extract error elements
  const errorSelectors = [
    '.error', '.errors', '.alert-danger', '.notification-error',
    '[class*="error"]', '[class*="fail"]', '.compilation-error',
    '.syntax-error', '.build-error', '.lint-error'
  ];

  errorSelectors.forEach(selector => {
    document.querySelectorAll(selector).forEach(element => {
      if (isElementVisible(element)) {
        const text = element.textContent?.trim();
        if (text && text.length > 5) {
          result.errorElements.push({
            text,
            severity: 'error',
            selector
          });
        }
      }
    });
  });

  // Extract input elements
  const inputs = document.querySelectorAll('input, textarea, [contenteditable="true"]');
  inputs.forEach(input => {
    if (isElementVisible(input)) {
      const htmlInput = input as HTMLInputElement | HTMLTextAreaElement;
      const value = htmlInput.value || htmlInput.textContent || '';

      if (value.length > 0) {
        result.inputElements.push({
          type: htmlInput.tagName.toLowerCase(),
          value: value.substring(0, 500), // Limit size
          placeholder: htmlInput.placeholder,
          selector: getSelector(input)
        });
      }
    }
  });

  // Extract terminal content
  const terminalSelectors = [
    '.terminal', '.console', '.command-line', '.shell',
    '[class*="terminal"]', '[class*="console"]', '.xterm',
    '.hyper', '.iterm', '#terminal', '#console'
  ];

  for (const selector of terminalSelectors) {
    const terminal = document.querySelector(selector);
    if (terminal && isElementVisible(terminal)) {
      const content = terminal.textContent?.trim();
      if (content && content.length > 10) {
        result.terminalContent = content.substring(0, 2000); // Limit size
        break; // Only take the first terminal found
      }
    }
  }

  // Limit arrays to prevent excessive data
  result.visibleText = result.visibleText.slice(0, 20);
  result.codeBlocks = result.codeBlocks.slice(0, 10);
  result.errorElements = result.errorElements.slice(0, 10);
  result.inputElements = result.inputElements.slice(0, 5);

  return result;
}

/**
 * Check if element is visible in viewport
 */
function isElementVisible(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 &&
         rect.top < window.innerHeight && rect.bottom > 0;
}

/**
 * Get a simple CSS selector for an element
 */
function getSelector(element: Element): string {
  if (element.id) {
    return `#${element.id}`;
  }

  if (element.className) {
    const classes = element.className.split(' ').filter(c => c);
    if (classes.length > 0) {
      return `${element.tagName.toLowerCase()}.${classes[0]}`;
    }
  }

  return element.tagName.toLowerCase();
}

// Export singleton instance
export const domSnapshotExtractor = DOMSnapshotExtractor.getInstance();
