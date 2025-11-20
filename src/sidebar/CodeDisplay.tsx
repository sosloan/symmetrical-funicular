import React, { useEffect, useRef, useState } from 'react';
import './CodeDisplay.css';

export interface CodeSnippet {
  language: string;
  code: string;
  filename?: string;
  lineStart?: number;
  lineEnd?: number;
  explanation?: string;
}

interface CodeDisplayProps {
  snippet: CodeSnippet;
  showLineNumbers?: boolean;
  showCopyButton?: boolean;
  showLanguage?: boolean;
  maxHeight?: number;
  highlightLines?: number[];
  onCopy?: () => void;
}

const CodeDisplay: React.FC<CodeDisplayProps> = ({
  snippet,
  showLineNumbers = true,
  showCopyButton = true,
  showLanguage = true,
  maxHeight,
  highlightLines = [],
  onCopy
}) => {
  const codeRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  // Simple syntax highlighting for common languages
  const highlightCode = (code: string, language: string): JSX.Element => {
    const lines = code.split('\n');

    return (
      <>
        {lines.map((line, index) => {
          const lineNumber = (snippet.lineStart || 1) + index;
          const isHighlighted = highlightLines.includes(lineNumber);

          return (
            <div
              key={index}
              className={`code-line ${isHighlighted ? 'highlighted' : ''}`}
            >
              {showLineNumbers && (
                <span className="line-number">{lineNumber}</span>
              )}
              <span className="line-content">
                {highlightSyntax(line, language)}
              </span>
            </div>
          );
        })}
      </>
    );
  };

  // Basic syntax highlighting for common patterns
  const highlightSyntax = (line: string, language: string): JSX.Element => {
    switch (language.toLowerCase()) {
      case 'javascript':
      case 'typescript':
      case 'jsx':
      case 'tsx':
        return highlightJSLike(line);
      case 'python':
        return highlightPython(line);
      case 'java':
      case 'csharp':
      case 'cpp':
      case 'c':
        return highlightCLike(line);
      case 'html':
        return highlightHTML(line);
      case 'css':
        return highlightCSS(line);
      case 'json':
        return highlightJSON(line);
      case 'bash':
      case 'shell':
        return highlightBash(line);
      default:
        return <span>{line}</span>;
    }
  };

  const highlightJSLike = (line: string): JSX.Element => {
    // Keywords, strings, comments, etc.
    const patterns = [
      { regex: /\b(const|let|var|function|class|if|else|for|while|return|import|export|from|async|await|try|catch|finally|throw)\b/g, className: 'keyword' },
      { regex: /(["'`])(.*?)\1/g, className: 'string' },
      { regex: /(\/\/.*$)/gm, className: 'comment' },
      { regex: /(\/\*[\s\S]*?\*\/)/g, className: 'comment' },
      { regex: /\b\d+(\.\d+)?\b/g, className: 'number' },
      { regex: /\b(true|false|null|undefined)\b/g, className: 'boolean' },
    ];

    return applyHighlights(line, patterns);
  };

  const highlightPython = (line: string): JSX.Element => {
    const patterns = [
      { regex: /\b(def|class|if|elif|else|for|while|return|import|from|try|except|finally|with|as)\b/g, className: 'keyword' },
      { regex: /(["'`])(.*?)\1/g, className: 'string' },
      { regex: /(#.*$)/gm, className: 'comment' },
      { regex: /\b\d+(\.\d+)?\b/g, className: 'number' },
      { regex: /\b(True|False|None)\b/g, className: 'boolean' },
    ];

    return applyHighlights(line, patterns);
  };

  const highlightCLike = (line: string): JSX.Element => {
    const patterns = [
      { regex: /\b(int|float|double|char|string|bool|void|class|struct|public|private|protected|if|else|for|while|return|include|using|namespace)\b/g, className: 'keyword' },
      { regex: /(["'`])(.*?)\1/g, className: 'string' },
      { regex: /(\/\/.*$|\/\*.*?\*\/)/gm, className: 'comment' },
      { regex: /\b\d+(\.\d+)?\b/g, className: 'number' },
      { regex: /\b(true|false|null)\b/g, className: 'boolean' },
    ];

    return applyHighlights(line, patterns);
  };

  const highlightHTML = (line: string): JSX.Element => {
    const patterns = [
      { regex: /<\/?[^>]+>/g, className: 'tag' },
      { regex: /\b(class|id|src|href|alt|title|type|name|value)\b/g, className: 'attribute' },
      { regex: /(["'`])(.*?)\1/g, className: 'string' },
      { regex: /(<!--[\s\S]*?-->)/g, className: 'comment' },
    ];

    return applyHighlights(line, patterns);
  };

  const highlightCSS = (line: string): JSX.Element => {
    const patterns = [
      { regex: /([.#]?[\w-]+)\s*\{/g, className: 'selector' },
      { regex: /\b(color|background|margin|padding|font-size|display|position|width|height|border)\b/g, className: 'property' },
      { regex: /:\s*([^;]+)/g, className: 'value' },
      { regex: /(\/\*[\s\S]*?\*\/)/g, className: 'comment' },
    ];

    return applyHighlights(line, patterns);
  };

  const highlightJSON = (line: string): JSX.Element => {
    const patterns = [
      { regex: /(["'`])(.*?)\1/g, className: 'string' },
      { regex: /\b\d+(\.\d+)?\b/g, className: 'number' },
      { regex: /\b(true|false|null)\b/g, className: 'boolean' },
    ];

    return applyHighlights(line, patterns);
  };

  const highlightBash = (line: string): JSX.Element => {
    const patterns = [
      { regex: /\b(echo|cd|ls|pwd|mkdir|rm|cp|mv|grep|find|cat|head|tail|wc|sort|uniq|chmod|chown|sudo|apt|npm|yarn|git)\b/g, className: 'command' },
      { regex: /(["'`])(.*?)\1/g, className: 'string' },
      { regex: /(#.*$)/gm, className: 'comment' },
      { regex: /(\$[{\w}]+)/g, className: 'variable' },
    ];

    return applyHighlights(line, patterns);
  };

  const applyHighlights = (text: string, patterns: Array<{regex: RegExp, className: string}>): JSX.Element => {
    if (!text.trim()) {
      return <span>{text}</span>;
    }

    let lastIndex = 0;
    const elements: JSX.Element[] = [];

    // Sort patterns by priority (longer matches first)
    patterns.sort((a, b) => b.regex.source.length - a.regex.source.length);

    for (const pattern of patterns) {
      const matches = [...text.matchAll(pattern.regex)];
      for (const match of matches) {
        if (match.index !== undefined) {
          // Add text before match
          if (match.index > lastIndex) {
            elements.push(<span key={`text-${lastIndex}`}>{text.slice(lastIndex, match.index)}</span>);
          }

          // Add highlighted match
          elements.push(
            <span key={`highlight-${match.index}`} className={`syntax-${pattern.className}`}>
              {match[0]}
            </span>
          );

          lastIndex = match.index + match[0].length;
        }
      }
    }

    // Add remaining text
    if (lastIndex < text.length) {
      elements.push(<span key={`text-end`}>{text.slice(lastIndex)}</span>);
    }

    return <>{elements}</>;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet.code);
      setCopied(true);
      onCopy?.();

      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy code:', error);
    }
  };

  const getLanguageDisplayName = (lang: string): string => {
    const names: Record<string, string> = {
      'javascript': 'JavaScript',
      'typescript': 'TypeScript',
      'python': 'Python',
      'java': 'Java',
      'csharp': 'C#',
      'cpp': 'C++',
      'c': 'C',
      'html': 'HTML',
      'css': 'CSS',
      'json': 'JSON',
      'bash': 'Bash',
      'shell': 'Shell',
      'jsx': 'JSX',
      'tsx': 'TSX'
    };

    return names[lang.toLowerCase()] || lang.toUpperCase();
  };

  return (
    <div className="code-display-container">
      {/* Header */}
      <div className="code-header">
        {showLanguage && (
          <span className="code-language">{getLanguageDisplayName(snippet.language)}</span>
        )}
        {snippet.filename && (
          <span className="code-filename">{snippet.filename}</span>
        )}
        {showCopyButton && (
          <button
            className={`code-copy-button ${copied ? 'copied' : ''}`}
            onClick={handleCopy}
            title="Copy to clipboard"
          >
            {copied ? '✓' : '📋'}
          </button>
        )}
      </div>

      {/* Code Block */}
      <div
        className="code-block"
        style={{ maxHeight: maxHeight ? `${maxHeight}px` : undefined }}
      >
        <pre ref={codeRef} className={`code-content language-${snippet.language}`}>
          <code>
            {highlightCode(snippet.code, snippet.language)}
          </code>
        </pre>
      </div>

      {/* Explanation */}
      {snippet.explanation && (
        <div className="code-explanation">
          <div className="explanation-icon">💡</div>
          <div className="explanation-text">{snippet.explanation}</div>
        </div>
      )}
    </div>
  );
};

export default CodeDisplay;
