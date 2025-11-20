// Chrome extension types for AI Code Assistant

export interface ScreenCaptureData {
  imageData: string; // base64 encoded image
  timestamp: number;
  resolution: { width: number; height: number };
  metadata?: {
    focusedApp?: string;
    activeTab?: chrome.tabs.Tab | null;
    previousSuggestions?: string[];
  };
}

export interface Suggestion {
  id: string;
  timestamp: number;
  summary: string; // One-line summary
  details: string; // Full suggestion details
  codeSnippet?: string; // Optional code to apply
  screenshotHash: string; // Hash of screenshot for deduplication
  type: 'code' | 'refactor' | 'error-fix' | 'optimization' | 'general';
  confidence: number; // 0-1 score
  language?: string; // Programming language for code snippets
  filename?: string; // Source file name
  codeExplanation?: string; // Explanation of the code change
}

export interface SuggestionHistory {
  suggestions: Suggestion[];
  dismissedPatterns: string[]; // Patterns that user tends to dismiss
  lastCleanup: number; // Timestamp of last cleanup
  appliedSuggestions: AppliedSuggestion[];
  userPreferences: UserPreferences;
  apiUsage: ApiUsageStats;
}

export interface AppliedSuggestion {
  id: string;
  originalSuggestionId: string;
  timestamp: number;
  context: string; // What was the user doing when they applied it
  success: boolean; // Did it solve their problem?
  timeToApply: number; // How long after suggestion until applied
}

export interface UserPreferences {
  preferredLanguages: string[];
  commonErrorTypes: string[];
  favoritePatterns: string[];
  avoidedSuggestions: string[];
  optimalSuggestionTiming: {
    afterError: number; // minutes
    afterSave: number;
    duringPause: number;
  };
}

export interface ApiUsageStats {
  totalRequests: number;
  totalTokens: number;
  totalCost: number; // in USD
  lastReset: number;
  dailyUsage: Array<{
    date: string;
    requests: number;
    tokens: number;
    cost: number;
  }>;
}

// Enhanced context metadata with new APIs
export interface EnrichedMetadata extends ContextMetadata {
  accessibilityContext?: string;
  semanticElements?: number;
  hasEditor?: boolean;
  hasTerminal?: boolean;
  tabScreenshot?: string;
}

export interface AccessibilityNode {
  name?: string;
  role?: string;
  description?: string;
  value?: string;
  checked?: boolean;
  expanded?: boolean;
  selected?: boolean;
  disabled?: boolean;
  readonly?: boolean;
  required?: boolean;
  level?: number;
  bounds?: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  children?: AccessibilityNode[];
  htmlAttributes?: Record<string, string>;
  cssSelector?: string;
}

export interface AccessibilitySnapshot {
  root: AccessibilityNode;
  timestamp: number;
  url: string;
  viewport: {
    width: number;
    height: number;
  };
  focusedElement?: AccessibilityNode;
  interactiveElements: AccessibilityNode[];
  textContent: string[];
  semanticRoles: Record<string, number>;
}

export interface TabCaptureOptions {
  video?: boolean;
  audio?: boolean;
  videoConstraints?: MediaTrackConstraints;
  audioConstraints?: MediaTrackConstraints;
}

export interface CapturedTabStream {
  stream: MediaStream;
  tabId: number;
  videoTrack?: MediaStreamTrack;
  audioTrack?: MediaStreamTrack;
}

export interface TriggerContext {
  type: 'manual' | 'auto-save' | 'auto-error' | 'auto-pause' | 'auto-interval' | 'auto-intent';
  timestamp: number;
  reason?: string;
  intentPattern?: string;
}

export interface ExtensionSettings {
  anthropicApiKey: string;
  enableAutoTriggers: boolean;
  enablePauseDetection: boolean;
  enableErrorDetection: boolean;
  sidebarPosition: 'left' | 'right';
  maxSuggestions: number;
  autoTriggerInterval: number; // minutes
  pauseThreshold: number; // seconds
}

export interface ContextMetadata {
  focusedApp?: string;
  activeTab?: chrome.tabs.Tab | null;
  activeWindow?: chrome.windows.Window | null;
  allTabs?: chrome.tabs.Tab[];
  timestamp: number;
  previousSuggestions?: string[];
}

export interface MessagePayload {
  action: string;
  data?: any;
}

// Message types for communication between components
export type BackgroundMessage = {
  action: 'CAPTURE_SCREEN' | 'GET_SUGGESTIONS' | 'STORE_SUGGESTION' | 'GET_HISTORY' | 'GET_SETTINGS' | 'UPDATE_SETTINGS' | 'CLEAR_HISTORY' | 'GET_STORAGE_INFO' | 'TEST_API_KEY' | 'APPLY_SUGGESTION' | 'DISMISS_SUGGESTION' | 'GET_API_USAGE' | 'PERIODIC_ANALYSIS' | 'DELAYED_ANALYSIS' | 'CLEANUP_DATA' | 'RESET_API_USAGE';
  payload?: any;
};

export type SidebarMessage = {
  action: 'SHOW_SUGGESTIONS' | 'HIDE_SIDEBAR' | 'APPLY_SUGGESTION' | 'DISMISS_SUGGESTION';
  suggestionId?: string;
  payload?: any;
};

export type ContentMessage = {
  action: 'FILE_SAVED' | 'ERROR_DETECTED' | 'PAGE_LOADED';
  payload?: {
    url?: string;
    error?: string;
    fileName?: string;
  };
};

export type PopupMessage = {
  action: 'MANUAL_TRIGGER' | 'UPDATE_SETTINGS' | 'GET_STATUS' | 'GET_SETTINGS' | 'TEST_API_KEY' | 'CLEAR_HISTORY' | 'GET_STORAGE_INFO';
  payload?: any;
};
