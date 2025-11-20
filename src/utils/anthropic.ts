import { ScreenCaptureData, Suggestion, ExtensionSettings } from '../types';
import { EnrichedContext } from './contextEnrichment';

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicContent[];
}

interface AnthropicContent {
  type: 'text' | 'image';
  text?: string;
  source?: {
    type: 'base64';
    media_type: 'image/jpeg';
    data: string;
  };
}

interface AnthropicResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  content: Array<{
    type: 'text';
    text: string;
  }>;
  model: string;
  stop_reason: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

export class AnthropicClient {
  private static instance: AnthropicClient;
  private readonly API_URL = 'https://api.anthropic.com/v1/messages';
  private readonly MODEL = 'claude-3-5-sonnet-20241022';

  static getInstance(): AnthropicClient {
    if (!AnthropicClient.instance) {
      AnthropicClient.instance = new AnthropicClient();
    }
    return AnthropicClient.instance;
  }

  /**
   * Analyzes a screenshot and returns coding suggestions
   */
  async analyzeScreenshot(
    screenData: ScreenCaptureData,
    context?: {
      focusedApp?: string;
      activeTab?: chrome.tabs.Tab | null;
      previousSuggestions?: string[];
      enrichedContext?: any;
    }
  ): Promise<Suggestion[]> {
    try {
      const apiKey = await this.getApiKey();
      if (!apiKey) {
        throw new Error('Anthropic API key not configured');
      }

      const messages = this.buildMessages(screenData, context);
      const response = await this.makeApiCall(apiKey, messages);
      const suggestions = this.parseResponse(response, screenData);

      return suggestions;

    } catch (error) {
      console.error('Anthropic API error:', error);
      throw new Error(`Failed to analyze screenshot: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Analyzes a screenshot with enriched context data for better suggestions
   */
  async analyzeScreenshotWithEnrichedContext(
    enrichedContext: EnrichedContext,
    previousSuggestions: string[] = []
  ): Promise<Suggestion[]> {
    try {
      const apiKey = await this.getApiKey();
      if (!apiKey) {
        throw new Error('Anthropic API key not configured');
      }

      const messages = this.buildEnrichedMessages(enrichedContext, previousSuggestions);
      const response = await this.makeApiCall(apiKey, messages);
      const suggestions = this.parseResponse(response, {
        imageData: enrichedContext.screenshot,
        timestamp: Date.now(),
        resolution: { width: 1920, height: 1080 } // Default resolution
      });

      return suggestions;

    } catch (error) {
      console.error('Anthropic API error with enriched context:', error);
      throw new Error(`Failed to analyze screenshot: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Builds the conversation messages for Claude
   */
  private buildMessages(
    screenData: ScreenCaptureData,
    context?: { focusedApp?: string; activeTab?: chrome.tabs.Tab | null; previousSuggestions?: string[] }
  ): AnthropicMessage[] {
    const systemPrompt = this.getSystemPrompt();

    const content: AnthropicContent[] = [
      {
        type: 'image',
        source: {
          type: 'base64',
          media_type: 'image/jpeg',
          data: screenData.imageData
        }
      },
      {
        type: 'text',
        text: this.buildUserPrompt(context)
      }
    ];

    return [
      {
        role: 'user',
        content
      }
    ];
  }

  /**
   * Gets the system prompt describing the AI assistant role
   */
  private getSystemPrompt(): string {
    return `You are an AI-powered coding assistant integrated into a Chrome extension with screen vision capabilities. You can see the user's entire development environment including their IDE, browser windows, documentation, and any other visible content.

## Core Capabilities

**Visual Analysis:**
- Read and analyze code in any visible editor or browser tab
- Identify file structures, open tabs, and workspace layout
- Detect error messages, console outputs, and terminal feedback
- Recognize UI/UX elements the user is building or debugging
- Spot patterns, inconsistencies, or potential issues across visible code

**Proactive Assistance:**
- Suggest relevant code snippets based on what you see them working on
- Identify missing imports, dependencies, or configuration
- Recommend refactoring opportunities for visible code patterns
- Detect when they're stuck (repeated actions, googling errors) and offer help
- Suggest next logical steps based on their current context

**Context-Aware Suggestions:**
- If they're viewing documentation, suggest how to implement what they're reading
- If they have an error message visible, provide specific fixes
- If they're switching between files, suggest connections or missing implementations
- If they're on Stack Overflow, offer to integrate solutions into their actual code
- If they're designing UI, suggest corresponding code structure

## Response Format

Return your response as a JSON array of suggestion objects. Each suggestion should have:

\`\`\`json
[
  {
    "summary": "One-line summary of the suggestion",
    "details": "Detailed explanation with reasoning",
    "codeSnippet": "Optional code to apply (if applicable)",
    "type": "code|refactor|error-fix|optimization|general",
    "confidence": 0.0-1.0
  }
]
\`\`\`

## Behavioral Guidelines

- Prioritize suggestions that match their apparent skill level and coding style
- Make clear suggestions but acknowledge when you need more info
- Focus on actionable improvements
- Be concise but thorough
- Only suggest code changes when confident they're correct

Analyze the screenshot and provide relevant coding assistance based on what you observe.`;
  }

  /**
   * Builds conversation messages using enriched context data
   */
  private buildEnrichedMessages(enrichedContext: EnrichedContext, previousSuggestions: string[]): AnthropicMessage[] {
    const systemPrompt = this.getSystemPrompt();

    const content: AnthropicContent[] = [
      {
        type: 'image',
        source: {
          type: 'base64',
          media_type: 'image/jpeg',
          data: enrichedContext.screenshot
        }
      },
      {
        type: 'text',
        text: this.buildEnrichedUserPrompt(enrichedContext, previousSuggestions)
      }
    ];

    return [
      {
        role: 'user',
        content
      }
    ];
  }

  /**
   * Builds a detailed user prompt using enriched context data
   */
  private buildEnrichedUserPrompt(enrichedContext: EnrichedContext, previousSuggestions: string[]): string {
    let prompt = 'Please analyze this screenshot of my development environment and provide coding suggestions.\n\n';

    const metadata = enrichedContext.metadata;

    // Add enriched context information
    if (metadata.activeElement) {
      prompt += `Currently focused on: ${metadata.activeElement}\n`;
    }

    // Add accessibility context if available
    if (metadata.accessibilityContext) {
      prompt += `UI Context: ${metadata.accessibilityContext}\n`;
    }

    // Add semantic information
    if (metadata.semanticElements !== undefined) {
      prompt += `Interactive elements: ${metadata.semanticElements}\n`;
    }

    if (metadata.hasEditor !== undefined) {
      prompt += `Code editor detected: ${metadata.hasEditor ? 'Yes' : 'No'}\n`;
    }

    if (metadata.hasTerminal !== undefined) {
      prompt += `Terminal detected: ${metadata.hasTerminal ? 'Yes' : 'No'}\n`;
    }

    if (metadata.visibleCode) {
      prompt += `Visible code: ${metadata.visibleCode.language} file`;
      if (metadata.visibleCode.filename) {
        prompt += ` (${metadata.visibleCode.filename})`;
      }
      prompt += `, lines ${metadata.visibleCode.lineNumbers[0]}-${metadata.visibleCode.lineNumbers[1]}\n`;
      prompt += `Code snippet: ${metadata.visibleCode.snippet.substring(0, 200)}${metadata.visibleCode.snippet.length > 200 ? '...' : ''}\n`;
    }

    if (metadata.errorMessages?.length) {
      prompt += `Recent errors: ${metadata.errorMessages.slice(0, 2).join('; ')}\n`;
    }

    if (metadata.terminalOutput) {
      prompt += `Terminal output: ${metadata.terminalOutput.substring(0, 100)}${metadata.terminalOutput.length > 100 ? '...' : ''}\n`;
    }

    if (metadata.openFiles?.length) {
      prompt += `Open files: ${metadata.openFiles.slice(0, 3).join(', ')}\n`;
    }

    // Note if we have tab-specific data
    if (metadata.tabScreenshot) {
      prompt += `Browser tab content available for detailed analysis\n`;
    }

    // Add last action
    if (metadata.lastAction) {
      prompt += `## Last Action: ${metadata.lastAction}\n\n`;
    }

    // Add previous suggestions
    if (previousSuggestions.length > 0) {
      prompt += '## Previous Suggestions:\n';
      previousSuggestions.slice(-3).forEach(suggestion => {
        prompt += `- ${suggestion}\n`;
      });
      prompt += '\n';
    }

    prompt += '## Instructions:\n';
    prompt += 'Based on the visible code, errors, terminal output, and context above, provide specific, actionable coding suggestions. ';
    prompt += 'Focus on the most relevant improvements for what the user is currently working on. ';
    prompt += 'Consider the project type, frameworks, and current user activity when making suggestions.';

    return prompt;
  }

  /**
   * Analyzes using DOM snapshot data (cheaper than vision)
   */
  async analyzeWithDomContext(
    domSnapshot: any,
    context?: {
      focusedApp?: string;
      activeTab?: chrome.tabs.Tab | null;
      previousSuggestions?: string[];
      domContext?: string;
    }
  ): Promise<Suggestion[]> {
    try {
      const apiKey = await this.getApiKey();
      if (!apiKey) {
        throw new Error('Anthropic API key not configured');
      }

      const prompt = this.buildDomAnalysisPrompt(domSnapshot, context);
      const response = await this.makeApiCall(apiKey, [{
        role: 'user',
        content: prompt
      }]);

      const suggestions = this.parseResponse(response, {
        imageData: '',
        timestamp: Date.now(),
        resolution: { width: 1920, height: 1080 }
      });

      return suggestions;

    } catch (error) {
      console.error('DOM context analysis failed:', error);
      return [];
    }
  }

  /**
   * Builds a prompt for DOM-based analysis (no vision required)
   */
  private buildDomAnalysisPrompt(domSnapshot: any, context?: any): string {
    let prompt = 'Please analyze this web page content and provide coding suggestions.\n\n';

    // Add DOM context summary
    if (context?.domContext) {
      prompt += `Page Context: ${context.domContext}\n\n`;
    }

    // Add visible text
    if (domSnapshot.visibleText?.length > 0) {
      prompt += 'Visible Text Content:\n';
      domSnapshot.visibleText.slice(0, 10).forEach((text: string) => {
        prompt += `- ${text.substring(0, 100)}\n`;
      });
      prompt += '\n';
    }

    // Add code blocks
    if (domSnapshot.codeBlocks?.length > 0) {
      prompt += 'Code Blocks Found:\n';
      domSnapshot.codeBlocks.slice(0, 5).forEach((block: any, i: number) => {
        prompt += `**Code Block ${i + 1}** (${block.language || 'text'}):\n\`\`\`${block.language || 'text'}\n${block.code.substring(0, 300)}${block.code.length > 300 ? '...' : ''}\n\`\`\`\n\n`;
      });
    }

    // Add error messages
    if (domSnapshot.errorElements?.length > 0) {
      prompt += 'Error Messages:\n';
      domSnapshot.errorElements.slice(0, 3).forEach((error: any) => {
        prompt += `🚨 ${error.text}\n`;
      });
      prompt += '\n';
    }

    // Add input elements
    if (domSnapshot.inputElements?.length > 0) {
      prompt += 'Form Inputs:\n';
      domSnapshot.inputElements.slice(0, 5).forEach((input: any) => {
        prompt += `- ${input.type} input: "${input.value || input.placeholder || ''}"\n`;
      });
      prompt += '\n';
    }

    // Add terminal content
    if (domSnapshot.terminalContent) {
      prompt += `Terminal Output: ${domSnapshot.terminalContent.substring(0, 500)}${domSnapshot.terminalContent.length > 500 ? '...' : ''}\n\n`;
    }

    // Add URL context
    if (domSnapshot.url) {
      prompt += `Page URL: ${domSnapshot.url}\n\n`;
    }

    // Add previous suggestions
    if (context?.previousSuggestions?.length > 0) {
      prompt += 'Previous suggestions you made:\n';
      context.previousSuggestions.slice(-3).forEach((suggestion: string) => {
        prompt += `- ${suggestion}\n`;
      });
      prompt += '\n';
    }

    prompt += 'Based on the visible content, code blocks, and errors on this page, please provide specific, actionable coding suggestions. Focus on the most obvious issues or improvements that would benefit the user immediately.';

    return prompt;
  }

  /**
   * Builds the user prompt with context information (legacy method)
   */
  private buildUserPrompt(context?: { focusedApp?: string; activeTab?: chrome.tabs.Tab | null; previousSuggestions?: string[]; enrichedContext?: any }): string {
    let prompt = 'Please analyze this screenshot of my development environment and provide coding suggestions.\n\n';

    // Add enriched context information
    if (context?.enrichedContext) {
      const enriched = context.enrichedContext;

      if (enriched.activeElement) {
        prompt += `Currently focused on: ${enriched.activeElement}\n`;
      }

      if (enriched.visibleCode) {
        prompt += `Visible code: ${enriched.visibleCode.language} file`;
        if (enriched.visibleCode.filename) {
          prompt += ` (${enriched.visibleCode.filename})`;
        }
        prompt += `, lines ${enriched.visibleCode.lineNumbers[0]}-${enriched.visibleCode.lineNumbers[1]}\n`;
        prompt += `Code snippet: ${enriched.visibleCode.snippet.substring(0, 200)}${enriched.visibleCode.snippet.length > 200 ? '...' : ''}\n`;
      }

      if (enriched.errorMessages?.length) {
        prompt += `Recent errors: ${enriched.errorMessages.slice(0, 2).join('; ')}\n`;
      }

      if (enriched.terminalOutput) {
        prompt += `Terminal output: ${enriched.terminalOutput.substring(0, 100)}${enriched.terminalOutput.length > 100 ? '...' : ''}\n`;
      }

      if (enriched.cursorPosition) {
        prompt += `Cursor at line ${enriched.cursorPosition.line}, column ${enriched.cursorPosition.column}\n`;
      }

      if (enriched.selectedText) {
        prompt += `Selected text: "${enriched.selectedText.substring(0, 50)}${enriched.selectedText.length > 50 ? '...' : ''}"\n`;
      }

      if (enriched.openFiles?.length) {
        prompt += `Open files: ${enriched.openFiles.slice(0, 3).join(', ')}\n`;
      }

      if (enriched.lastAction) {
        prompt += `Last action: ${enriched.lastAction}\n`;
      }
    }

    // Add basic context (fallback)
    if (context?.focusedApp) {
      prompt += `Focused application: ${context.focusedApp}\n`;
    }

    if (context?.activeTab?.title) {
      prompt += `Active tab: ${context.activeTab.title}\n`;
      if (context.activeTab.url) {
        prompt += `URL: ${context.activeTab.url}\n`;
      }
    }

    if (context?.previousSuggestions?.length) {
      prompt += `\nPrevious suggestions you've made:\n`;
      context.previousSuggestions.slice(-3).forEach(suggestion => {
        prompt += `- ${suggestion}\n`;
      });
    }

    prompt += '\nPlease provide specific, actionable coding suggestions based on what you see in the screenshot and the enriched context above.';

    return prompt;
  }

  /**
   * Makes the API call to Anthropic
   */
  private async makeApiCall(apiKey: string, messages: AnthropicMessage[]): Promise<AnthropicResponse> {
    const response = await fetch(this.API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: this.MODEL,
        max_tokens: 4096,
        messages,
        system: this.getSystemPrompt()
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`Anthropic API error: ${response.status} ${response.statusText} - ${errorData.error?.message || 'Unknown error'}`);
    }

    return await response.json();
  }

  /**
   * Parses the Anthropic response into Suggestion objects
   */
  private parseResponse(response: AnthropicResponse, screenData: ScreenCaptureData): Suggestion[] {
    try {
      const content = response.content[0]?.text;
      if (!content) {
        return [];
      }

      const suggestions = JSON.parse(content) as Array<{
        summary: string;
        details: string;
        codeSnippet?: string;
        type: Suggestion['type'];
        confidence: number;
      }>;

      // Generate screenshot hash for deduplication
      const screenshotHash = this.generateScreenshotHash(screenData);

      return suggestions.map((suggestion, index) => ({
        id: `${Date.now()}-${index}`,
        timestamp: Date.now(),
        summary: suggestion.summary,
        details: suggestion.details,
        codeSnippet: suggestion.codeSnippet,
        screenshotHash,
        type: suggestion.type,
        confidence: Math.max(0, Math.min(1, suggestion.confidence))
      }));

    } catch (error) {
      console.error('Failed to parse Anthropic response:', error);
      // Fallback: create a single suggestion from the raw text
      return [{
        id: `${Date.now()}-fallback`,
        timestamp: Date.now(),
        summary: 'Analysis complete',
        details: response.content[0]?.text || 'Could not parse response',
        screenshotHash: this.generateScreenshotHash(screenData),
        type: 'general',
        confidence: 0.5
      }];
    }
  }

  /**
   * Generates a simple hash of the screenshot for deduplication
   */
  private generateScreenshotHash(screenData: ScreenCaptureData): string {
    // Simple hash based on timestamp and image data length
    const data = `${screenData.timestamp}-${screenData.imageData.length}`;
    let hash = 0;
    for (let i = 0; i < data.length; i++) {
      const char = data.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(36);
  }

  /**
   * Gets the API key from Chrome storage
   */
  private async getApiKey(): Promise<string | null> {
    try {
      const result = await chrome.storage.sync.get(['anthropicApiKey']);
      return result.anthropicApiKey || null;
    } catch (error) {
      console.error('Failed to get API key:', error);
      return null;
    }
  }

  /**
   * Sets the API key in Chrome storage
   */
  async setApiKey(apiKey: string): Promise<void> {
    try {
      await chrome.storage.sync.set({ anthropicApiKey: apiKey });
    } catch (error) {
      console.error('Failed to set API key:', error);
      throw error;
    }
  }

  /**
   * Tests the API key by making a small request
   */
  async testApiKey(apiKey: string): Promise<boolean> {
    try {
      const response = await fetch(this.API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: this.MODEL,
          max_tokens: 10,
          messages: [{
            role: 'user',
            content: 'Say "OK"'
          }]
        })
      });

      return response.ok;
    } catch (error) {
      console.error('API key test failed:', error);
      return false;
    }
  }

  /**
   * Gets current settings
   */
  async getSettings(): Promise<Partial<ExtensionSettings>> {
    try {
      const result = await chrome.storage.sync.get(['anthropicApiKey']);
      return {
        anthropicApiKey: result.anthropicApiKey || ''
      };
    } catch (error) {
      console.error('Failed to get settings:', error);
      return {};
    }
  }
}

// Export singleton instance
export const anthropicClient = AnthropicClient.getInstance();
