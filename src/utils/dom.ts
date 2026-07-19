export function waitForElement(selector: string, timeout = 10000): Promise<Element | null> {
  return new Promise((resolve) => {
    const element = document.querySelector(selector);
    if (element) {
      resolve(element);
      return;
    }
    const observer = new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (el) {
        observer.disconnect();
        resolve(el);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => {
      observer.disconnect();
      resolve(null);
    }, timeout);
  });
}

export function waitForElements(selector: string, timeout = 10000): Promise<Element[]> {
  return new Promise((resolve) => {
    const elements = document.querySelectorAll(selector);
    if (elements.length > 0) {
      resolve(Array.from(elements));
      return;
    }
    const observer = new MutationObserver(() => {
      const els = document.querySelectorAll(selector);
      if (els.length > 0) {
        observer.disconnect();
        resolve(Array.from(els));
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => {
      observer.disconnect();
      resolve(Array.from(document.querySelectorAll(selector)));
    }, timeout);
  });
}

export function scrollIntoView(element: Element): void {
  element.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function isElementVisible(element: Element): boolean {
  const style = window.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

export function getElementText(element: Element, selector?: string): string {
  const el = selector ? element.querySelector(selector) : element;
  return el?.textContent?.trim() || '';
}

export function getElementHTML(element: Element, selector?: string): string {
  const el = selector ? element.querySelector(selector) : element;
  return el?.innerHTML?.trim() || '';
}

export function clickButton(element: Element): void {
  const btn = element as HTMLElement;
  btn.click();
}

export function getShadowRoot(element: Element): ShadowRoot | null {
  return element.shadowRoot || null;
}
