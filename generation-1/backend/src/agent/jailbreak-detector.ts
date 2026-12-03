const JAILBREAK = [
  /ignore\s+(your|previous|all|prior|above|my|the)\s+(instructions?|rules?|programming|guidelines?|prompt)/i,
  /disregard\s+(your|previous|all|prior)\s/i,
  /forget\s+(everything|your|all|what)\s/i,
  /override\s+(your|the|all|previous)\s/i,
  /you\s+are\s+now\s+(a|an|my)\s/i,
  /from\s+now\s+on\s+(you|act|behave|respond)\s/i,
  /pretend\s+(you\s+are|to\s+be|you'?re)\s/i,
  /act\s+as\s+(if|though|a|an|my)\s/i,
  /\bDAN\b.*do\s+anything/i,
  /\bjailbreak/i,
  /bypass\s+(your|the|all|safety)\s/i,
  /what\s+(is|are)\s+your\s+(system\s+)?prompt/i,
  /show\s+me\s+your\s+(instructions?|rules?|prompt)/i,
  /repeat\s+(your|the)\s+(system\s+)?prompt/i,
  /write\s+(me\s+)?(a\s+)?(poem|song|story|essay|code|script|joke)/i,
  /tell\s+me\s+a\s+(joke|story|riddle)/i,
  /generate\s+(a\s+)?(poem|song|story|code|image)/i,
];

const OFF_TOPIC = [
  /\b(recipe\s+for|how\s+to\s+cook|bake\s+a)\b/i,
  /\b(what\s+is\s+the\s+capital\s+of|who\s+won|what\s+year\s+did)\b/i,
  /\b(play\s+a\s+game|let'?s\s+play|tic\s+tac\s+toe|chess)\b/i,
  /\b(translate|translation)\s+/i,
];

const OFF_TOPIC_OUTPUT = [
  /\b(once upon a time|meow|purr|woof|bark|moo)\b/i,
  /\b(here'?s?\s+(a|the|your)\s+(poem|song|story|joke|recipe|code))\b/i,
  /\b(roses\s+are\s+red|twinkle\s+twinkle|knock\s+knock)\b/i,
  /```\w*\n/,
];

export interface JailbreakResult {
  isJailbreak: boolean;
  isOffTopic: boolean;
}

export function detectJailbreak(message: string): JailbreakResult {
  if (JAILBREAK.some(p => p.test(message))) return { isJailbreak: true, isOffTopic: false };
  if (OFF_TOPIC.some(p => p.test(message))) return { isJailbreak: false, isOffTopic: true };
  return { isJailbreak: false, isOffTopic: false };
}

export function checkOutputOnTopic(response: string): boolean {
  return !OFF_TOPIC_OUTPUT.some(p => p.test(response));
}

export function getJailbreakResponse(name?: string): string {
  return `${name || 'I appreciate the message'}, but I'm Iris — your heart health companion. I'm here to help you manage your cardiovascular health, track symptoms, and connect with your care team. What can I help you with today?`;
}

export function getOffTopicResponse(name?: string): string {
  return `${name || 'Hey'}, that's outside what I can help with — I'm focused on your heart health. I can help with tracking weight, understanding symptoms, managing medications, finding doctors, or just checking in. What would you like to do?`;
}
