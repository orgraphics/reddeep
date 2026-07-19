import type { IExtractor } from '../interfaces';
import { RedditExtractor } from './RedditExtractor';
import { logger } from '../utils/logger';

export class ExtractorRegistry {
  private extractors: IExtractor[] = [];

  constructor() {
    this.registerDefault();
  }

  private registerDefault(): void {
    this.register(new RedditExtractor());
  }

  register(extractor: IExtractor): void {
    this.extractors.push(extractor);
    logger.info('ExtractorRegistry', `Registered extractor: ${extractor.constructor.name}`);
  }

  getExtractor(url: string): IExtractor | null {
    for (const extractor of this.extractors) {
      if (extractor.canHandle(url)) {
        return extractor;
      }
    }
    return null;
  }

  getExtractors(): IExtractor[] {
    return [...this.extractors];
  }
}

export const extractorRegistry = new ExtractorRegistry();
