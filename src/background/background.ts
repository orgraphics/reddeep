import { logger } from '../utils/logger';
import { storageProvider } from '../storage/StorageProvider';
import { aiProviderRegistry } from '../ai/AIProviderRegistry';
import type { AIReport } from '../types';

logger.enable();

chrome.runtime.onInstalled.addListener(async () => {
  logger.info('Background', 'Extension installed/updated');
  await configureProviders();
});

chrome.runtime.onStartup.addListener(async () => {
  await configureProviders();
});

async function configureProviders(): Promise<void> {
  try {
    const settings = await storageProvider.getSettings();

    if (settings.advanced?.verboseLogs) {
      logger.enable();
    } else {
      logger.disable();
    }

    aiProviderRegistry.configureProvider('ollama', {
      serverUrl: settings.ollama.serverUrl || 'http://localhost:11434',
      model: settings.ollama.model || 'llama3.2',
      temperature: settings.ollama.temperature ?? 0.7,
      contextSize: settings.ollama.contextSize || 4096,
      streaming: settings.ollama.streaming ?? true,
    });

    aiProviderRegistry.configureProvider('gemini', {
      apiKey: settings.gemini.apiKey || '',
      model: settings.gemini.model || 'gemini-2.0-flash',
      temperature: settings.gemini.temperature ?? 0.7,
      topP: settings.gemini.topP ?? 0.95,
      topK: settings.gemini.topK ?? 40,
      maxOutputTokens: settings.gemini.maxOutputTokens || 8192,
      streaming: settings.gemini.streaming ?? true,
    });

    aiProviderRegistry.setCurrent(settings.ai.provider || 'ollama');

    logger.info('Background', 'Providers configured', {
      ollama: settings.ollama.model,
      gemini: settings.gemini.model ? 'configured' : 'not configured',
      active: settings.ai.provider,
    });
  } catch (error) {
    logger.error('Background', 'Failed to configure providers', error);
  }
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  switch (request.type) {
    case 'HEALTH_CHECK':
      aiProviderRegistry.healthCheck(request.provider || 'ollama')
        .then(healthy => sendResponse({ success: true, data: { healthy } }))
        .catch(() => sendResponse({ success: false }));
      return true;

    case 'GET_SETTINGS':
      storageProvider.getSettings()
        .then(settings => sendResponse({ success: true, data: settings }))
        .catch(() => sendResponse({ success: false }));
      return true;

    case 'SAVE_SETTINGS':
      storageProvider.saveSettings(request.settings)
        .then(() => {
          configureProviders();
          sendResponse({ success: true });
        })
        .catch(() => sendResponse({ success: false }));
      return true;

    case 'CLEAR_ALL':
      storageProvider.clearAll()
        .then(() => sendResponse({ success: true }))
        .catch(() => sendResponse({ success: false }));
      return true;

    case 'GET_LOGS':
      sendResponse({ success: true, data: { logs: logger.export() } });
      break;

    case 'PING':
      sendResponse({ success: true, data: { alive: true } });
      break;

    case 'ANALYZE':
      (async () => {
        try {
          const settings = await storageProvider.getSettings();
          aiProviderRegistry.configureProvider('ollama', {
            serverUrl: settings.ollama.serverUrl || 'http://localhost:11434',
            model: settings.ollama.model || 'llama3.2',
            temperature: settings.ollama.temperature ?? 0.7,
            contextSize: settings.ollama.contextSize || 4096,
            streaming: false,
          });
          aiProviderRegistry.configureProvider('gemini', {
            apiKey: settings.gemini.apiKey || '',
            model: settings.gemini.model || 'gemini-2.0-flash',
            temperature: settings.gemini.temperature ?? 0.7,
            topP: settings.gemini.topP ?? 0.95,
            topK: settings.gemini.topK ?? 40,
            maxOutputTokens: settings.gemini.maxOutputTokens || 8192,
            streaming: false,
          });
          aiProviderRegistry.setCurrent(settings.ai.provider || 'ollama');

          const provider = aiProviderRegistry.getCurrent();
          const report: AIReport = await provider.summarize(request.markdown);
          sendResponse({ success: true, data: { report } });
        } catch (error) {
          logger.error('Background', 'Analyze failed', error);
          sendResponse({
            success: false,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      })();
      return true;

    case 'ANALYZE_STATUS':
      sendResponse({ success: true, data: { status: 'ok' } });
      break;
  }
});

logger.info('Background', 'Service worker started');
