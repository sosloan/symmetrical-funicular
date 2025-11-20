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

export class AccessibilityTreeExtractor {
  private static instance: AccessibilityTreeExtractor;
  private automationTree: any = null;

  static getInstance(): AccessibilityTreeExtractor {
    if (!AccessibilityTreeExtractor.instance) {
      AccessibilityTreeExtractor.instance = new AccessibilityTreeExtractor();
    }
    return AccessibilityTreeExtractor.instance;
  }

  /**
   * Check if accessibility API is available
   */
  static isSupported(): boolean {
    return !!(chrome && (chrome as any).automation?.getTree);
  }

  /**
   * Get accessibility tree for the current tab
   */
  async getAccessibilityTree(): Promise<AccessibilitySnapshot | null> {
    try {
      if (!AccessibilityTreeExtractor.isSupported()) {
        console.warn('Accessibility API not supported');
        return null;
      }

      // Get the automation tree
      this.automationTree = await (chrome as any).automation.getTree();

      // Convert to our format
      const root = this.convertAutomationNode(this.automationTree);

      // Get current tab info
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const activeTab = tabs[0];

      // Extract additional information
      const focusedElement = this.findFocusedElement(root);
      const interactiveElements = this.findInteractiveElements(root);
      const textContent = this.extractTextContent(root);
      const semanticRoles = this.countSemanticRoles(root);

      const snapshot: AccessibilitySnapshot = {
        root,
        timestamp: Date.now(),
        url: activeTab?.url || '',
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight
        },
        focusedElement,
        interactiveElements,
        textContent,
        semanticRoles
      };

      return snapshot;

    } catch (error) {
      console.error('Failed to get accessibility tree:', error);
      return null;
    }
  }

  /**
   * Convert Chrome automation node to our format
   */
  private convertAutomationNode(node: any): AccessibilityNode {
    const converted: AccessibilityNode = {
      name: node.name,
      role: node.role?.roleName,
      description: node.description,
      value: node.value,
      checked: node.checked,
      expanded: node.expanded,
      selected: node.selected,
      disabled: node.disabled,
      readonly: node.readonly,
      required: node.required,
      level: node.level,
      bounds: node.bounds ? {
        left: node.bounds.left,
        top: node.bounds.top,
        width: node.bounds.width,
        height: node.bounds.height
      } : undefined,
      htmlAttributes: this.extractHtmlAttributes(node),
      cssSelector: this.generateCssSelector(node)
    };

    // Convert children recursively
    if (node.children && node.children.length > 0) {
      converted.children = node.children.map((child: any) =>
        this.convertAutomationNode(child)
      );
    }

    return converted;
  }

  /**
   * Extract HTML attributes from automation node
   */
  private extractHtmlAttributes(node: any): Record<string, string> {
    const attributes: Record<string, string> = {};

    if (node.htmlAttributes) {
      node.htmlAttributes.forEach((attr: any) => {
        if (attr.name && attr.value) {
          attributes[attr.name] = attr.value;
        }
      });
    }

    return attributes;
  }

  /**
   * Generate CSS selector for the element
   */
  private generateCssSelector(node: any): string | undefined {
    try {
      if (node.htmlAttributes?.id) {
        return `#${node.htmlAttributes.id}`;
      }

      if (node.htmlAttributes?.class) {
        const classes = node.htmlAttributes.class.split(' ').filter((c: string) => c);
        if (classes.length > 0) {
          return `${node.htmlAttributes?.tag || 'div'}.${classes[0]}`;
        }
      }

      if (node.htmlAttributes?.tag) {
        return node.htmlAttributes.tag;
      }

      return undefined;
    } catch (error) {
      return undefined;
    }
  }

  /**
   * Find the currently focused element
   */
  private findFocusedElement(root: AccessibilityNode): AccessibilityNode | undefined {
    // Recursively search for focused element
    const findFocused = (node: AccessibilityNode): AccessibilityNode | undefined => {
      if (node.role === 'focus') {
        return node;
      }

      if (node.children) {
        for (const child of node.children) {
          const focused = findFocused(child);
          if (focused) return focused;
        }
      }

      return undefined;
    };

    return findFocused(root);
  }

  /**
   * Find all interactive elements (buttons, links, inputs, etc.)
   */
  private findInteractiveElements(root: AccessibilityNode): AccessibilityNode[] {
    const interactive: AccessibilityNode[] = [];
    const interactiveRoles = [
      'button', 'link', 'textbox', 'checkbox', 'radio', 'combobox',
      'listbox', 'menuitem', 'tab', 'treeitem'
    ];

    const findInteractive = (node: AccessibilityNode) => {
      if (node.role && interactiveRoles.includes(node.role)) {
        interactive.push(node);
      }

      if (node.children) {
        node.children.forEach(findInteractive);
      }
    };

    findInteractive(root);
    return interactive;
  }

  /**
   * Extract all text content from the accessibility tree
   */
  private extractTextContent(root: AccessibilityNode): string[] {
    const textContent: string[] = [];

    const extractText = (node: AccessibilityNode) => {
      if (node.name && node.name.trim().length > 3) {
        textContent.push(node.name.trim());
      }

      if (node.description && node.description.trim().length > 3) {
        textContent.push(node.description.trim());
      }

      if (node.children) {
        node.children.forEach(extractText);
      }
    };

    extractText(root);
    return textContent;
  }

  /**
   * Count semantic roles for analysis
   */
  private countSemanticRoles(root: AccessibilityNode): Record<string, number> {
    const roles: Record<string, number> = {};

    const countRoles = (node: AccessibilityNode) => {
      if (node.role) {
        roles[node.role] = (roles[node.role] || 0) + 1;
      }

      if (node.children) {
        node.children.forEach(countRoles);
      }
    };

    countRoles(root);
    return roles;
  }

  /**
   * Find elements by role
   */
  findElementsByRole(role: string, snapshot?: AccessibilitySnapshot): AccessibilityNode[] {
    const root = snapshot?.root || this.automationTree;
    if (!root) return [];

    const elements: AccessibilityNode[] = [];

    const findByRole = (node: AccessibilityNode) => {
      if (node.role === role) {
        elements.push(node);
      }

      if (node.children) {
        node.children.forEach(findByRole);
      }
    };

    findByRole(root);
    return elements;
  }

  /**
   * Find elements by text content
   */
  findElementsByText(text: string, snapshot?: AccessibilitySnapshot): AccessibilityNode[] {
    const root = snapshot?.root || this.automationTree;
    if (!root) return [];

    const elements: AccessibilityNode[] = [];
    const searchText = text.toLowerCase();

    const findByText = (node: AccessibilityNode) => {
      const nodeText = (node.name || '').toLowerCase();
      if (nodeText.includes(searchText)) {
        elements.push(node);
      }

      if (node.children) {
        node.children.forEach(findByText);
      }
    };

    findByText(root);
    return elements;
  }

  /**
   * Get coding context from accessibility tree
   */
  getCodingContext(snapshot: AccessibilitySnapshot): {
    hasEditor: boolean;
    hasTerminal: boolean;
    hasDocumentation: boolean;
    editorElements: AccessibilityNode[];
    terminalElements: AccessibilityNode[];
    errorElements: AccessibilityNode[];
    buttonElements: AccessibilityNode[];
  } {
    const editorElements = this.findElementsByRole('textbox', snapshot)
      .filter(node => this.isCodeEditor(node));

    const terminalElements = this.findElementsByRole('textbox', snapshot)
      .filter(node => this.isTerminal(node));

    const errorElements = this.findElementsByText('error', snapshot)
      .concat(this.findElementsByText('exception', snapshot))
      .concat(this.findElementsByText('failed', snapshot));

    const buttonElements = this.findElementsByRole('button', snapshot);

    const hasEditor = editorElements.length > 0;
    const hasTerminal = terminalElements.length > 0;
    const hasDocumentation = this.isDocumentationPage(snapshot);

    return {
      hasEditor,
      hasTerminal,
      hasDocumentation,
      editorElements,
      terminalElements,
      errorElements,
      buttonElements
    };
  }

  /**
   * Check if an element is a code editor
   */
  private isCodeEditor(node: AccessibilityNode): boolean {
    const text = (node.name || '').toLowerCase();
    const classes = node.htmlAttributes?.class || '';

    // Check for common code editor indicators
    return text.includes('editor') ||
           classes.includes('monaco') ||
           classes.includes('codemirror') ||
           classes.includes('ace') ||
           classes.includes('syntax');
  }

  /**
   * Check if an element is a terminal
   */
  private isTerminal(node: AccessibilityNode): boolean {
    const text = (node.name || '').toLowerCase();
    const classes = node.htmlAttributes?.class || '';

    // Check for terminal indicators
    return text.includes('terminal') ||
           text.includes('console') ||
           text.includes('command') ||
           classes.includes('terminal') ||
           classes.includes('xterm') ||
           classes.includes('hyper');
  }

  /**
   * Check if current page is documentation
   */
  private isDocumentationPage(snapshot: AccessibilitySnapshot): boolean {
    const url = snapshot.url.toLowerCase();
    const textContent = snapshot.textContent.join(' ').toLowerCase();

    // Check URL patterns
    const docPatterns = [
      'docs.', 'documentation', 'developer.', 'api.',
      'guide', 'tutorial', 'reference'
    ];

    const urlMatch = docPatterns.some(pattern => url.includes(pattern));
    const contentMatch = docPatterns.some(pattern => textContent.includes(pattern));

    return urlMatch || contentMatch;
  }

  /**
   * Get a summary of the accessibility context for AI prompts
   */
  getContextSummary(snapshot: AccessibilitySnapshot): string {
    const context = this.getCodingContext(snapshot);

    const summary: string[] = [];

    if (context.hasEditor) {
      summary.push(`Code editor detected with ${context.editorElements.length} input areas`);
    }

    if (context.hasTerminal) {
      summary.push(`Terminal/console detected with ${context.terminalElements.length} input areas`);
    }

    if (context.hasDocumentation) {
      summary.push('Documentation page detected');
    }

    if (context.errorElements.length > 0) {
      summary.push(`${context.errorElements.length} error-related elements found`);
    }

    if (context.buttonElements.length > 0) {
      summary.push(`${context.buttonElements.length} interactive buttons available`);
    }

    // Add semantic role breakdown
    const topRoles = Object.entries(snapshot.semanticRoles)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([role, count]) => `${role}: ${count}`);

    if (topRoles.length > 0) {
      summary.push(`UI composition: ${topRoles.join(', ')}`);
    }

    return summary.join('. ') || 'General web interface detected';
  }
}

// Export singleton instance
export const accessibilityTreeExtractor = AccessibilityTreeExtractor.getInstance();
