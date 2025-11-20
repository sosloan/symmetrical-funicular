import { ScreenCaptureData } from '../types';

export class ScreenCapture {
  private static instance: ScreenCapture;
  private stream: MediaStream | null = null;

  static getInstance(): ScreenCapture {
    if (!ScreenCapture.instance) {
      ScreenCapture.instance = new ScreenCapture();
    }
    return ScreenCapture.instance;
  }

  /**
   * Captures the desktop screen and returns image data
   */
  async captureScreen(): Promise<ScreenCaptureData> {
    try {
      // Request desktop capture permission
      const streamId = await this.requestDesktopCapture();

      // Get the media stream
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: streamId,
            minWidth: 1280,
            maxWidth: 1920,
            minHeight: 720,
            maxHeight: 1080
          }
        } as any
      });

      // Convert stream to image data
      const imageData = await this.streamToBase64(this.stream);

      // Get video track for resolution info
      const videoTrack = this.stream.getVideoTracks()[0];
      const settings = videoTrack.getSettings();

      // Clean up stream
      this.cleanup();

      return {
        imageData,
        timestamp: Date.now(),
        resolution: {
          width: settings.width || 1920,
          height: settings.height || 1080
        }
      };

    } catch (error) {
      console.error('Screen capture failed:', error);
      throw new Error(`Screen capture failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Requests desktop capture permission from user
   */
  private requestDesktopCapture(): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!chrome?.desktopCapture) {
        reject(new Error('Desktop capture API not available'));
        return;
      }

      chrome.desktopCapture.chooseDesktopMedia(
        ['screen', 'window', 'tab'],
        (streamId: string) => {
          if (streamId) {
            resolve(streamId);
          } else {
            reject(new Error('User cancelled screen capture'));
          }
        }
      );
    });
  }

  /**
   * Converts MediaStream to base64 encoded image
   */
  private streamToBase64(stream: MediaStream): Promise<string> {
    return new Promise((resolve, reject) => {
      try {
        const video = document.createElement('video');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          reject(new Error('Could not get canvas context'));
          return;
        }

        video.srcObject = stream;
        video.muted = true;

        video.onloadedmetadata = () => {
          video.play();

          // Wait for video to be ready
          video.oncanplay = () => {
            // Set canvas size to video size
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;

            // Draw current frame to canvas
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

            // Convert to base64
            const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
            const base64Data = dataUrl.split(',')[1];

            resolve(base64Data);
          };
        };

        video.onerror = () => {
          reject(new Error('Video loading failed'));
        };

        // Timeout after 10 seconds
        setTimeout(() => {
          reject(new Error('Screen capture timeout'));
        }, 10000);

      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Cleans up the media stream
   */
  private cleanup(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
  }

  /**
   * Checks if screen capture is supported
   */
  static isSupported(): boolean {
    return !!(navigator.mediaDevices && chrome?.desktopCapture);
  }

  /**
   * Gets current permission status
   */
  static async getPermissionStatus(): Promise<PermissionState> {
    try {
      const result = await navigator.permissions.query({ name: 'screen' as PermissionName });
      return result.state;
    } catch {
      return 'prompt';
    }
  }
}

// Export singleton instance
export const screenCapture = ScreenCapture.getInstance();
