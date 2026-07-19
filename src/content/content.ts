import { extractorRegistry } from '../extractors/ExtractorRegistry';
import { RedditExtractor } from '../extractors/RedditExtractor';
import type { Discussion, ExtractionProgress } from '../types';
import { logger } from '../utils/logger';
import { handleError } from '../utils/errors';

let currentExtractor: RedditExtractor | null = null;

function onProgress(progress: ExtractionProgress): void {
  chrome.runtime.sendMessage({
    type: 'EXTRACTION_PROGRESS',
    data: progress,
  }).catch(() => {});
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  const handleMessage = async () => {
    switch (request.type) {
      case 'EXTRACT': {
        const extractor = extractorRegistry.getExtractor(window.location.href);
        if (!extractor) {
          sendResponse({ success: false, error: 'No extractor available for this page. Navigate to a supported site (e.g., Reddit).' });
          return;
        }
        currentExtractor = extractor as RedditExtractor;
        currentExtractor.setProgressCallback(onProgress);
        try {
          const discussion = await currentExtractor.extract();
          sendResponse({ success: true, data: discussion });
        } catch (error) {
          handleError(error, 'Content extraction');
          sendResponse({ success: false, error: error instanceof Error ? error.message : String(error) });
        }
        break;
      }

      case 'CHECK_URL': {
        const supported = extractorRegistry.getExtractor(request.url || window.location.href) !== null;
        sendResponse({ success: true, data: { supported } });
        break;
      }

      case 'CANCEL': {
        currentExtractor?.cancel();
        currentExtractor?.cleanup();
        sendResponse({ success: true });
        break;
      }

      case 'PING': {
        sendResponse({ success: true, data: { alive: true } });
        break;
      }

      default:
        sendResponse({ success: false, error: `Unknown message type: ${request.type}` });
    }
  };

  handleMessage();
  return true;
});

logger.info('ContentScript', 'Content script loaded');
