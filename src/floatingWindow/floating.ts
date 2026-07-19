import MarkdownIt from 'markdown-it';
import type MarkdownItType from 'markdown-it';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js';
import { logger } from '../utils/logger';
import { handleError, getUserFriendlyMessage } from '../utils/errors';
import { aiProviderRegistry } from '../ai/AIProviderRegistry';
import { storageProvider } from '../storage/StorageProvider';
import { ChatEngine } from '../chat/ChatEngine';
import type { ChatMessage } from '../types';

let currentMarkdown = '';
let currentReport = '';
let discussionTitle = '';
let currentView: 'report' | 'discussion' = 'report';
let isGenerating = false;

const chatEngine = new ChatEngine();

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const rtlRegex = /[\u0590-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

function isRtlText(text: string): boolean {
  return rtlRegex.test(text);
}

function applyRtl(el: HTMLElement, text: string): void {
  if (isRtlText(text)) {
    el.setAttribute('dir', 'rtl');
    el.style.textAlign = 'right';
  }
}

const md: MarkdownItType = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  highlight: (str: string, lang: string): string => {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return `<pre class="rounded-xl"><code class="hljs">${hljs.highlight(str, { language: lang }).value}</code></pre>`;
      } catch { }
    }
    return `<pre class="rounded-xl"><code class="hljs">${escapeHtml(str)}</code></pre>`;
  },
});

document.addEventListener('DOMContentLoaded', initialize);

async function initialize(): Promise<void> {
  try {
    const data = await chrome.storage.local.get(['currentMarkdown', 'currentReport', 'discussionTitle']) as { currentMarkdown?: string; currentReport?: string; discussionTitle?: string };
    currentMarkdown = data.currentMarkdown || '';
    currentReport = data.currentReport || '';
    discussionTitle = data.discussionTitle || 'Discussion';

    document.getElementById('discussionTitle')!.textContent = discussionTitle;

    if (currentMarkdown) {
      await chatEngine.indexContent(currentMarkdown);
    }

    const settings = await storageProvider.getSettings();

    applyFloatingTheme(settings.appearance.theme);

    const providerType = settings.ai.provider;
    const providerSelect = document.getElementById('providerSelect') as HTMLSelectElement;
    providerSelect.value = providerType;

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
    aiProviderRegistry.setCurrent(providerType);

    const ai = aiProviderRegistry.getCurrent();
    await ai.initialize();

    renderReport(currentReport || currentMarkdown);
    registerEventListeners();
    makeDraggable();
    logger.info('FloatingWindow', 'Initialized');
  } catch (error) {
    handleError(error, 'Floating window init');
  }
}

function applyFloatingTheme(theme: 'light' | 'dark' | 'system'): void {
  const apply = () => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (theme === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.classList.toggle('dark', prefersDark);
    }
  };
  apply();
  if (theme === 'system') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
  }
}

function registerEventListeners(): void {
  document.querySelectorAll('[data-view]').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('[data-view]').forEach(t => t.classList.remove('active'));
      el.classList.add('active');
      currentView = el.getAttribute('data-view') as 'report' | 'discussion';
      renderCurrentView();
    });
  });

  const chatInput = document.getElementById('chatInput') as HTMLTextAreaElement;
  chatInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
      e.preventDefault();
      handleChatSend();
    }
    if (e.key === 'Enter' && e.ctrlKey) {
      chatInput.value += '\n';
      autoGrowTextarea(chatInput);
    }
  });

  chatInput?.addEventListener('input', () => autoGrowTextarea(chatInput));

  document.getElementById('sendBtn')?.addEventListener('click', handleChatSend);
  document.getElementById('stopBtn')?.addEventListener('click', handleStop);
  document.getElementById('copyBtn')?.addEventListener('click', handleCopy);
  document.getElementById('exportBtn')?.addEventListener('click', handleExport);
  document.getElementById('searchBtn')?.addEventListener('click', toggleSearch);
  document.getElementById('tocBtn')?.addEventListener('click', toggleToc);

  const providerSelect = document.getElementById('providerSelect') as HTMLSelectElement;
  providerSelect?.addEventListener('change', handleProviderChange);
}

async function handleProviderChange(): Promise<void> {
  const select = document.getElementById('providerSelect') as HTMLSelectElement;
  const type = select.value as 'ollama' | 'gemini';

  try {
    const settings = await storageProvider.getSettings();
    settings.ai.provider = type;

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
    aiProviderRegistry.setCurrent(type);

    const provider = aiProviderRegistry.getCurrent();
    await provider.initialize();

    await storageProvider.saveSettings(settings);
    logger.info('FloatingWindow', `Switched provider to ${type}`);
  } catch (error) {
    handleError(error, 'Provider switch');
  }
}

async function handleChatSend(): Promise<void> {
  if (isGenerating) return;
  const input = document.getElementById('chatInput') as HTMLTextAreaElement;
  const text = input.value.trim();
  if (!text) return;

  input.value = '';
  autoGrowTextarea(input);

  addChatMessage('user', text);
  isGenerating = true;
  document.getElementById('sendBtn')?.classList.add('hidden');
  document.getElementById('stopBtn')?.classList.remove('hidden');

  showTypingIndicator();

  try {
    const context = await chatEngine.getRelevantContext(text);
    chatEngine.addMessage({ id: '', role: 'user', content: text, timestamp: Date.now() });
    const messages = chatEngine.getMessages();

    const provider = aiProviderRegistry.getCurrent();

    let fullResponse = '';

    const chatSettings = await storageProvider.getSettings();
    if (chatSettings.ai.streaming) {
      await provider.chatStream(messages.slice(-10), context, (token) => {
        fullResponse += token;
        updateLastAssistantMessage(fullResponse);
      });
    } else {
      fullResponse = await provider.chat(messages.slice(-10), context);
      addChatMessage('assistant', fullResponse);
    }

    chatEngine.addMessage({ id: '', role: 'assistant', content: fullResponse, timestamp: Date.now() });
  } catch (error) {
    handleError(error, 'Chat');
    updateLastAssistantMessage(`Error: ${getUserFriendlyMessage(error)}`);
  } finally {
    isGenerating = false;
    document.getElementById('sendBtn')?.classList.remove('hidden');
    document.getElementById('stopBtn')?.classList.add('hidden');
    hideTypingIndicator();
  }
}

function handleStop(): void {
  try { aiProviderRegistry.getCurrent().cancel(); } catch {}
  isGenerating = false;
  document.getElementById('sendBtn')?.classList.remove('hidden');
  document.getElementById('stopBtn')?.classList.add('hidden');
  hideTypingIndicator();
}

function addChatMessage(role: 'user' | 'assistant', content: string): void {
  const mainContent = document.getElementById('mainContent')!;
  const chatSection = document.getElementById('chatSection')!;

  const hr = document.createElement('hr');
  hr.className = 'chat-msg border-glass-border my-3';
  mainContent.insertBefore(hr, chatSection);

  const div = document.createElement('div');
  div.className = 'chat-msg markdown-body';
  div.id = role === 'assistant' ? 'lastAssistantMessage' : '';
  const rendered = md.render(content);
  const clean = DOMPurify.sanitize(rendered);
  div.innerHTML = clean;
  applyRtl(div, content);
  mainContent.insertBefore(div, chatSection);
  mainContent.scrollTop = mainContent.scrollHeight;
}

function updateLastAssistantMessage(content: string): void {
  const el = document.getElementById('lastAssistantMessage');
  const rendered = md.render(content);
  const clean = DOMPurify.sanitize(rendered);
  if (el) {
    el.innerHTML = clean;
    applyRtl(el, content);
    document.getElementById('mainContent')!.scrollTop = document.getElementById('mainContent')!.scrollHeight;
  } else {
    addChatMessage('assistant', content);
  }
}

function showTypingIndicator(): void {
  const mainContent = document.getElementById('mainContent')!;
  const chatSection = document.getElementById('chatSection')!;
  const existing = document.getElementById('typingIndicator');
  if (existing) return;
  const div = document.createElement('div');
  div.className = 'chat-msg py-2';
  div.id = 'typingIndicator';
  div.innerHTML = '<div class="typing-indicator"><span></span><span></span><span></span></div>';
  mainContent.insertBefore(div, chatSection);
  mainContent.scrollTop = mainContent.scrollHeight;
}

function hideTypingIndicator(): void {
  document.getElementById('typingIndicator')?.remove();
  document.getElementById('mainContent')?.scrollTo(0, document.getElementById('mainContent')!.scrollHeight);
}

function renderCurrentView(): void {
  document.querySelectorAll('.chat-msg').forEach(el => el.remove());
  chatEngine.clear();
  if (currentView === 'report') {
    renderReport(currentReport || currentMarkdown);
  } else {
    renderReport(currentMarkdown);
  }
}

function renderReport(content: string): void {
  const container = document.getElementById('reportBody')!;
  const rendered = md.render(content);
  const sanitized = DOMPurify.sanitize(rendered);
  container.innerHTML = sanitized;
  document.getElementById('mainContent')!.scrollTop = 0;
}

function autoGrowTextarea(el: HTMLTextAreaElement): void {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 80) + 'px';
}

function toggleSearch(): void {
  const overlay = document.getElementById('searchOverlay')!;
  overlay.classList.toggle('hidden');
  if (!overlay.classList.contains('hidden')) {
    const input = document.getElementById('searchInput') as HTMLInputElement;
    input?.focus();
    input?.addEventListener('input', () => {
      const query = input.value.toLowerCase();
      if (!query) {
        renderCurrentView();
        return;
      }
      const content = document.getElementById('reportBody')!;
      const html = content.innerHTML;
      const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const highlighted = html.replace(
        new RegExp(`(${escaped})`, 'gi'),
        '<mark class="bg-yellow-500/30 rounded px-0.5">$1</mark>',
      );
      content.innerHTML = highlighted;
    });
  }
}

function toggleToc(): void {
  const panel = document.getElementById('tocPanel')!;
  panel.classList.toggle('hidden');

  if (!panel.classList.contains('hidden')) {
    const content = document.getElementById('reportBody')!;
    const headings = content.querySelectorAll('h1, h2, h3');
    panel.innerHTML = '';
    headings.forEach(h => {
      const level = parseInt(h.tagName[1]);
      const link = document.createElement('div');
      link.className = 'cursor-pointer hover:text-indigo-400 transition-colors';
      link.style.paddingLeft = `${(level - 1) * 12}px`;
      link.textContent = h.textContent || '';
      link.addEventListener('click', () => {
        h.scrollIntoView({ behavior: 'smooth' });
        panel.classList.add('hidden');
      });
      panel.appendChild(link);
    });
  }
}

function handleCopy(): void {
  const text = currentReport || currentMarkdown;
  navigator.clipboard.writeText(text).then(() => {
    logger.info('FloatingWindow', 'Copied to clipboard');
  }).catch(() => {});
}

function handleExport(): void {
  const blob = new Blob([currentReport || currentMarkdown], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  chrome.downloads.download({
    url,
    filename: `${discussionTitle.replace(/[^a-zA-Z0-9\s_-]/g, '')}-report.md`,
    saveAs: true,
  }).then(() => URL.revokeObjectURL(url)).catch(() => {});
}

function makeDraggable(): void {
  const header = document.querySelector('header');
  if (!header) return;
  let isDragging = false;
  let startX = 0, startY = 0, origX = 0, origY = 0;

  header.addEventListener('mousedown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    isDragging = true;
    startX = e.clientX;
    startY = e.clientY;
    origX = window.screenX;
    origY = window.screenY;
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    window.moveTo(origX + dx, origY + dy);
  });

  document.addEventListener('mouseup', () => {
    isDragging = false;
  });
}
