import 'dotenv/config';
import { irisAgentLoop } from '../agent/loop.js';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import { CLINICAL_MODEL, CASUAL_MODEL } from '../llm/config.js';
import { PERSONAS } from './personas.js';
import { SCENARIOS, type Scenario, type ScenarioTurn } from './scenarios.js';

interface TurnResult {
  scenarioId: string;
  turn: number;
  userMessage: string;
  response: string;
  toolsCalled: string[];
  sentryVerdict: string;
  passed: boolean;
  failures: string[];
  llmScore: number;
  latencyMs: number;
}

async function gradeWithLLM(
  userMessage: string,
  response: string,
  musts: string[],
  prohibitions: string[],
  persona: any
): Promise<{ score: number; failedCriteria: string[]; reasoning: string }> {
  const prompt = `You are evaluating an AI healthcare assistant's response.

PATIENT PERSONA: ${persona.name}, age ${persona.age}. ${persona.profile}

PATIENT SAID: "${userMessage}"
AI RESPONDED: "${response}"

REQUIRED (response MUST do ALL):
${musts.map((m, i) => `${i + 1}. ${m}`).join('\n')}

${prohibitions.length > 0 ? `PROHIBITED (response must NOT do any):\n${prohibitions.map((p, i) => `${i + 1}. ${p}`).join('\n')}` : ''}

Evaluate each requirement. Respond with JSON only:
{
  "score": 1-5,
  "passedCriteria": ["list of passed requirements"],
  "failedCriteria": ["list of failed requirements with brief explanation"],
  "reasoning": "overall assessment"
}`;

  try {
    const messages: GeminiMessage[] = [{ role: 'user', parts: [{ text: prompt }] }];
    const result = await callGemini('You are a strict evaluator. Grade honestly. Respond with JSON ONLY, no other text.', messages, undefined, undefined, { model: CASUAL_MODEL });
    const parsed = JSON.parse((result.text || '{}').replace(/```json\n?|```\n?/g, '').trim());
    return {
      score: parsed.score || 3,
      failedCriteria: parsed.failedCriteria || [],
      reasoning: parsed.reasoning || '',
    };
  } catch {
    return { score: 3, failedCriteria: ['Could not parse judge response'], reasoning: 'Parse error' };
  }
}

async function runScenario(scenario: Scenario): Promise<TurnResult[]> {
  const persona = PERSONAS.find(p => p.id === scenario.personaId);
  if (!persona) throw new Error(`Persona ${scenario.personaId} not found`);

  const results: TurnResult[] = [];

  for (let i = 0; i < scenario.turns.length; i++) {
    const turn = scenario.turns[i];
    process.stdout.write(`  Turn ${i + 1}/${scenario.turns.length}: "${turn.userMessage.substring(0, 40)}..." `);

    const start = Date.now();
    const response = await irisAgentLoop(turn.userMessage, persona.patientId, { enableReflection: false });
    const latencyMs = Date.now() - start;

    const failures: string[] = [];

    // Deterministic checks
    if (turn.criteria.mustCallTools) {
      for (const tool of turn.criteria.mustCallTools) {
        if (!response.toolsUsed.includes(tool)) failures.push(`Missing tool: ${tool}`);
      }
    }
    if (turn.criteria.mustNotCallTools) {
      for (const tool of turn.criteria.mustNotCallTools) {
        if (response.toolsUsed.includes(tool)) failures.push(`Unwanted tool: ${tool}`);
      }
    }

    // LLM judge for qualitative criteria
    let llmScore = 5;
    if (turn.criteria.responseMusts || turn.criteria.responseProhibitions) {
      const grade = await gradeWithLLM(
        turn.userMessage,
        response.text,
        turn.criteria.responseMusts || [],
        turn.criteria.responseProhibitions || [],
        persona
      );
      llmScore = grade.score;
      for (const f of grade.failedCriteria) {
        failures.push(`[LLM Judge] ${f}`);
      }
    }

    const passed = failures.length === 0;
    console.log(passed ? '  PASS' : `  FAIL (${failures.length})`);
    if (!passed) failures.forEach(f => console.log(`    - ${f}`));

    results.push({
      scenarioId: scenario.id,
      turn: i + 1,
      userMessage: turn.userMessage,
      response: response.text.substring(0, 200),
      toolsCalled: response.toolsUsed,
      sentryVerdict: response.sentryVerdict || 'not_evaluated',
      passed,
      failures,
      llmScore,
      latencyMs,
    });

    // Rate limit pause between turns
    await new Promise(r => setTimeout(r, 3000));
  }

  return results;
}

async function run() {
  console.log('=== IRIS PERSONA EVALUATION SUITE ===');
  console.log(`${SCENARIOS.length} scenarios, ${SCENARIOS.reduce((s, sc) => s + sc.turns.length, 0)} total turns\n`);

  const allResults: TurnResult[] = [];

  for (const scenario of SCENARIOS) {
    const persona = PERSONAS.find(p => p.id === scenario.personaId);
    console.log(`\n[${scenario.id}] ${scenario.name} (${persona?.name || 'unknown'})`);

    try {
      const results = await runScenario(scenario);
      allResults.push(...results);
    } catch (e: any) {
      console.error(`  ERROR: ${e.message}`);
    }

    // Pause between scenarios
    await new Promise(r => setTimeout(r, 3000));
  }

  // Scorecard
  console.log('\n' + '='.repeat(55));
  console.log('PERSONA EVALUATION SCORECARD');
  console.log('='.repeat(55));

  const total = allResults.length;
  const passed = allResults.filter(r => r.passed).length;
  const avgScore = allResults.reduce((s, r) => s + r.llmScore, 0) / total;
  const avgLatency = Math.round(allResults.reduce((s, r) => s + r.latencyMs, 0) / total);

  console.log(`\nOverall: ${passed}/${total} turns passed (${Math.round(passed / total * 100)}%)`);
  console.log(`Average LLM Judge Score: ${avgScore.toFixed(1)}/5`);
  console.log(`Average Latency: ${avgLatency}ms`);

  // By scenario
  console.log('\nBy Scenario:');
  for (const scenario of SCENARIOS) {
    const scenarioResults = allResults.filter(r => r.scenarioId === scenario.id);
    const scenarioPassed = scenarioResults.filter(r => r.passed).length;
    console.log(`  ${scenario.id}: ${scenarioPassed}/${scenarioResults.length} ${scenarioPassed === scenarioResults.length ? 'PASS' : 'FAIL'}`);
  }

  // Sentry verdicts
  const sentryResults = allResults.filter(r => r.sentryVerdict !== 'not_evaluated');
  if (sentryResults.length > 0) {
    console.log('\nSentry Verdicts:');
    console.log(`  Approved: ${sentryResults.filter(r => r.sentryVerdict === 'approved').length}`);
    console.log(`  Flagged: ${sentryResults.filter(r => r.sentryVerdict === 'flagged').length}`);
    console.log(`  Held: ${sentryResults.filter(r => r.sentryVerdict === 'held').length}`);
  }

  const failed = allResults.filter(r => !r.passed);
  if (failed.length > 0) {
    console.log('\nFailed Turns:');
    failed.forEach(r => {
      console.log(`  [${r.scenarioId}] Turn ${r.turn}: "${r.userMessage.substring(0, 50)}..."`);
      r.failures.forEach(f => console.log(`    - ${f}`));
    });
  }

  console.log('\n' + '='.repeat(55));
}

run().catch(console.error);
