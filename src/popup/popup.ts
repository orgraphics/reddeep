import { logger } from '../utils/logger';
import { handleError, getUserFriendlyMessage } from '../utils/errors';
import { storageProvider } from '../storage/StorageProvider';
import { markdownGenerator } from '../markdown';
import { aiProviderRegistry } from '../ai/AIProviderRegistry';
import type { Discussion, ExtractionProgress } from '../types';
import type { AppSettings } from '../interfaces';

let currentDiscussion: Discussion | null = null;
let currentSettings: AppSettings | null = null;
let isExtracting = false;
let isAnalyzing = false;

document.addEventListener('DOMContentLoaded', initialize);

async function initialize(): Promise<void> {
  try {
    currentSettings = await storageProvider.getSettings();
    applyTheme(currentSettings.appearance.theme);

    if (currentSettings.general.animations) {
      document.documentElement.style.setProperty('--transition-speed', '0.3s');
    }

    console.log('[Reddeep] Initialized with settings:', currentSettings);

    registerEventListeners();
    loadHistory();

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tabs[0]?.url;
    if (url) {
      const response = await sendMessageToContent('CHECK_URL', { url });
      if (response?.success && response.data?.supported) {
        showStatus('Reddit page detected');
      } else {
        showStatus('Navigate to a supported page');
      }
    }
  } catch (error) {
    handleError(error, 'Popup initialization');
  }
}

function registerEventListeners(): void {
  document.getElementById('extractBtn')?.addEventListener('click', handleExtract);
  document.getElementById('analyzeBtn')?.addEventListener('click', handleAnalyze);
  document.getElementById('saveBtn')?.addEventListener('click', handleSave);
  document.getElementById('resetBtn')?.addEventListener('click', handleReset);
  document.getElementById('settingsBtn')?.addEventListener('click', toggleSettings);
  document.getElementById('closeBtn')?.addEventListener('click', () => window.close());
  document.getElementById('themeToggle')?.addEventListener('click', toggleTheme);

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'EXTRACTION_PROGRESS' && message.data) {
      const p = message.data as ExtractionProgress;
      updateProgress(p.phase, p.current, p.total);
    }
  });
}

async function handleExtract(): Promise<void> {
  if (isExtracting) return;
  isExtracting = true;

  const btn = document.getElementById('extractBtn')!;
  btn.classList.add('btn-disabled');
  btn.innerHTML = `<svg class="animate-spin" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-5 h-5"><path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182"/></svg><span>Refreshing page...</span>`;

  try {
    showProgress(true);
    updateProgress('Refreshing', 0, 0);
    showStatus('Refreshing page...');

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tabId = tabs[0]?.id;
    if (!tabId) {
      showStatus('No active tab found');
      isExtracting = false;
      return;
    }

    await chrome.tabs.reload(tabId);
    await new Promise<void>(resolve => {
      chrome.tabs.onUpdated.addListener(function listener(id, info) {
        if (id === tabId && info.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          setTimeout(resolve, 500);
        }
      });
    });

    btn.innerHTML = `<svg class="animate-spin" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-5 h-5"><path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182"/></svg><span>Extracting...</span>`;
    updateProgress('Extracting', 0, 0);
    showStatus('Extracting discussion...');

    const response = await sendMessageToContent('EXTRACT');
    if (response?.success && response.data) {
      currentDiscussion = response.data as Discussion;
      showInfoCard(currentDiscussion);
      document.getElementById('analyzeBtn')?.classList.remove('btn-disabled');
      document.getElementById('saveBtn')?.classList.remove('btn-disabled');
      showStatus(`Extracted ${currentDiscussion.totalComments} comments`);
      logger.info('Popup', 'Extraction completed', { count: currentDiscussion.totalComments });

      if (currentSettings?.general.autoSave) {
        await storageProvider.saveDiscussion(currentDiscussion);
      }
    } else {
      showStatus(response?.error || 'Extraction failed');
      logger.error('Popup', 'Extraction failed', response?.error);
    }
  } catch (error) {
    handleError(error, 'Extract');
    showStatus(getUserFriendlyMessage(error));
  } finally {
    isExtracting = false;
    btn.classList.remove('btn-disabled');
    btn.innerHTML = `<svg fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-5 h-5"><path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3"/></svg><span>Extract</span>`;
    showProgress(false);
  }
}

async function handleAnalyze(): Promise<void> {
  if (!currentDiscussion || isAnalyzing) return;
  isAnalyzing = true;

  const settings = await storageProvider.getSettings();
  if (settings.ai.provider === 'gemini' && !settings.gemini.apiKey) {
    showStatus('Enter a Gemini API key in Settings > Gemini first');
    isAnalyzing = false;
    return;
  }

  const btn = document.getElementById('analyzeBtn')!;
  btn.classList.add('btn-disabled');
  const originalHTML = btn.innerHTML;
  btn.innerHTML = `<svg class="animate-spin" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-5 h-5"><path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182"/></svg><span>Analyzing...</span>`;

  try {
    showStatus('Generating markdown...');
    const markdown = markdownGenerator.generate(currentDiscussion);

    showStatus('Sending to AI via background worker...');
    const response = await chrome.runtime.sendMessage({
      type: 'ANALYZE',
      markdown,
    });

    if (!response?.success) {
      throw new Error(response?.error || 'Analysis failed');
    }

    const report = response.data.report;
    const reportMarkdown = markdownGenerator.generateReport(report);

    await chrome.storage.local.set({
      currentMarkdown: markdown,
      currentReport: reportMarkdown,
      discussionTitle: currentDiscussion.title,
    });

    openFloatingWindow();
    showStatus('Analysis complete');
  } catch (error) {
    handleError(error, 'Analyze');
    const msg = getUserFriendlyMessage(error);
    showStatus(msg);
    console.error('[Reddeep] Analyze error:', error);
  } finally {
    isAnalyzing = false;
    btn.classList.remove('btn-disabled');
    btn.innerHTML = originalHTML;
  }
}

async function handleSave(): Promise<void> {
  if (!currentDiscussion) return;
  try {
    const markdown = markdownGenerator.generate(currentDiscussion);
    const title = currentDiscussion.title.replace(/[^a-zA-Z0-9\s_-]/g, '').trim() || 'discussion';
    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({ url, filename: `${title}.md`, saveAs: true });
    URL.revokeObjectURL(url);
    showStatus('Discussion saved');
  } catch (error) {
    handleError(error, 'Save');
    showStatus(getUserFriendlyMessage(error));
  }
}

function handleReset(): void {
  currentDiscussion = null;
  document.getElementById('infoCard')?.classList.add('hidden');
  document.getElementById('analyzeBtn')?.classList.add('btn-disabled');
  document.getElementById('saveBtn')?.classList.add('btn-disabled');
  showProgress(false);
  showStatus('Session reset');
  chrome.storage.local.remove(['currentMarkdown', 'currentReport', 'currentSession']).catch(() => {});
}

function toggleSettings(): void {
  const panel = document.getElementById('settingsPanel')!;
  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) {
    renderSettings();
  }
}

function toggleTheme(): void {
  const isDark = document.documentElement.classList.toggle('dark');
  const icon = document.getElementById('themeIcon');
  if (icon) {
    icon.innerHTML = isDark
      ? '<path stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />'
      : '<path stroke-linecap="round" stroke-linejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />';
  }
  if (currentSettings) {
    currentSettings.appearance.theme = isDark ? 'dark' : 'light';
    storageProvider.saveSettings(currentSettings).catch(() => {});
  }
}

function showStatus(message: string): void {
  const el = document.getElementById('statusText');
  if (el) el.textContent = message;
}

function showProgress(show: boolean): void {
  const container = document.getElementById('progressContainer');
  if (container) container.classList.toggle('hidden', !show);
}

function updateProgress(phase: string, current: number, total: number): void {
  const phaseEl = document.getElementById('progressPhase');
  const countEl = document.getElementById('progressCount');
  const barEl = document.getElementById('progressBar') as HTMLElement;
  if (phaseEl) phaseEl.textContent = phase;
  if (countEl) countEl.textContent = `${current}/${total}`;
  if (barEl) {
    const pct = total > 0 ? (current / total) * 100 : current > 0 ? 100 : 0;
    barEl.style.width = `${Math.min(pct, 100)}%`;
  }
}

function showInfoCard(discussion: Discussion): void {
  const card = document.getElementById('infoCard');
  card?.classList.remove('hidden');
  const titleEl = document.getElementById('infoTitle');
  const commentsEl = document.getElementById('infoComments');
  const authorsEl = document.getElementById('infoAuthors');
  if (titleEl) titleEl.textContent = discussion.title;
  if (commentsEl) commentsEl.textContent = String(discussion.totalComments);
  if (authorsEl) authorsEl.textContent = String(discussion.uniqueAuthors);
}

async function loadHistory(): Promise<void> {
  try {
    const history = await storageProvider.getHistory();
    if (!history?.length) return;

    const panel = document.getElementById('historyPanel');
    const list = document.getElementById('historyList');
    panel?.classList.remove('hidden');

    if (list) {
      list.innerHTML = history.slice(0, 10).map(
        (h: { id: string; title: string }) =>
          `<div class="text-xs text-secondary py-1 px-2 rounded-lg hover:bg-secondary/50 cursor-pointer transition-colors" data-id="${h.id}">${h.title}</div>`
      ).join('');

      list.querySelectorAll('[data-id]').forEach((el) => {
        el.addEventListener('click', async () => {
          const id = (el as HTMLElement).dataset.id;
          if (!id) return;
          const discussion = await storageProvider.getDiscussion(id);
          if (discussion) {
            currentDiscussion = discussion;
            showInfoCard(discussion);
            document.getElementById('analyzeBtn')?.classList.remove('btn-disabled');
            document.getElementById('saveBtn')?.classList.remove('btn-disabled');
            showStatus('Loaded from history');
          }
        });
      });
    }
  } catch { }
}

function renderSettings(): void {
  const panel = document.getElementById('settingsPanel')!;
  panel.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-semibold">Settings</h2>
        <button id="closeSettings" class="btn btn-icon btn-ghost text-xs">✕</button>
      </div>
      <div class="tab-bar">
        <button class="tab-item active" data-settings-tab="general">General</button>
        <button class="tab-item" data-settings-tab="ai">AI</button>
        <button class="tab-item" data-settings-tab="ollama">Ollama</button>
        <button class="tab-item" data-settings-tab="gemini">Gemini</button>
        <button class="tab-item" data-settings-tab="about">About</button>
      </div>
      <div id="settingsTabContent" class="space-y-3 overflow-y-auto max-h-[300px] scrollbar-thin"></div>
    </div>
  `;

  document.getElementById('closeSettings')?.addEventListener('click', () => {
    panel.classList.add('hidden');
  });

  const tabs = panel.querySelectorAll('[data-settings-tab]');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      renderSettingsTab(tab.getAttribute('data-settings-tab') || 'general');
    });
  });

  renderSettingsTab('general');
}

function renderSettingsTab(tab: string): void {
  const content = document.getElementById('settingsTabContent')!;
  if (!currentSettings) return;

  switch (tab) {
    case 'general':
      content.innerHTML = `
        <label class="flex items-center justify-between text-xs py-1">
          <span>Theme</span>
          <select id="selTheme" class="input text-xs py-1 w-32">
            <option value="light" ${currentSettings.general.theme === 'light' ? 'selected' : ''}>Light</option>
            <option value="dark" ${currentSettings.general.theme === 'dark' ? 'selected' : ''}>Dark</option>
            <option value="system" ${currentSettings.general.theme === 'system' ? 'selected' : ''}>System</option>
          </select>
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Animations</span>
          <input type="checkbox" id="chkAnimations" ${currentSettings.general.animations ? 'checked' : ''} />
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Auto Analyze</span>
          <input type="checkbox" id="chkAutoAnalyze" ${currentSettings.general.autoAnalyze ? 'checked' : ''} />
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Auto Save</span>
          <input type="checkbox" id="chkAutoSave" ${currentSettings.general.autoSave ? 'checked' : ''} />
        </label>
      `;
      bindGeneralEvents();
      break;

    case 'ai':
      content.innerHTML = `
        <label class="flex items-center justify-between text-xs py-1">
          <span>Provider</span>
          <select id="selAIProvider" class="input text-xs py-1 w-32">
            <option value="ollama" ${currentSettings.ai.provider === 'ollama' ? 'selected' : ''}>Ollama</option>
            <option value="gemini" ${currentSettings.ai.provider === 'gemini' ? 'selected' : ''}>Gemini</option>
          </select>
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Temperature</span>
          <input type="range" id="rangeTemperature" min="0" max="2" step="0.1" value="${currentSettings.ai.temperature}" class="w-32" />
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Streaming</span>
          <input type="checkbox" id="chkAIStreaming" ${currentSettings.ai.streaming ? 'checked' : ''} />
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Context Size</span>
          <input type="number" id="numContextSize" value="${currentSettings.ai.contextSize}" class="input text-xs py-1 w-24" min="1024" max="32768" step="1024" />
        </label>
      `;
      bindAIEvents();
      break;

    case 'ollama':
      content.innerHTML = `
        <label class="flex items-center justify-between text-xs py-1">
          <span>Server URL</span>
          <input type="text" id="ollamaUrl" value="${currentSettings.ollama.serverUrl}" class="input text-xs py-1 w-40" placeholder="http://localhost:11434" />
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Model</span>
          <select id="ollamaModel" class="input text-xs py-1 w-40">
            <option value="${currentSettings.ollama.model}">${currentSettings.ollama.model}</option>
          </select>
        </label>
        <div class="flex gap-2 mt-1">
          <button id="refreshModelsBtn" class="btn btn-secondary text-xs py-1 px-2 flex-1">Refresh Models</button>
          <button id="ollamaHealthBtn" class="btn btn-secondary text-xs py-1 px-2 flex-1">Health Check</button>
        </div>
        <div id="ollamaStatus" class="text-xs text-secondary mt-1"></div>
        <div class="text-xs text-amber-500 mt-2 p-2 rounded-lg bg-amber-500/10 leading-relaxed">
          If you get "403 Forbidden" when analyzing, restart Ollama with CORS disabled:<br />
          <code class="block mt-1 p-1 rounded bg-black/20 font-mono">$env:OLLAMA_ORIGINS="*" ; ollama serve</code>
        </div>
      `;
      bindOllamaEvents();
      break;

    case 'gemini':
      content.innerHTML = `
        <label class="flex items-center justify-between text-xs py-1">
          <span>API Key</span>
          <input type="password" id="geminiApiKey" value="${currentSettings.gemini.apiKey}" class="input text-xs py-1 w-40" placeholder="Enter your API key" />
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Model</span>
          <input type="text" id="geminiModel" value="${currentSettings.gemini.model}" class="input text-xs py-1 w-40" placeholder="gemini-2.0-flash" />
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Temperature</span>
          <input type="range" id="geminiTemp" min="0" max="2" step="0.1" value="${currentSettings.gemini.temperature}" class="w-32" />
        </label>
        <label class="flex items-center justify-between text-xs py-1">
          <span>Max Tokens</span>
          <input type="number" id="geminiMaxTokens" value="${currentSettings.gemini.maxOutputTokens}" class="input text-xs py-1 w-24" min="256" max="65536" step="256" />
        </label>
        <button id="geminiHealthBtn" class="btn btn-secondary text-xs py-1 px-2 w-full mt-1">Test Connection</button>
        <div id="geminiStatus" class="text-xs text-secondary mt-1"></div>
      `;
      bindGeminiEvents();
      break;

    case 'about':
      content.innerHTML = `
        <div class="text-xs text-secondary space-y-2">
          <p class="font-semibold text-primary text-sm">Reddeep v1.0.0</p>
          <p>Extract and analyze discussions with AI.</p>
          <p>Extracts Reddit discussions as structured Markdown.</p>
          <p>Supports Ollama (local) and Google Gemini (cloud) AI.</p>
          <hr class="border-glass-border my-2" />
          <p>Tech: TypeScript • Vite • TailwindCSS • MV3</p>
        </div>
      `;
      break;
  }
}

function bindGeneralEvents(): void {
  const theme = document.getElementById('selTheme') as HTMLSelectElement;
  theme?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.general.theme = theme.value as 'light' | 'dark' | 'system';
      applyTheme(currentSettings.general.theme);
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  const anims = document.getElementById('chkAnimations') as HTMLInputElement;
  anims?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.general.animations = anims.checked;
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  const autoA = document.getElementById('chkAutoAnalyze') as HTMLInputElement;
  autoA?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.general.autoAnalyze = autoA.checked;
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  const autoS = document.getElementById('chkAutoSave') as HTMLInputElement;
  autoS?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.general.autoSave = autoS.checked;
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });
}

function bindAIEvents(): void {
  const provider = document.getElementById('selAIProvider') as HTMLSelectElement;
  provider?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.ai.provider = provider.value as 'ollama' | 'gemini';
      aiProviderRegistry.setCurrent(currentSettings.ai.provider);
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  const temp = document.getElementById('rangeTemperature') as HTMLInputElement;
  temp?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.ai.temperature = parseFloat(temp.value);
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  const stream = document.getElementById('chkAIStreaming') as HTMLInputElement;
  stream?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.ai.streaming = stream.checked;
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  const ctx = document.getElementById('numContextSize') as HTMLInputElement;
  ctx?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.ai.contextSize = parseInt(ctx.value) || 4096;
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });
}

function bindOllamaEvents(): void {
  const urlInput = document.getElementById('ollamaUrl') as HTMLInputElement;
  const modelSelect = document.getElementById('ollamaModel') as HTMLSelectElement;
  const status = document.getElementById('ollamaStatus')!;

  urlInput?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.ollama.serverUrl = urlInput.value;
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  modelSelect?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.ollama.model = modelSelect.value;
      aiProviderRegistry.configureProvider('ollama', { model: modelSelect.value });
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  document.getElementById('refreshModelsBtn')?.addEventListener('click', async () => {
    status.textContent = 'Fetching models...';
    try {
      const url = urlInput?.value || currentSettings?.ollama.serverUrl || 'http://localhost:11434';
      const response = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const models = (data.models || []) as { name: string }[];
      if (models.length === 0) {
        status.textContent = 'No models found. Pull one first.';
        return;
      }
      modelSelect!.innerHTML = models.map(m =>
        `<option value="${m.name}" ${m.name === currentSettings?.ollama.model ? 'selected' : ''}>${m.name}</option>`
      ).join('');
      status.textContent = `Found ${models.length} model(s)`;
    } catch (e) {
      status.textContent = `Error: ${e instanceof Error ? e.message : 'Connection failed'}`;
    }
  });

  document.getElementById('ollamaHealthBtn')?.addEventListener('click', async () => {
    status.textContent = 'Checking...';
    try {
      const url = urlInput?.value || currentSettings?.ollama.serverUrl || 'http://localhost:11434';
      const response = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(5000) });
      status.textContent = response.ok ? '✓ Connected' : '✗ Connection failed';
      status.style.color = response.ok ? '#22c55e' : '#ef4444';
    } catch {
      status.textContent = '✗ Ollama not reachable';
      status.style.color = '#ef4444';
    }
  });
}

function bindGeminiEvents(): void {
  const keyInput = document.getElementById('geminiApiKey') as HTMLInputElement;
  const modelInput = document.getElementById('geminiModel') as HTMLInputElement;
  const tempInput = document.getElementById('geminiTemp') as HTMLInputElement;
  const maxTokens = document.getElementById('geminiMaxTokens') as HTMLInputElement;
  const status = document.getElementById('geminiStatus')!;

  keyInput?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.gemini.apiKey = keyInput.value;
      aiProviderRegistry.configureProvider('gemini', { apiKey: keyInput.value });
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  modelInput?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.gemini.model = modelInput.value.trim() || 'gemini-2.0-flash';
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  tempInput?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.gemini.temperature = parseFloat(tempInput.value);
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  maxTokens?.addEventListener('change', () => {
    if (currentSettings) {
      currentSettings.gemini.maxOutputTokens = parseInt(maxTokens.value) || 8192;
      storageProvider.saveSettings(currentSettings).catch(() => {});
    }
  });

  document.getElementById('geminiHealthBtn')?.addEventListener('click', async () => {
    const key = keyInput?.value || currentSettings?.gemini.apiKey || '';
    if (!key) {
      status.textContent = 'Enter an API key first';
      status.style.color = '#ef4444';
      return;
    }
    status.textContent = 'Testing...';
    try {
      const model = modelInput?.value.trim() || currentSettings?.gemini.model || 'gemini-2.0-flash';
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: 'Hi' }] }] }),
          signal: AbortSignal.timeout(10000),
        },
      );
      status.textContent = response.ok ? '✓ Connected' : `✗ Error ${response.status}`;
      status.style.color = response.ok ? '#22c55e' : '#ef4444';
    } catch (e) {
      status.textContent = `✗ ${e instanceof Error ? e.message : 'Connection failed'}`;
      status.style.color = '#ef4444';
    }
  });
}

function applyTheme(theme: 'light' | 'dark' | 'system'): void {
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else if (theme === 'light') {
    document.documentElement.classList.remove('dark');
  } else {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle('dark', prefersDark);
  }
}

async function sendMessageToContent(type: string, data?: Record<string, unknown>): Promise<any> {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tabs[0]?.id) return { success: false, error: 'No active tab found' };
    const tabId = tabs[0].id;
    try {
      await chrome.tabs.sendMessage(tabId, { type: 'PING' });
    } catch {
      return { success: false, error: 'Page not ready. Refresh the page and try again.' };
    }
    return await chrome.tabs.sendMessage(tabId, { type, ...data });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Receiving end does not exist')) {
      return { success: false, error: 'Content script not loaded. Refresh the page.' };
    }
    throw error;
  }
}

function openFloatingWindow(): void {
  chrome.windows.create({
    url: chrome.runtime.getURL('src/floatingWindow/floating.html'),
    type: 'popup',
    width: 800,
    height: 600,
    top: 100,
    left: 100,
  });
}
