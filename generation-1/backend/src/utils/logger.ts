export function log(category: string, message: string, data?: Record<string, unknown>): void {
  const timestamp = new Date().toISOString();
  const entry = data ? `${timestamp} [${category}] ${message} ${JSON.stringify(data)}` : `${timestamp} [${category}] ${message}`;
  console.log(entry);
}

/**
 * For a value that came from a request. A newline inside it would let the caller forge a
 * second, fake log entry, so every line break becomes a space.
 */
export function oneLine(value: unknown): string {
  return String(value).replace(/[\r\n]+/g, ' ');
}
