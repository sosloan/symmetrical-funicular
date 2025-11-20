import { ScreenCaptureData, ContextMetadata } from '../types';

export interface EnrichedContext {
  screenshot: string;
  metadata: {
    visibleCode?: {
      language: string;
      snippet: string;
      lineNumbers: [number, number];
      filename?: string;
    };
    terminalOutput?: string;
    errorMessages?: string[];
    openFiles?: string[];
    lastAction?: 'save' | 'compile' | 'search' | 'pause' | 'error';
    cursorPosition?: {
      line: number;
      column: number;
    };
    selectedText?: string;
    activeElement?: string; // 'editor' | 'terminal' | 'browser' | 'documentation'
    // New properties from Tier 2 APIs
    accessibilityContext?: string;
    semanticElements?: number;
    hasEditor?: boolean;
    hasTerminal?: boolean;
    tabScreenshot?: string;
  };
}

export class ContextEnrichment {
  private static instance: ContextEnrichment;
  private ocrWorker: Worker | null = null;

  static getInstance(): ContextEnrichment {
    if (!ContextEnrichment.instance) {
      ContextEnrichment.instance = new ContextEnrichment();
    }
    return ContextEnrichment.instance;
  }

  /**
   * Enrich screenshot data with structured context
   */
  async enrichContext(screenData: ScreenCaptureData, context: ContextMetadata): Promise<EnrichedContext> {
    const enriched: EnrichedContext = {
      screenshot: screenData.imageData,
      metadata: {
        lastAction: this.detectLastAction(context),
        activeElement: this.detectActiveElement(context),
        openFiles: await this.extractOpenFiles(context),
        cursorPosition: await this.extractCursorPosition(context)
      }
    };

    // Extract visible code from screenshot (basic OCR-based approach)
    const visibleCode = await this.extractVisibleCode(screenData);
    if (visibleCode) {
      enriched.metadata.visibleCode = visibleCode;
    }

    // Extract terminal output
    const terminalOutput = await this.extractTerminalOutput(screenData);
    if (terminalOutput) {
      enriched.metadata.terminalOutput = terminalOutput;
    }

    // Extract error messages
    const errorMessages = await this.extractErrorMessages(screenData);
    if (errorMessages.length > 0) {
      enriched.metadata.errorMessages = errorMessages;
    }

    // Extract selected text
    const selectedText = await this.extractSelectedText(context);
    if (selectedText) {
      enriched.metadata.selectedText = selectedText;
    }

    return enriched;
  }

  /**
   * Detect the user's last action based on context
   */
  private detectLastAction(context: ContextMetadata): EnrichedContext['metadata']['lastAction'] {
    // This would be enhanced with more sophisticated detection
    // For now, use basic heuristics
    if (context.timestamp) {
      const timeSinceAction = Date.now() - context.timestamp;
      if (timeSinceAction < 5000) return 'save';
      if (timeSinceAction > 30000) return 'pause';
    }
    return 'search'; // Default assumption
  }

  /**
   * Detect what element the user is actively interacting with
   */
  private detectActiveElement(context: ContextMetadata): string {
    if (!context.activeTab?.url) return 'unknown';

    const url = context.activeTab.url.toLowerCase();
    const title = (context.activeTab.title || '').toLowerCase();

    // Code editors
    if (url.includes('vscode.dev') || url.includes('github.dev') ||
        title.includes('visual studio code') || title.includes('cursor') ||
        title.includes('webstorm') || title.includes('intellij')) {
      return 'editor';
    }

    // Terminals
    if (title.includes('terminal') || title.includes('console') ||
        title.includes('command') || title.includes('shell') ||
        url.includes('localhost:') || url.includes('127.0.0.1:')) {
      return 'terminal';
    }

    // Documentation
    if (url.includes('docs.') || url.includes('developer.') ||
        url.includes('reactjs.org') || url.includes('vuejs.org') ||
        url.includes('angular.io') || url.includes('nodejs.org') ||
        title.includes('documentation') || title.includes('docs')) {
      return 'documentation';
    }

    // Stack Overflow / Q&A sites
    if (url.includes('stackoverflow.com') || url.includes('github.com') ||
        url.includes('reddit.com') || url.includes('dev.to')) {
      return 'qa-site';
    }

    return 'browser';
  }

  /**
   * Extract open files from the current context
   */
  private async extractOpenFiles(context: ContextMetadata): Promise<string[]> {
    // This is a simplified implementation
    // In a real implementation, you'd query the IDE's API or use accessibility APIs
    const openFiles: string[] = [];

    if (context.activeTab?.title) {
      // Try to extract filenames from tab titles
      const fileMatches = context.activeTab.title.match(/([a-zA-Z0-9_-]+\.[a-zA-Z0-9]+)/g);
      if (fileMatches) {
        openFiles.push(...fileMatches);
      }
    }

    return openFiles;
  }

  /**
   * Extract cursor position (simplified)
   */
  private async extractCursorPosition(context: ContextMetadata): Promise<{ line: number; column: number } | undefined> {
    // This would require more sophisticated integration with code editors
    // For now, return undefined - could be enhanced later
    return undefined;
  }

  /**
   * Extract selected text from context
   */
  private async extractSelectedText(context: ContextMetadata): Promise<string | undefined> {
    // This would require integration with the content script to get actual selection
    // For now, return undefined - could be enhanced later
    return undefined;
  }

  /**
   * Extract visible code from screenshot using basic pattern recognition
   * This is a simplified implementation - real OCR would be more sophisticated
   */
  private async extractVisibleCode(screenData: ScreenCaptureData): Promise<EnrichedContext['metadata']['visibleCode']> {
    // This is a placeholder for OCR-based code extraction
    // In a real implementation, you'd use Tesseract.js or similar
    // For now, return undefined
    return undefined;
  }

  /**
   * Extract terminal output from screenshot
   */
  private async extractTerminalOutput(screenData: ScreenCaptureData): Promise<string | undefined> {
    // This is a placeholder for terminal output extraction
    // Would use OCR to find terminal-like text patterns
    return undefined;
  }

  /**
   * Extract error messages from screenshot
   */
  private async extractErrorMessages(screenData: ScreenCaptureData): Promise<string[]> {
    // This is a placeholder for error message extraction
    // Would use OCR + pattern matching to find error messages
    return [];
  }

  /**
   * Privacy guard: scan for sensitive data patterns
   */
  async detectSensitiveData(enrichedContext: EnrichedContext): Promise<{
    hasSensitiveData: boolean;
    sensitiveRegions: Array<{ x: number; y: number; width: number; height: number }>;
    blurredImageData?: string;
  }> {
    const result = {
      hasSensitiveData: false,
      sensitiveRegions: [] as Array<{ x: number; y: number; width: number; height: number }>,
      blurredImageData: enrichedContext.screenshot
    };

    // Common sensitive data patterns
    const sensitivePatterns = [
      /API_KEY\s*[=:]\s*['"]?([a-zA-Z0-9_-]{20,})['"]?/gi,
      /password\s*[=:]\s*['"]?([^'"\s]{8,})['"]?/gi,
      /secret\s*[=:]\s*['"]?([a-zA-Z0-9_-]{20,})['"]?/gi,
      /token\s*[=:]\s*['"]?([a-zA-Z0-9_-]{20,})['"]?/gi,
      /sk-[a-zA-Z0-9_-]{20,}/gi, // OpenAI style keys
      /Bearer\s+[a-zA-Z0-9_-]{20,}/gi, // Bearer tokens
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi, // Emails (basic)
    ];

    // Check metadata for sensitive data
    const metadataText = JSON.stringify(enrichedContext.metadata);

    for (const pattern of sensitivePatterns) {
      if (pattern.test(metadataText)) {
        result.hasSensitiveData = true;
        break;
      }
    }

    // If sensitive data detected, we'd blur the image
    // For now, just flag it - real implementation would use canvas to blur regions

    return result;
  }

  /**
   * Get coding context summary for better AI prompts
   */
  getCodingContextSummary(enrichedContext: EnrichedContext): string {
    const { metadata } = enrichedContext;
    let summary = '';

    if (metadata.activeElement) {
      summary += `User is actively using: ${metadata.activeElement}. `;
    }

    if (metadata.visibleCode) {
      summary += `Visible code: ${metadata.visibleCode.language} (${metadata.visibleCode.lineNumbers[0]}-${metadata.visibleCode.lineNumbers[1]}). `;
    }

    if (metadata.errorMessages?.length) {
      summary += `Errors present: ${metadata.errorMessages.length} error(s) detected. `;
    }

    if (metadata.terminalOutput) {
      summary += `Terminal activity detected. `;
    }

    if (metadata.lastAction) {
      summary += `Last action: ${metadata.lastAction}. `;
    }

    return summary.trim() || 'General coding activity detected.';
  }
}

// Export singleton instance
export const contextEnrichment = ContextEnrichment.getInstance();