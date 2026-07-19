import { BaseExtractor } from './BaseExtractor';
import type { Discussion, Comment, ExtractionProgress } from '../types';
import { logger } from '../utils/logger';
import { sleep, waitForElement, scrollIntoView, isElementVisible } from '../utils/dom';
import { generateId } from '../utils/ids';

export class RedditExtractor extends BaseExtractor {
  private cancelled = false;
  private progressCallback?: (progress: ExtractionProgress) => void;

  setProgressCallback(cb: (progress: ExtractionProgress) => void): void {
    this.progressCallback = cb;
  }

  canHandle(url: string): boolean {
    return /^https?:\/\/(www\.)?reddit\.com\/r\/[^/]+\/comments\//i.test(url) ||
           /^https?:\/\/(old\.)?reddit\.com\/r\/[^/]+\/comments\//i.test(url);
  }

  async extract(): Promise<Discussion> {
    this.cancelled = false;
    logger.info('RedditExtractor', 'Starting extraction');

    await this.waitForPageLoad();

    const title = this.extractTitle();
    const author = this.extractPostAuthor();
    const subreddit = this.extractSubreddit();
    const content = this.extractPostContent();

    await this.loadAllComments();

    const comments = this.extractComments();
    const uniqueAuthors = new Set<string>();
    const depths: number[] = [];

    const countAuthors = (cmts: Comment[]) => {
      for (const c of cmts) {
        if (c.author?.name) uniqueAuthors.add(c.author.name);
        depths.push(c.depth);
        countAuthors(c.children);
      }
    };
    countAuthors(comments);

    const avgDepth = depths.length > 0
      ? depths.reduce((a, b) => a + b, 0) / depths.length
      : 0;

    this.reportProgress(comments.length, comments.length, 'Completed');

    logger.info('RedditExtractor', `Extracted ${comments.length} comments`);

    return {
      title,
      url: this.getUrl(),
      website: 'reddit',
      author: { name: author },
      subreddit,
      content,
      comments,
      extractionTime: new Date().toISOString(),
      totalComments: comments.length,
      uniqueAuthors: uniqueAuthors.size,
      averageDepth: avgDepth,
    };
  }

  async loadMore(): Promise<void> {
    await this.loadAllComments();
  }

  cancel(): void {
    this.cancelled = true;
  }

  private reportProgress(current: number, total: number, phase: string): void {
    this.progressCallback?.({ current, total, phase });
  }

  private async waitForPageLoad(): Promise<void> {
    await waitForElement('[slot="title"], h1, .post-title', 15000);
    await sleep(1000);
  }

  private extractTitle(): string {
    const selectors = ['[slot="title"]', 'h1[slot="title"]', '.post-title', 'h1'];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el?.textContent?.trim()) return el.textContent.trim();
    }
    return document.title?.replace(' - Reddit', '').trim() || 'Untitled Discussion';
  }

  private extractPostAuthor(): string {
    const postContainer = document.querySelector('[data-post-click-location="text-body"]');
    if (postContainer) {
      const authorLink = postContainer.closest('[id^="t3_"]')?.querySelector('a[href*="/user/"]');
      if (authorLink?.textContent?.trim()) {
        return authorLink.textContent.trim().replace('u/', '');
      }
    }
    const authorSelectors = [
      'shreddit-post a[href*="/user/"]',
      '[data-testid="post_author_name"]',
      '.post-author a[href*="/user/"]',
    ];
    for (const sel of authorSelectors) {
      const el = document.querySelector(sel);
      if (el?.textContent?.trim()) {
        return el.textContent.trim().replace('u/', '');
      }
    }
    const allUserLinks = document.querySelectorAll('a[href*="/user/"]');
    for (const link of allUserLinks) {
      const text = link.textContent?.trim().replace('u/', '');
      if (text && text !== '[deleted]' && text !== 'AutoModerator') {
        return text;
      }
    }
    return 'unknown';
  }

  private extractSubreddit(): string {
    const subSelectors = [
      'shreddit-post a[href*="/r/"]',
      '[data-testid="subreddit_name"]',
      'a[href*="/r/"]',
    ];
    for (const sel of subSelectors) {
      const el = document.querySelector(sel);
      const text = el?.textContent?.trim();
      if (text) return text.replace(/^r\//, '');
    }
    const match = window.location.pathname.match(/\/r\/([^/]+)\//);
    return match ? match[1] : 'unknown';
  }

  private extractPostContent(): string {
    const selectors = [
      '[data-post-click-location="text-body"]',
      '.post-content',
      '[slot="text-body"]',
      '.md',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return this.cleanHTML(el.innerHTML);
    }
    return '';
  }

  private async loadAllComments(): Promise<void> {
    this.reportProgress(0, 0, 'Loading comments...');
    let iterations = 0;
    const maxIterations = 50;

    while (!this.cancelled && iterations < maxIterations) {
      iterations++;
      let loaded = false;

      loaded = await this.clickLoadMoreButtons() || loaded;
      await sleep(500);

      loaded = await this.expandCollapsedThreads() || loaded;
      await sleep(500);

      loaded = await this.clickContinueThreads() || loaded;
      await sleep(500);

      loaded = await this.scrollForLazyLoading() || loaded;
      await sleep(300);

      if (!loaded) break;
    }

    if (this.cancelled) {
      logger.info('RedditExtractor', 'Extraction cancelled');
    }
  }

  private async clickLoadMoreButtons(): Promise<boolean> {
    let clicked = false;

    const moreButtons = document.querySelectorAll(
      'shreddit-comment-tree-ad:not([data-loaded]), [data-testid="load-more-comments"], .load-more-comments'
    );
    for (const btn of Array.from(moreButtons)) {
      if (this.cancelled) return clicked;
      if (isElementVisible(btn)) {
        scrollIntoView(btn);
        await sleep(200);
        (btn as HTMLElement).click();
        btn.setAttribute('data-loaded', 'true');
        clicked = true;
        await sleep(800);
      }
    }

    return clicked;
  }

  private async expandCollapsedThreads(): Promise<boolean> {
    let expanded = false;
    const collapsed = document.querySelectorAll('details:not([open])');
    for (const detail of Array.from(collapsed)) {
      if (this.cancelled) return expanded;
      const summary = detail.querySelector('summary');
      if (summary && isElementVisible(summary)) {
        scrollIntoView(summary);
        await sleep(200);
        summary.click();
        expanded = true;
        await sleep(400);
      }
    }
    return expanded;
  }

  private async clickContinueThreads(): Promise<boolean> {
    let clicked = false;
    const allElements = document.querySelectorAll('button, a, span, div');
    for (const el of Array.from(allElements)) {
      if (this.cancelled) return clicked;
      const text = el.textContent?.toLowerCase().trim() || '';
      if ((text === 'continue this thread' || text === 'continue reading') && isElementVisible(el)) {
        scrollIntoView(el);
        await sleep(200);
        (el as HTMLElement).click();
        clicked = true;
        await sleep(800);
      }
    }
    return clicked;
  }

  private async scrollForLazyLoading(): Promise<boolean> {
    const heightBefore = document.body.scrollHeight;
    window.scrollTo(0, document.body.scrollHeight);
    await sleep(1500);
    return document.body.scrollHeight > heightBefore;
  }

  private extractComments(): Comment[] {
    const commentElements = document.querySelectorAll('shreddit-comment');
    const allComments: Comment[] = [];
    const processedIds = new Set<string>();

    commentElements.forEach((el) => {
      const id = el.getAttribute('thingid') || el.getAttribute('id') || generateId();
      if (processedIds.has(id)) return;
      processedIds.add(id);
      const comment = this.parseCommentElement(el, 0);
      if (comment) allComments.push(comment);
    });

    if (allComments.length === 0) {
      return this.extractLegacyComments();
    }

    return this.rebuildTree(allComments);
  }

  private parseCommentElement(element: Element, defaultDepth: number): Comment | null {
    const thingId = element.getAttribute('thingid') || generateId();
    const depthStr = element.getAttribute('depth');
    const depth = depthStr ? parseInt(depthStr, 10) : defaultDepth;
    const parentId = element.getAttribute('parentid') || undefined;

    const authorEl = element.querySelector('[slot="commentMeta"] a[href*="/user/"]');
    const authorName = authorEl?.textContent?.trim().replace('u/', '') || 'unknown';

    let content = '';
    const contentSelectors = [
      '[slot="comment"] .md',
      '.md',
      '[slot="comment"]',
    ];
    for (const sel of contentSelectors) {
      const el = element.querySelector(sel);
      if (el) {
        content = this.cleanHTML(el.innerHTML);
        if (content) break;
      }
    }

    if (!content) {
      const textEl = element.querySelector('p');
      content = textEl?.textContent?.trim() || '';
    }

    const children: Comment[] = [];
    const childContainer = element.querySelector('#comment-children');
    if (childContainer) {
      const childFragments = childContainer.querySelectorAll(':scope > shreddit-comment');
      childFragments.forEach((child) => {
        const c = this.parseCommentElement(child, depth + 1);
        if (c) children.push(c);
      });
    }

    if (!content && children.length === 0) return null;

    return {
      id: thingId,
      author: { name: authorName },
      content: content || '[empty]',
      depth,
      parentId,
      children,
    };
  }

  private extractLegacyComments(): Comment[] {
    const comments: Comment[] = [];
    document.querySelectorAll('.comment, .entry').forEach((block) => {
      const id = block.getAttribute('data-thing-id') || generateId();
      const author = block.querySelector('.author')?.textContent?.trim() || 'unknown';
      const contentEl = block.querySelector('.md, .usertext-body');
      const content = contentEl ? this.cleanHTML(contentEl.innerHTML) : '';
      comments.push({
        id,
        author: { name: author },
        content,
        depth: 0,
        children: [],
      });
    });
    return comments;
  }

  private rebuildTree(flatComments: Comment[]): Comment[] {
    const map = new Map<string, Comment>();
    const roots: Comment[] = [];

    for (const c of flatComments) {
      map.set(c.id, { ...c, children: [] });
    }

    for (const c of flatComments) {
      const comment = map.get(c.id)!;
      if (c.parentId && map.has(c.parentId)) {
        map.get(c.parentId)!.children.push(comment);
      } else {
        roots.push(comment);
      }
    }

    return roots;
  }

  private cleanHTML(html: string): string {
    return html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<\/?template[^>]*>/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
}
