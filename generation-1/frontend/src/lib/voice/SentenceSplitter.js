const ABBREV = /\b(Dr|Mr|Mrs|Ms|Prof|Jr|Sr|St|etc|lbs|oz|ft|vs)$/i;
const BOUNDARY = /[.!?]+(?=\s)/g;

export class SentenceSplitter {
  constructor() {
    this.buffer = '';
  }

  /**
   * Feed a token delta; returns any sentences that are now complete and safe to speak.
   *
   * Used by the streaming voice path so TTS can start on the first sentence instead of
   * waiting for the whole response. Sentences of one or two words are held back and
   * merged into the next one so speech doesn't come out clipped.
   */
  pushStream(delta) {
    this.buffer += delta;
    const out = [];

    for (;;) {
      const cut = this.findBoundary(this.buffer);
      if (cut === -1) break;

      const sentence = this.buffer.slice(0, cut).trim();
      // Too short to speak on its own — wait for the next one to join it.
      if (sentence && sentence.split(/\s+/).length <= 2) break;

      this.buffer = this.buffer.slice(cut);
      if (sentence) out.push(sentence);
    }

    return out;
  }

  /** Emit whatever is left once the stream has ended. */
  flushStream() {
    const rest = this.buffer.trim();
    this.buffer = '';
    return rest ? this.split(rest) : [];
  }

  resetStream() {
    this.buffer = '';
  }

  /** Index just past the first real sentence boundary, or -1. */
  findBoundary(buf) {
    BOUNDARY.lastIndex = 0;
    let m;
    while ((m = BOUNDARY.exec(buf)) !== null) {
      const before = buf.slice(0, m.index);
      // Skip abbreviations ("Dr.") and numbers ("1.5", "up 4.") — matches split().
      if (ABBREV.test(before)) continue;
      if (/\d$/.test(before)) continue;
      return m.index + m[0].length;
    }
    return -1;
  }

  split(text) {
    if (!text) return [];

    const protected_text = text
      .replace(/\b(Dr|Mr|Mrs|Ms|Prof|Jr|Sr|St|etc|lbs|oz|ft|vs)\./gi, '$1<DOT>')
      .replace(/(\d)\./g, '$1<DOT>');

    const rawSentences = protected_text
      .split(/(?<=[.!?])\s+/)
      .map(s => s.replace(/<DOT>/g, '.').trim())
      .filter(s => s.length > 0);

    const merged = [];
    for (const sentence of rawSentences) {
      if (merged.length > 0 && sentence.split(/\s+/).length <= 3) {
        merged[merged.length - 1] += ' ' + sentence;
      } else {
        merged.push(sentence);
      }
    }

    if (merged.length === 1 && merged[0].split(/\s+/).length > 30) {
      return this.splitLongSentence(merged[0]);
    }

    return merged;
  }

  splitLongSentence(sentence) {
    const parts = sentence.split(/(?<=[,;—–])\s+/);
    const result = [];
    let current = '';

    for (const part of parts) {
      if (current && (current + ' ' + part).split(/\s+/).length > 20) {
        result.push(current.trim());
        current = part;
      } else {
        current = current ? current + ' ' + part : part;
      }
    }
    if (current) result.push(current.trim());
    return result;
  }
}
