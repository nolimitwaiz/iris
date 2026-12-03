const OPEN = '<think>';
const CLOSE = '</think>';

/** Longest suffix of `s` that is a proper prefix of `tag`. */
function partialTagSuffix(s: string, tag: string): number {
  const max = Math.min(s.length, tag.length - 1);
  for (let n = max; n > 0; n--) {
    if (s.slice(-n) === tag.slice(0, n)) return n;
  }
  return 0;
}

/**
 * Strips <think> reasoning out of a token stream.
 *
 * The model is instructed to log its emotional read inside <think> tags. The buffered
 * path removes those before the patient ever sees them; a naive token stream would
 * emit them character by character. This filter suppresses tag contents and holds back
 * any trailing fragment that might turn out to be the start of a tag.
 */
export class ThinkTagFilter {
  private buf = '';
  private inThink = false;

  /** Feed a delta; returns the text that is safe to send now (may be empty). */
  push(delta: string): string {
    this.buf += delta;
    let out = '';

    for (;;) {
      if (this.inThink) {
        const close = this.buf.indexOf(CLOSE);
        if (close === -1) {
          // Keep only what could still complete the closing tag.
          const keep = partialTagSuffix(this.buf, CLOSE);
          this.buf = keep ? this.buf.slice(-keep) : '';
          return out;
        }
        this.buf = this.buf.slice(close + CLOSE.length);
        this.inThink = false;
        continue;
      }

      const open = this.buf.indexOf(OPEN);
      if (open === -1) {
        const hold = partialTagSuffix(this.buf, OPEN);
        out += hold ? this.buf.slice(0, this.buf.length - hold) : this.buf;
        this.buf = hold ? this.buf.slice(-hold) : '';
        return out;
      }

      out += this.buf.slice(0, open);
      this.buf = this.buf.slice(open + OPEN.length);
      this.inThink = true;
    }
  }

  /** Emit anything held back. Content of an unclosed <think> is discarded. */
  flush(): string {
    if (this.inThink) {
      this.buf = '';
      return '';
    }
    const rest = this.buf;
    this.buf = '';
    return rest;
  }
}
