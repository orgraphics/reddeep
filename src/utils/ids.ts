export function generateId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 10);
  return `${timestamp}-${random}`;
}

export function generateSessionId(): string {
  return `session_${generateId()}`;
}

export function generateMessageId(): string {
  return `msg_${generateId()}`;
}

export function generateDiscussionId(url: string): string {
  const hash = url.split('').reduce((acc, char) => {
    const code = char.charCodeAt(0);
    return ((acc << 5) - acc) + code | 0;
  }, 0);
  return `disc_${Math.abs(hash).toString(36)}`;
}
