export function log(category: string, message: string, data?: Record<string, unknown>): void {
  const timestamp = new Date().toISOString();
  const entry = data ? `${timestamp} [${category}] ${message} ${JSON.stringify(data)}` : `${timestamp} [${category}] ${message}`;
  console.log(entry);
}
