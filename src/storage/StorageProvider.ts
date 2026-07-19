import type { IStorageProvider } from '../interfaces';
import type { Discussion, ChatSession, ChatMessage } from '../types';
import type { AppSettings } from '../interfaces';
import { logger } from '../utils/logger';
import { generateDiscussionId } from '../utils/ids';
import { handleError, StorageError } from '../utils/errors';

const DEFAULT_SETTINGS: AppSettings = {
  general: { language: 'en', theme: 'system', animations: true, autoAnalyze: false, autoSave: false, notifications: true },
  ai: { provider: 'ollama', temperature: 0.7, streaming: true, contextSize: 4096, promptTemplate: 'default' },
  ollama: { serverUrl: 'http://localhost:11434', model: 'llama3.2', temperature: 0.7, contextSize: 4096, streaming: true },
  gemini: { apiKey: '', model: 'gemini-2.0-flash', temperature: 0.7, topP: 0.95, topK: 40, maxOutputTokens: 8192, streaming: true },
  extraction: { loadReplies: true, autoScroll: true, includeImages: false, includeLinks: true, includeMetadata: true, includeVotes: false, includeDeleted: false, maxComments: 5000 },
  markdown: { headingStyle: 'atx', codeTheme: 'github-dark', metadata: true, statistics: true, collapseReplies: false },
  storage: { defaultFolder: '', rememberFolder: false, history: true, autoSave: false },
  appearance: { theme: 'system', font: 'system-ui', accentColor: '#6366f1', roundedCorners: true, animations: true, transparency: false, compactMode: false },
  advanced: { developerMode: false, verboseLogs: false, performanceMonitor: false },
};

interface HistoryItem { id: string; title: string; timestamp: string; }

export class StorageProvider implements IStorageProvider {
  async saveDiscussion(discussion: Discussion): Promise<void> {
    try {
      const id = generateDiscussionId(discussion.url);
      const data = { id, ...discussion };
      await chrome.storage.local.set({ [`discussion_${id}`]: data });
      await this.addToHistory(id, discussion.title);
      logger.info('StorageProvider', `Saved discussion: ${discussion.title}`);
    } catch (error) {
      handleError(error, 'Save discussion');
      throw new StorageError(`Failed to save discussion: ${error}`);
    }
  }

  async getDiscussion(id: string): Promise<Discussion | null> {
    try {
      const result = await chrome.storage.local.get(`discussion_${id}`);
      const key = `discussion_${id}`;
      const val = result[key];
      return (val as Discussion) || null;
    } catch (error) {
      handleError(error, 'Get discussion');
      return null;
    }
  }

  async getAllDiscussions(): Promise<Discussion[]> {
    try {
      const result = await chrome.storage.local.get(null);
      const discussions: Discussion[] = [];
      for (const [key, value] of Object.entries(result)) {
        const val = value as Record<string, unknown>;
        if (key.startsWith('discussion_') && val && typeof val === 'object' && 'title' in val) {
          discussions.push(val as unknown as Discussion);
        }
      }
      return discussions.sort(
        (a, b) => new Date(b.extractionTime).getTime() - new Date(a.extractionTime).getTime(),
      );
    } catch (error) {
      handleError(error, 'Get all discussions');
      return [];
    }
  }

  async deleteDiscussion(id: string): Promise<void> {
    try {
      await chrome.storage.local.remove(`discussion_${id}`);
      await this.removeFromHistory(id);
    } catch (error) {
      handleError(error, 'Delete discussion');
    }
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    try {
      await chrome.storage.sync.set({ settings });
    } catch (error) {
      handleError(error, 'Save settings');
    }
  }

  async getSettings(): Promise<AppSettings> {
    try {
      const result = await chrome.storage.sync.get('settings') as { settings?: AppSettings };
      return result.settings ? { ...DEFAULT_SETTINGS, ...result.settings } : { ...DEFAULT_SETTINGS };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  async saveChatSession(session: ChatSession): Promise<void> {
    try {
      await chrome.storage.local.set({ [`chat_${session.id}`]: session });
    } catch (error) {
      handleError(error, 'Save chat session');
    }
  }

  async getChatSession(id: string): Promise<ChatSession | null> {
    try {
      const result = await chrome.storage.local.get(`chat_${id}`);
      const key = `chat_${id}`;
      const val = result[key];
      return (val as ChatSession) || null;
    } catch {
      return null;
    }
  }

  async deleteChatSession(id: string): Promise<void> {
    try {
      await chrome.storage.local.remove(`chat_${id}`);
    } catch (error) {
      handleError(error, 'Delete chat session');
    }
  }

  async clearAll(): Promise<void> {
    try {
      await chrome.storage.local.clear();
    } catch (error) {
      handleError(error, 'Clear all');
    }
  }

  private async addToHistory(id: string, title: string): Promise<void> {
    try {
      const result = await chrome.storage.local.get('history') as { history?: HistoryItem[] };
      const history = result.history || [];
      history.unshift({ id, title, timestamp: new Date().toISOString() });
      if (history.length > 100) history.pop();
      await chrome.storage.local.set({ history });
    } catch {
      // non-critical
    }
  }

  private async removeFromHistory(id: string): Promise<void> {
    try {
      const result = await chrome.storage.local.get('history') as { history?: HistoryItem[] };
      const history = result.history || [];
      const filtered = history.filter((h: HistoryItem) => h.id !== id);
      await chrome.storage.local.set({ history: filtered });
    } catch {
      // non-critical
    }
  }

  async getHistory(): Promise<HistoryItem[]> {
    try {
      const result = await chrome.storage.local.get('history') as { history?: HistoryItem[] };
      return result.history || [];
    } catch {
      return [];
    }
  }
}

export const storageProvider = new StorageProvider();
