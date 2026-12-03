export class RateLimiter {
  private requestTimestamps: number[] = [];
  private dailyCount = 0;
  private dailyResetTime: number;
  private readonly maxRPM: number;
  private readonly maxRPD: number;

  constructor(maxRPM = 10, maxRPD = 1500) {
    this.maxRPM = maxRPM;
    this.maxRPD = maxRPD;
    this.dailyResetTime = this.getNextMidnight();
  }

  private getNextMidnight(): number {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    return midnight.getTime();
  }

  async waitForSlot(): Promise<void> {
    // Reset daily counter at midnight
    if (Date.now() > this.dailyResetTime) {
      this.dailyCount = 0;
      this.dailyResetTime = this.getNextMidnight();
    }

    if (this.dailyCount >= this.maxRPD) {
      throw new Error('Daily API rate limit reached. Try again tomorrow.');
    }

    // Clean timestamps older than 1 minute
    const oneMinuteAgo = Date.now() - 60_000;
    this.requestTimestamps = this.requestTimestamps.filter(t => t > oneMinuteAgo);

    // Wait if at RPM limit
    while (this.requestTimestamps.length >= this.maxRPM) {
      const oldestInWindow = this.requestTimestamps[0]!;
      const waitMs = oldestInWindow + 60_000 - Date.now() + 100;
      if (waitMs > 0) await new Promise(r => setTimeout(r, waitMs));
      this.requestTimestamps = this.requestTimestamps.filter(t => t > Date.now() - 60_000);
    }

    this.requestTimestamps.push(Date.now());
    this.dailyCount++;
  }

  getUsage() {
    const oneMinuteAgo = Date.now() - 60_000;
    const recentRequests = this.requestTimestamps.filter(t => t > oneMinuteAgo).length;
    return { rpm: recentRequests, rpd: this.dailyCount, maxRPM: this.maxRPM, maxRPD: this.maxRPD };
  }
}
