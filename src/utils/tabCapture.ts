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

export class TabCaptureManager {
  private static instance: TabCaptureManager;
  private activeStreams: Map<number, CapturedTabStream> = new Map();

  static getInstance(): TabCaptureManager {
    if (!TabCaptureManager.instance) {
      TabCaptureManager.instance = new TabCaptureManager();
    }
    return TabCaptureManager.instance;
  }

  /**
   * Capture the active tab's media stream
   */
  async captureActiveTab(options: TabCaptureOptions = {}): Promise<CapturedTabStream | null> {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const activeTab = tabs[0];

      if (!activeTab?.id) {
        throw new Error('No active tab found');
      }

      return this.captureTab(activeTab.id, options);
    } catch (error) {
      console.error('Failed to capture active tab:', error);
      return null;
    }
  }

  /**
   * Capture a specific tab's media stream
   */
  async captureTab(tabId: number, options: TabCaptureOptions = {}): Promise<CapturedTabStream | null> {
    try {
      // Check if we already have a stream for this tab
      if (this.activeStreams.has(tabId)) {
        console.warn(`Tab ${tabId} already has an active capture stream`);
        return this.activeStreams.get(tabId)!;
      }

      // Default options
      const defaultOptions = {
        video: true,
        audio: false,
        videoConstraints: {
          mandatory: {
            minWidth: 1280,
            minHeight: 720,
            maxWidth: 1920,
            maxHeight: 1080,
            minFrameRate: 10,
            maxFrameRate: 30
          }
        }
      };

      const captureOptions = { ...defaultOptions, ...options };

      // Request tab capture
      const streamId = await this.requestTabCapture(tabId);

      if (!streamId) {
        throw new Error('Tab capture permission denied');
      }

      // Get the media stream
      const stream = await navigator.mediaDevices.getUserMedia({
        video: captureOptions.video ? {
          ...(captureOptions.videoConstraints as any),
          mandatory: {
            chromeMediaSource: 'tab',
            chromeMediaSourceId: streamId,
            ...(captureOptions.videoConstraints as any)?.mandatory
          }
        } : false,
        audio: captureOptions.audio ? {
          ...(captureOptions.audioConstraints as any),
          mandatory: {
            chromeMediaSource: 'tab',
            chromeMediaSourceId: streamId,
            ...(captureOptions.audioConstraints as any)?.mandatory
          }
        } : false
      } as any);

      const capturedTab: CapturedTabStream = {
        stream,
        tabId,
        videoTrack: stream.getVideoTracks()[0],
        audioTrack: stream.getAudioTracks()[0]
      };

      this.activeStreams.set(tabId, capturedTab);

      // Set up stream end handlers
      this.setupStreamHandlers(capturedTab);

      console.log(`Successfully captured tab ${tabId}`);
      return capturedTab;

    } catch (error) {
      console.error(`Failed to capture tab ${tabId}:`, error);
      return null;
    }
  }

  /**
   * Request tab capture permission from user
   */
  private async requestTabCapture(tabId: number): Promise<string | null> {
    return new Promise((resolve) => {
      try {
        chrome.tabCapture.capture(
          {
            video: true,
            audio: false,
            videoConstraints: {
              mandatory: {
                minWidth: 1280,
                minHeight: 720,
                maxWidth: 1920,
                maxHeight: 1080
              }
            }
          },
          (stream) => {
            if (stream) {
              // This is a bit tricky - chrome.tabCapture.capture returns a stream directly
              // We need to create a stream ID from it
              resolve('captured');
            } else {
              resolve(null);
            }
          }
        );
      } catch (error) {
        console.error('Tab capture request failed:', error);
        resolve(null);
      }
    });
  }

  /**
   * Stop capturing a specific tab
   */
  stopCapture(tabId: number): void {
    const capturedTab = this.activeStreams.get(tabId);
    if (capturedTab) {
      capturedTab.stream.getTracks().forEach(track => track.stop());
      this.activeStreams.delete(tabId);
      console.log(`Stopped capturing tab ${tabId}`);
    }
  }

  /**
   * Stop all active captures
   */
  stopAllCaptures(): void {
    for (const [tabId] of this.activeStreams) {
      this.stopCapture(tabId);
    }
  }

  /**
   * Get active capture for a tab
   */
  getActiveCapture(tabId: number): CapturedTabStream | null {
    return this.activeStreams.get(tabId) || null;
  }

  /**
   * Check if tab capture is supported
   */
  static isSupported(): boolean {
    return !!(chrome?.tabCapture?.capture);
  }

  /**
   * Convert stream to screenshot (single frame)
   */
  async streamToScreenshot(stream: MediaStream, quality: number = 0.8): Promise<string | null> {
    return new Promise((resolve) => {
      try {
        const video = document.createElement('video');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          resolve(null);
          return;
        }

        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;

        video.onloadedmetadata = () => {
          video.play();

          video.oncanplay = () => {
            // Set canvas size to video size
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;

            // Draw current frame
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

            // Convert to base64
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            const base64Data = dataUrl.split(',')[1];

            resolve(base64Data);
          };
        };

        video.onerror = () => {
          resolve(null);
        };

        // Timeout after 5 seconds
        setTimeout(() => {
          resolve(null);
        }, 5000);

      } catch (error) {
        console.error('Screenshot conversion failed:', error);
        resolve(null);
      }
    });
  }

  /**
   * Monitor tab for changes and maintain capture
   */
  async monitorTab(tabId: number, options: TabCaptureOptions = {}): Promise<void> {
    const updateCapture = async () => {
      // Stop existing capture
      this.stopCapture(tabId);

      // Start new capture
      await this.captureTab(tabId, options);
    };

    // Listen for tab updates
    const tabUpdateListener = (tabIdUpdated: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (tabIdUpdated === tabId && changeInfo.status === 'complete') {
        updateCapture();
      }
    };

    chrome.tabs.onUpdated.addListener(tabUpdateListener);

    // Initial capture
    await updateCapture();

    // Clean up listener when tab is closed
    const tabRemovedListener = (tabIdRemoved: number) => {
      if (tabIdRemoved === tabId) {
        chrome.tabs.onUpdated.removeListener(tabUpdateListener);
        chrome.tabs.onRemoved.removeListener(tabRemovedListener);
        this.stopCapture(tabId);
      }
    };

    chrome.tabs.onRemoved.addListener(tabRemovedListener);
  }

  /**
   * Set up stream event handlers
   */
  private setupStreamHandlers(capturedTab: CapturedTabStream): void {
    const { stream, tabId } = capturedTab;

    // Handle stream end
    stream.getTracks().forEach(track => {
      track.onended = () => {
        console.log(`Track ended for tab ${tabId}`);
        this.activeStreams.delete(tabId);
      };
    });

    // Handle tab close
    const tabRemovedListener = (closedTabId: number) => {
      if (closedTabId === tabId) {
        this.stopCapture(tabId);
        chrome.tabs.onRemoved.removeListener(tabRemovedListener);
      }
    };

    chrome.tabs.onRemoved.addListener(tabRemovedListener);
  }

  /**
   * Get capture statistics
   */
  getCaptureStats(): { activeCaptures: number; tabIds: number[] } {
    const tabIds = Array.from(this.activeStreams.keys());
    return {
      activeCaptures: this.activeStreams.size,
      tabIds
    };
  }
}

// Export singleton instance
export const tabCaptureManager = TabCaptureManager.getInstance();
