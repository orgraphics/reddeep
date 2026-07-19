import type { IExtractor } from '../interfaces';
import type { Discussion } from '../types';

export abstract class BaseExtractor implements IExtractor {
  abstract canHandle(url: string): boolean;
  abstract extract(): Promise<Discussion>;
  abstract loadMore(): Promise<void>;

  cleanup(): void {
  }

  protected getUrl(): string {
    return window.location.href;
  }

  protected getWebsiteName(): string {
    try {
      const url = new URL(this.getUrl());
      return url.hostname.replace('www.', '');
    } catch {
      return 'unknown';
    }
  }
}
