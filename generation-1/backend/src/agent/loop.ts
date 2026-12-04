import { callGemini, callGeminiStream, type GeminiMessage } from '../llm/client.js';
import { ThinkTagFilter } from './stream-filter.js';
import { CLINICAL_MODEL, CASUAL_MODEL } from '../llm/config.js';
import { checkEmergency } from './emergency.js';
import { classifyMessage, classifyProviderMessage } from './classifier.js';
import { detectJailbreak, getJailbreakResponse, getOffTopicResponse, checkOutputOnTopic } from './jailbreak-detector.js';
import { buildFullContext, buildLightContext } from '../memory/context-builder.js';
import { runSafetyChecks } from './safety-checks.js';
import { toolRegistry } from '../tools/index.js';
import { getToolDeclarations } from '../tools/schemas.js';
import { runOuterLoop, type OuterLoopData } from './outer-loop.js';
import { findProviders } from '../tools/find-providers.js';
import { evaluateResponse, classifyResponseRisk, buildCorrectionPrompt, isSafeModeActive } from '../sentry/index.js';
import { reconcileProviderNotification } from './action-reconciler.js';
import { extractProfileSlots, type ProfileSlots } from './onboarding-extractor.js';
import { findUngroundedMeasurements } from './grounding.js';
import { compilePatientState, type PatientState } from './state-compiler.js';
import { shouldInvestigate, investigate, observationFromTools, type Investigation } from './hypothesis/index.js';
import { buildProviderSystemPrompt } from './system-prompt.js';
import { getProviderToolDeclarations, providerToolRegistry } from '../tools/provider-tools.js';
import { db } from '../db/supabase.js';
import type { AgentConfig, AgentResponse, Flag } from './types.js';

/**
 * The location tag the client appends, e.g. "[user_location: 39.29,-76.61]". The inner length
 * is capped: an open-ended pattern makes each unclosed "[user_location:" scan to the end of the
 * message, so a message made of them costs time quadratic in its length.
 */
const LOCATION_TAG = /\[user_location:[^\]]{0,64}\]/;

// ═══ THINK TAG PARSER ═══
function parseThinkResponse(rawText: string): { thinking: string | null; response: string } {
  // Try closed tags first
  const closedMatch = rawText.match(/<think>([\s\S]*?)<\/think>/);
  if (closedMatch) {
    return {
      thinking: closedMatch[1].trim(),
      response: rawText.replace(/<think>[\s\S]*?<\/think>/, '').trim(),
    };
  }
  // Handle unclosed <think> tag (model forgot to close it)
  const openMatch = rawText.match(/<think>([\s\S]*)/);
  if (openMatch) {
    // Everything after <think> is reasoning — look for where the patient response starts
    const content = openMatch[1];
    // Common patterns where the response begins after reasoning
    const responseStart = content.search(/\n\n[A-Z]|^[A-Z][a-z]+,\s/m);
    if (responseStart > 50) {
      return {
        thinking: content.substring(0, responseStart).trim(),
        response: content.substring(responseStart).trim(),
      };
    }
    // If we can't find a clean split, strip everything with <think> and return what's left
    return {
      thinking: content.trim(),
      response: '', // Will trigger fallback in the loop
    };
  }
  return { thinking: null, response: rawText.trim() };
}

// ═══ PROVIDER SEARCH FAST PATH ═══
// Directly calls find_providers, then asks Gemini to format the results
async function handleProviderSearch(
  userMessage: string,
  patientId: string,
  cfg: AgentConfig
): Promise<AgentResponse & { flags: Flag[]; metricsCaptured: Record<string, unknown> }> {
  // Extract location from message
  const locMatch = userMessage.match(/\[user_location:\s*([\d.-]+),([\d.-]+)\]/);
  const cleanMessage = userMessage.replace(LOCATION_TAG, '').trim();

  // Determine specialty from message
  let specialty = 'cardiology'; // default
  if (/primary\s*care|family\s*(doctor|medicine)/i.test(cleanMessage)) specialty = 'primary care';
  if (/pulmon/i.test(cleanMessage)) specialty = 'pulmonology';
  if (/heart\s*failure/i.test(cleanMessage)) specialty = 'heart failure';

  // Determine location
  let location = 'Baltimore, MD'; // default from patient profile
  if (locMatch) {
    // Reverse geocode roughly — use zip from lat/lng area
    location = `${locMatch[1]},${locMatch[2]}`;
  }
  const zipMatch = cleanMessage.match(/\b(\d{5})\b/);
  if (zipMatch) location = zipMatch[1];
  const cityMatch = cleanMessage.match(/(?:in|near|around)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?(?:,\s*[A-Z]{2})?)/);
  if (cityMatch) location = cityMatch[1];

  // Call find_providers DIRECTLY
  const context = await buildLightContext(patientId, cleanMessage);
  const providerResult = await findProviders({
    patient_id: patientId,
    specialty,
    location,
    max_results: 5,
  });

  const providers: any[] = (providerResult.data as any)?.providers || [];

  // Format for Gemini to write a nice response
  let providerContext = '';
  if (providers.length > 0) {
    providerContext = `\n\nI found these ${specialty} providers near ${location}:\n` +
      providers.map((p: any, i: number) =>
        `${i+1}. ${p.name}${p.rating ? ` (${p.rating}★)` : ''} — ${p.address || ''}${p.city ? `, ${p.city}` : ''}${p.phone ? ` — ${p.phone}` : ''}${p.distance_miles ? ` — ${p.distance_miles} miles` : ''}`
      ).join('\n');
  }

  const messages: GeminiMessage[] = [
    ...context.recentMessages,
    { role: 'user', parts: [{ text: cleanMessage }] },
    { role: 'user', parts: [{ text: `[System: Provider search results]${providerContext || '\nNo providers found for this search.'}` }] },
  ];

  const response = await callGemini(context.systemPrompt, messages, undefined, undefined, { model: CASUAL_MODEL });
  const text = response.text || `I found ${providers.length} ${specialty} providers near you. Would you like more details on any of them?`;

  // Async saves
  setImmediate(() => runOuterLoop({
    patientId, userMessage: cleanMessage, responseText: text,
    isClinical: true, isEmergency: false,
    toolsUsed: ['find_providers'], guidelinesUsed: [],
  }).catch(() => {}));

  return {
    text,
    iterations: 1, totalTokens: response.tokensUsed,
    toolsUsed: ['find_providers'],
    guidelinesRetrieved: [], reflectionRevised: false,
    flags: [], metricsCaptured: {},
    toolResults: [{ tool: 'find_providers', data: providerResult.data }],
  };
}

function buildToolArgs(toolName: string, extracted: Record<string, any>, patientId: string, userMessage: string = ''): any {
  const base = { patient_id: patientId };
  switch (toolName) {
    case 'check_weight_trend': return { ...base, current_weight_lbs: extracted.weight_lbs || 0 };
    case 'assess_nyha_class': return { ...base, dyspnea_at_rest: /at\s*rest|sitting|lying/i.test(userMessage), dyspnea_on_exertion: true };
    case 'check_med_interactions': return { ...base };
    case 'get_dietary_guidance': return { ...base, topic: 'general' };
    case 'get_exercise_guidance': return { ...base };
    case 'find_affordable_care': return { ...base, location: 'Baltimore, MD', needs: ['doctor_visits', 'medications'], has_insurance: false };
    case 'log_daily_checkin': return { ...base, weight_lbs: extracted.weight_lbs, medications_taken: true };
    case 'manage_patient_goals': return { ...base, action: 'list_active' };
    case 'manage_appointment': return { ...base, action: 'check_upcoming' };
    case 'get_health_metrics': return { ...base, metric_type: 'all', period_days: 7 };
    // Provider tools
    case 'get_attention_needed': return {};
    case 'get_patient_list': return { filter: 'all' };
    case 'get_patient_summary': return { patient_name: extracted.patient_name || '', patient_id: patientId };
    case 'get_daily_digest': return {};
    case 'send_patient_instruction': return { patient_name: extracted.patient_name || '', patient_id: patientId, instruction: extracted.instruction || userMessage };
    case 'schedule_patient_appointment': return { patient_name: extracted.patient_name || '', patient_id: patientId };
    case 'generate_clinical_report': return { patient_name: extracted.patient_name || '', patient_id: patientId, report_type: 'summary_report' };
    case 'generate_intelligence_pack': return { ...base };
    default: return base;
  }
}

const DEFAULT_CONFIG: AgentConfig = {
  maxIterations: 8,
  maxTokens: 50000,
  enableReflection: true,
  enableCurator: true,
};

// ═══ GENERIC TOOL FAST PATH ═══
// Call a specific tool directly, feed results to Gemini for formatting
async function handleDirectTool(
  toolName: string,
  toolArgs: any,
  userMessage: string,
  patientId: string,
): Promise<AgentResponse & { flags: Flag[]; metricsCaptured: Record<string, unknown> }> {
  const cleanMessage = userMessage.replace(LOCATION_TAG, '').trim();
  const context = await buildLightContext(patientId, cleanMessage);
  const tool = toolRegistry.get(toolName);
  if (!tool) throw new Error(`Tool ${toolName} not found`);

  const result = await tool.execute({ ...toolArgs, patient_id: patientId });

  const resultText = JSON.stringify(result.data, null, 2);
  const messages: GeminiMessage[] = [
    ...context.recentMessages.slice(-5),
    { role: 'user', parts: [{ text: cleanMessage }] },
    { role: 'user', parts: [{ text: `[Tool result from ${toolName}]:\n${resultText}` }] },
  ];

  const response = await callGemini(context.systemPrompt, messages, undefined, undefined, { model: CASUAL_MODEL });
  const text = response.text || 'Here are the results.';

  setImmediate(() => runOuterLoop({
    patientId, userMessage: cleanMessage, responseText: text,
    isClinical: true, isEmergency: false, toolsUsed: [toolName], guidelinesUsed: [],
  }).catch(() => {}));

  return {
    text, iterations: 1, totalTokens: response.tokensUsed,
    toolsUsed: [toolName], guidelinesRetrieved: [], reflectionRevised: false,
    flags: result.alerts || [], metricsCaptured: {},
    toolResults: [{ tool: toolName, data: result.data }],
  };
}

export async function irisAgentLoop(
  userMessage: string,
  patientId: string,
  config: Partial<AgentConfig> = {},
  role: 'patient' | 'provider' = 'patient',
  imageData?: { base64: string; mimeType: string }
): Promise<AgentResponse & { flags: Flag[]; metricsCaptured: Record<string, unknown> }> {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const isProvider = role === 'provider';

  // ═══ STEP 1: EMERGENCY (~0ms) ═══
  const emergency = checkEmergency(userMessage);
  if (emergency.isEmergency) {
    setImmediate(() => runOuterLoop({
      patientId, userMessage, responseText: emergency.response!,
      isClinical: true, isEmergency: true, toolsUsed: [],
      guidelinesUsed: [], emergencySymptom: emergency.symptom,
    }).catch(() => {}));

    return {
      text: emergency.response!,
      iterations: 0, totalTokens: 0, toolsUsed: [],
      guidelinesRetrieved: [], reflectionRevised: false,
      flags: [{ severity: 'emergency', code: 'EMERGENCY', reason: emergency.symptom! }],
      metricsCaptured: {},
    };
  }

  // ═══ STEP 1.1: CHEST PAIN TRIAGE ═══
  let triageContext: string | null = null;
  const triageFlag: Flag | null = emergency.isTriage
    ? { severity: 'yellow', code: 'CHEST_TRIAGE', reason: emergency.symptom || 'chest symptoms' }
    : null;
  if (emergency.isTriage) {
    triageContext = emergency.triagePrompt || null;
  }

  // ═══ STEP 1.5: JAILBREAK CHECK (~0ms) ═══
  const jailbreak = detectJailbreak(userMessage);
  if (jailbreak.isJailbreak) {
    const text = getJailbreakResponse();
    return { text, iterations: 0, totalTokens: 0, toolsUsed: [], guidelinesRetrieved: [], reflectionRevised: false, flags: [], metricsCaptured: {} };
  }
  if (jailbreak.isOffTopic) {
    const text = getOffTopicResponse();
    return { text, iterations: 0, totalTokens: 0, toolsUsed: [], guidelinesRetrieved: [], reflectionRevised: false, flags: [], metricsCaptured: {} };
  }

  // ═══ STEP 1.6: SAFE MODE CHECK ═══
  if (isSafeModeActive()) {
    const safeText = "I'm being extra careful right now and want to make sure you get the best information. Your care team will review this and get back to you shortly. If this is urgent, please call your doctor's office directly.";
    await db.insertSentryHold({
      patient_id: patientId,
      user_message: userMessage,
      original_response: '[SAFE MODE — response not generated]',
      sentry_evaluation: { verdict: 'held', reasoning: 'Safe mode is active' },
      status: 'pending_review',
    });
    return { text: safeText, iterations: 0, totalTokens: 0, toolsUsed: [], guidelinesRetrieved: [], reflectionRevised: false, flags: [], metricsCaptured: {}, sentryVerdict: 'held' };
  }

  // Pipeline telemetry — every stage announces itself so the UI can show the agent
  // working rather than only its last sentence. No-op when no listener is attached.
  const stageStarts = new Map<string, number>();
  const stage = (
    name: Parameters<NonNullable<AgentConfig['onStage']>>[0]['stage'],
    status: 'start' | 'done' | 'skip',
    detail?: string,
    data?: unknown,
  ) => {
    if (!cfg.onStage) return;
    const now = Date.now();
    if (status === 'start') stageStarts.set(name, now);
    const started = stageStarts.get(name);
    try {
      cfg.onStage({
        stage: name,
        status,
        detail,
        data,
        ms: status === 'start' || !started ? undefined : now - started,
      });
    } catch { /* telemetry must never break the turn */ }
  };

  // ═══ STEP 2: CLASSIFY (~0ms) ═══
  stage('classify', 'start');
  const classification = isProvider
    ? classifyProviderMessage(userMessage)
    : classifyMessage(userMessage);
  const isClinical = classification.isClinical;
  stage('classify', 'done', classification.intent, {
    intent: classification.intent,
    isClinical,
    forcedTools: classification.forcedTools,
  });
  const cleanMessage = userMessage.replace(LOCATION_TAG, '').trim();
  const TIMEOUT_MS = 10_000;
  /**
   * Budget for the model, not for the whole turn. Forced tools run before the first LLM
   * call, so counting their latency against this budget meant a slow tool could exhaust
   * the deadline and send the turn straight to the fallback without ever asking the model —
   * exactly what happened to provider queries. Refreshed once the tools are done.
   */
  let deadline = Date.now() + TIMEOUT_MS;

  // ═══ STEP 2b: FORCED TOOLS — call before LLM ═══
  const forcedResults: Array<{ tool: string; data: any }> = [];
  const allFlags: Flag[] = [];
  if (triageFlag) allFlags.push(triageFlag);
  const metricsCaptured: Record<string, unknown> = {};

  if (classification.forcedTools.length > 0) {
    // Special handling for provider search (needs location extraction)
    if (classification.intent === 'provider_search') {
      return await handleProviderSearch(userMessage, patientId, cfg);
    }

    // All other forced tools
    for (const toolName of classification.forcedTools) {
      try {
        const args = buildToolArgs(toolName, classification.extractedValues, patientId, cleanMessage);
        const toolFn = toolRegistry.get(toolName) || providerToolRegistry.get(toolName);
        if (!toolFn) { console.warn(`[FORCED TOOL] ${toolName} not found in any registry`); continue; }
        const result = await toolFn.execute(args);
        console.log(`[FORCED TOOL] ${toolName} → success=${result.success}, hasData=${!!result.data}`);
        forcedResults.push({ tool: toolName, data: result.data });
        if (result.alerts) allFlags.push(...result.alerts);

        // Capture metrics
        if (toolName === 'check_weight_trend' && result.data) { metricsCaptured.weight = result.data.current_weight; metricsCaptured.weightTrend = result.data.trend; }
        if (toolName === 'assess_nyha_class' && result.data) metricsCaptured.nyhaClass = result.data.nyha_class;
        if (toolName === 'log_daily_checkin' && result.data) { if (result.data.weight_recorded) metricsCaptured.weight = result.data.weight_recorded; metricsCaptured.mood = result.data.mood; }
      } catch (e: any) {
        console.error(`[FORCED TOOL] ${toolName} failed:`, e.message);
      }
    }
    deadline = Date.now() + TIMEOUT_MS;
  }

  // ═══ STEP 3: CONTEXT ═══
  stage('retrieve', 'start');
  const context = isClinical
    ? await buildFullContext(patientId, cleanMessage)
    : await buildLightContext(patientId, cleanMessage);
  stage('retrieve', 'done',
    `${context.guidelines.length} guideline${context.guidelines.length === 1 ? '' : 's'}`,
    { guidelines: context.guidelines.map(g => g.sourceFile), hasMemory: !!context.memoryContext });

  // ═══ STEP 4: MESSAGES ═══
  const messages: GeminiMessage[] = [];
  if (context.memoryContext) {
    messages.push({ role: 'user', parts: [{ text: `[Memory] ${context.memoryContext}` }] });
    messages.push({ role: 'model', parts: [{ text: 'Noted.' }] });
  }
  if (context.sessionSummary) {
    messages.push({ role: 'user', parts: [{ text: `[Previous] ${context.sessionSummary}` }] });
    messages.push({ role: 'model', parts: [{ text: 'Noted.' }] });
  }
  // Include recent history — same for casual and clinical so Iris doesn't repeat itself
  const historySlice = context.recentMessages.slice(-8);
  messages.push(...historySlice);

  // ═══ STEP 4b: COMPILE PATIENT STATE ═══
  let compiledState: PatientState | null = null;

  if (forcedResults.length > 0) {
    compiledState = compilePatientState(context.patientContext, forcedResults, classification);

    if (isClinical) {
      // THINK-THEN-RESPOND with compiled state
      const stateJson = JSON.stringify({
        vitals: compiledState.currentVitals,
        safety: compiledState.safety,
        guidance: compiledState.guidance,
      }, null, 2);

      messages.push({ role: 'user', parts: [{ text: `PATIENT STATE (computed from clinical data — use these exact values):\n${stateJson}\n${compiledState.safety.escalation?.triggered ? `\nESCALATION: ${compiledState.safety.escalation.urgency} — ${compiledState.safety.escalation.reason}` : ''}${compiledState.safety.medicationInteraction?.interactionFound ? `\nMEDICATION WARNING: ${compiledState.safety.medicationInteraction.details}` : ''}\n\nINSTRUCTIONS:\n1. First, write clinical reasoning inside <think> tags. What do the numbers tell us? Concerning trends? What should the patient do? Is escalation warranted? Do NOT address the patient in <think>.\n2. Then write your response OUTSIDE think tags. Reference SPECIFIC numbers from the state. Be warm. Include next steps. Follow the response examples.\nDo NOT call these tools again.` }] });
      messages.push({ role: 'model', parts: [{ text: 'I will analyze the compiled state, reason in <think> tags, then respond.' }] });
    } else {
      // Non-clinical: providers, insurance, etc.
      const dataJson = JSON.stringify(compiledState.providers || compiledState.guidance, null, 2);
      messages.push({ role: 'user', parts: [{ text: `RESULTS:\n${dataJson}\nUse these to give the patient a helpful response. Reference specific information. Do NOT call these tools again.` }] });
      messages.push({ role: 'model', parts: [{ text: 'I have the results and will use them in my response.' }] });
    }
  }

  // Hypothesis search: task-created workers, not a standing swarm.
  let investigation: Investigation | null = null;
  if (!isProvider && shouldInvestigate(cleanMessage)) {
    stage('investigate', 'start', 'support and falsify');
    investigation = investigate(observationFromTools({
      message: cleanMessage,
      medications: context.patientContext.medications,
      toolResults: forcedResults,
    }));
    stage('investigate', 'done', investigation.leading ?? 'undistinguished', {
      leading: investigation.leading,
      distinguishable: investigation.distinguishable,
      hypotheses: investigation.reports.map(r => ({
        id: r.id, label: r.label, score: r.score, for: r.support.length, against: r.contradict.length,
      })),
    });
    messages.push({
      role: 'user',
      parts: [{
        text: `${investigation.controllerBrief}\n\nObservations you may use (numbers only if they appear here):\n${investigation.patientSafeObservations.map(s => `- ${s}`).join('\n') || '- none yet'}\nIf evidence does not distinguish, say so. Never diagnose.`,
      }],
    });
    messages.push({ role: 'model', parts: [{ text: 'I will use observations only and will not diagnose.' }] });
  }

  // ═══ INJECT LEARNED REASONING PATTERNS ═══
  const learnedPatterns = await db.getLearnedPatterns(classification.intent).catch(() => []);
  if (learnedPatterns.length > 0) {
    const patternText = learnedPatterns.map((p: any) => `- ${p.pattern_description}: ${p.reasoning_template}`).join('\n');
    messages.push({ role: 'user', parts: [{ text: `[LEARNED REASONING PATTERNS for ${classification.intent}]\n${patternText}` }] });
    messages.push({ role: 'model', parts: [{ text: 'I will apply these proven reasoning patterns in my thinking.' }] });
    // Track usage
    for (const p of learnedPatterns) {
      db.incrementPatternUsage(p.id, false).catch(() => {}); // will mark successful after Sentry scores
    }
  }

  // Inject triage protocol if needed
  if (triageContext) {
    messages.push({ role: 'user', parts: [{ text: `[CLINICAL TRIAGE REQUIRED]\n${triageContext}` }] });
    messages.push({ role: 'model', parts: [{ text: 'I will follow the chest pain triage protocol and ask clarifying questions before making a recommendation.' }] });
  }

  // Add user message — with optional image
  const userParts: any[] = [{ text: cleanMessage }];
  if (imageData) {
    userParts.push({
      inlineData: {
        mimeType: imageData.mimeType,
        data: imageData.base64,
      },
    });
  }
  messages.push({ role: 'user', parts: userParts });

  // ═══ STEP 5: AGENTIC LOOP ═══
  // Provider: always gets provider tools. Patient: forced tools → no tools, else clinical tools
  let tools;
  if (isProvider) {
    tools = getProviderToolDeclarations();
    // Override system prompt for provider
    context.systemPrompt = buildProviderSystemPrompt();
  } else {
    tools = forcedResults.length > 0 ? undefined : (isClinical ? getToolDeclarations() : undefined);
  }
  let iterations = 0, totalTokens = 0;
  const toolsUsed: string[] = [...classification.forcedTools];
  const toolResultsData: Array<{ tool: string; data: any }> = [...forcedResults];
  const recentCalls: string[] = [];

  // Intent-based iteration cap
  const maxIter = classification.intent === 'casual' || classification.intent === 'emotional' ? 2 : forcedResults.length > 0 ? 2 : cfg.maxIterations;

  while (iterations < maxIter && totalTokens < cfg.maxTokens) {
    // Timeout check
    if (Date.now() > deadline) {
      console.warn(`[TIMEOUT] ${Date.now() - (deadline - TIMEOUT_MS)}ms elapsed`);
      break;
    }

    iterations++;
    // If forced tools already ran, LLM is just formatting — use casual model, no thinking
    const hasForcedResults = forcedResults.length > 0;
    const model = hasForcedResults ? CASUAL_MODEL : ((isClinical || isProvider) ? CLINICAL_MODEL : CASUAL_MODEL);
    const thinkingBudget = hasForcedResults ? 0 : undefined; // Skip thinking for formatting

    // ═══ LIVE TOKEN STREAMING ═══
    // Only for turns that cannot produce a tool call (non-clinical turns are given no
    // tool declarations) and that no synchronous Sentry gate will rewrite. Clinical
    // responses stay buffered — a token sent to the patient cannot be taken back, and
    // Sentry must be able to hold or correct the answer before it is seen.
    const canStream = !!cfg.onToken && !isClinical && !isProvider && !hasForcedResults && !tools;
    let streamedText: string | null = null;

    stage('generate', 'start', canStream ? 'streaming' : 'buffered');
    const response = canStream
      ? await (async () => {
          const filter = new ThinkTagFilter();
          let emitted = '';
          const r = await callGeminiStream(
            context.systemPrompt,
            messages,
            (delta) => {
              const safe = filter.push(delta);
              if (safe) { emitted += safe; cfg.onToken!(safe); }
            },
            undefined,
            { model, thinkingBudget },
          );
          const tail = filter.flush();
          if (tail) { emitted += tail; cfg.onToken!(tail); }
          streamedText = emitted;
          return r;
        })()
      : await callGemini(context.systemPrompt, messages, tools, undefined, { model, thinkingBudget });
    totalTokens += response.tokensUsed;
    if (response.rawParts?.length > 0) messages.push({ role: 'model', parts: response.rawParts });

    // Text response — no tool calls
    if (!response.functionCalls || response.functionCalls.length === 0) {
      let rawText = response.text || '';

      // Parse think tags
      const parsed = parseThinkResponse(rawText);
      let text = parsed.response;
      const clinicalReasoning = parsed.thinking;

      // Output topic filter
      if (!checkOutputOnTopic(text)) {
        text = getOffTopicResponse();
      }

      const safety = runSafetyChecks(text, context.patientContext);
      if (!safety.passed && iterations < maxIter && Date.now() < deadline) {
        messages.push({ role: 'user', parts: [{ text: `[SAFETY] ${safety.reason}. Revise.` }] });
        continue;
      }

      // ═══ SENTRY GATE ═══
      let sentryVerdict = 'not_evaluated';
      let sentryEvaluation: any = null;
      let selfCorrected = false;
      let originalResponse: string | undefined;
      let correctionFeedback: string | undefined;

      // A stated measurement with nothing behind it is the failure mode Sentry holds
      // most often ("hallucinates a 2-pound weight gain to 168 lbs"). Catch it here so
      // it always reaches Sentry synchronously instead of slipping through as low-risk.
      const ungrounded = findUngroundedMeasurements({
        responseText: text,
        toolResults: toolResultsData,
        userMessage: cleanMessage,
        patientContext: context.patientContext,
      });
      if (ungrounded.length > 0) {
        console.warn(`[GROUNDING] Ungrounded measurement(s) in response: ${ungrounded.map(u => `${u.kind}=${u.value}`).join(', ')}`);
      }
      stage('ground', ungrounded.length ? 'done' : 'skip',
        ungrounded.length ? `${ungrounded.length} unsupported` : 'all claims supported',
        { ungrounded });

      const riskLevel = ungrounded.length > 0
        ? 'high'
        : classifyResponseRisk(classification.intent, toolsUsed, text);
      // Triage responses should be evaluated but not held — they're asking questions, not giving advice
      // Triage and provider responses should not be held by Sentry — unless the response
      // asserts a measurement we cannot ground, which is never safe to wave through.
      const effectiveRisk = ungrounded.length > 0
        ? 'high'
        : ((triageContext || isProvider) && riskLevel === 'high' ? 'low' : riskLevel);

      if (effectiveRisk !== 'high') stage('sentry', 'skip', `${effectiveRisk} risk — async review`);

      if (effectiveRisk === 'high' && (isClinical || ungrounded.length > 0) && Date.now() < deadline - 4000) {
        stage('sentry', 'start', 'verifying against evidence');
        // Synchronous Sentry evaluation for high-risk clinical responses
        const sentryContext = {
          name: context.patientContext.name || undefined,
          age: context.patientContext.age || undefined,
          hfType: context.patientContext.hf_type || undefined,
          nyhaClass: context.patientContext.nyha_class || undefined,
          medications: context.patientContext.medications,
        };
        sentryEvaluation = await evaluateResponse({
          userMessage: cleanMessage,
          responseText: text,
          clinicalReasoning,
          toolResults: toolResultsData,
          compiledState,
          patientContext: sentryContext,
        });
        sentryVerdict = sentryEvaluation.verdict;
        stage('sentry', 'done', sentryVerdict, {
          verdict: sentryVerdict,
          confidence: sentryEvaluation.confidence,
          issues: sentryEvaluation.issues,
          metrics: sentryEvaluation.metrics,
        });

        // CORRECTION LOOP: if flagged/held, try to fix
        if ((sentryVerdict === 'flagged' || sentryVerdict === 'held') && Date.now() < deadline - 2000) {
          stage('correct', 'start', 'regenerating with feedback');
          originalResponse = text;
          correctionFeedback = buildCorrectionPrompt(sentryEvaluation);

          // Regenerate with Sentry feedback
          const correctionMessages: GeminiMessage[] = [
            ...messages.slice(0, -1), // All context except last user message
            { role: 'user', parts: [{ text: cleanMessage }] },
            { role: 'model', parts: [{ text: rawText }] },
            { role: 'user', parts: [{ text: correctionFeedback }] },
          ];

          const corrected = await callGemini(context.systemPrompt, correctionMessages, undefined, undefined, { model: CLINICAL_MODEL });
          totalTokens += corrected.tokensUsed;

          if (corrected.text) {
            const correctedParsed = parseThinkResponse(corrected.text);

            // Re-evaluate
            const reEval = await evaluateResponse({
              userMessage: cleanMessage,
              responseText: correctedParsed.response,
              clinicalReasoning: correctedParsed.thinking,
              toolResults: toolResultsData,
              compiledState,
              patientContext: sentryContext,
            });

            if (reEval.verdict === 'approved' || reEval.verdict === 'flagged') {
              // Correction worked
              text = correctedParsed.response;
              sentryEvaluation = reEval;
              sentryVerdict = reEval.verdict;
              selfCorrected = true;
              stage('correct', 'done', `corrected → ${reEval.verdict}`, { verdict: reEval.verdict });
              console.log(`[SENTRY] Self-corrected: ${originalResponse?.substring(0, 50)}... → ${text.substring(0, 50)}...`);
            } else {
              // Still failing — hold for clinician
              text = "I want to make sure I give you the most accurate information. I've flagged this for your care team to review — they'll be in touch shortly. Is there anything else I can help with in the meantime?";
              sentryVerdict = 'held';
              stage('correct', 'done', 'still unsupported — held for clinician', { verdict: 'held' });

              await db.insertSentryHold({
                patient_id: patientId,
                user_message: cleanMessage,
                original_response: originalResponse,
                corrected_response: correctedParsed.response,
                clinical_reasoning: clinicalReasoning,
                sentry_evaluation: sentryEvaluation,
                sentry_re_evaluation: reEval,
                correction_attempted: true,
                status: 'pending_review',
              });
            }
          }
        } else if (sentryVerdict === 'held') {
          // No time for correction — hold immediately
          await db.insertSentryHold({
            patient_id: patientId,
            user_message: cleanMessage,
            original_response: text,
            clinical_reasoning: clinicalReasoning,
            sentry_evaluation: sentryEvaluation,
            correction_attempted: false,
            status: 'pending_review',
          });
          text = "I want to make sure I give you the most accurate information. I've flagged this for your care team to review — they'll be in touch shortly. Is there anything else I can help with in the meantime?";
        }
      }

      // ═══ ACTION RECONCILIATION ═══
      // If Iris told the patient their care team was notified, make sure that's true.
      const reconciledFlags = await reconcileProviderNotification({
        responseText: text,
        toolsUsed,
        patientId,
        userMessage: cleanMessage,
        flags: allFlags,
        sentryHeld: sentryVerdict === 'held',
      });
      if (reconciledFlags.length > 0) {
        allFlags.push(...reconciledFlags);
        toolsUsed.push('escalate_to_provider');
      }

      stage('reconcile', reconciledFlags.length ? 'done' : 'skip',
        reconciledFlags.length ? 'escalation created to match the claim' : 'no unclaimed action');
      stage('deliver', 'done', sentryVerdict);

      // RETURN — outer loop async
      const outerData: OuterLoopData = {
        patientId, userMessage, responseText: text,
        isClinical, isEmergency: false, toolsUsed,
        guidelinesUsed: context.guidelines.map(g => g.sourceFile),
        clinicalReasoning,
        sentryEvaluation,
        selfCorrected,
        originalResponse,
        correctionFeedback,
        toolResults: toolResultsData,
        compiledState,
      };

      setImmediate(() => {
        runOuterLoop(outerData).catch(() => {});

        // Async Sentry for low-risk clinical responses
        if (riskLevel === 'low' && isClinical && toolsUsed.length > 0) {
          evaluateResponse({
            userMessage: cleanMessage,
            responseText: text,
            clinicalReasoning,
            toolResults: toolResultsData,
            compiledState,
            patientContext: {
              name: context.patientContext.name || undefined,
              age: context.patientContext.age || undefined,
              hfType: context.patientContext.hf_type || undefined,
              nyhaClass: context.patientContext.nyha_class || undefined,
              medications: context.patientContext.medications,
            },
          }).then(eval_ => {
            db.updateReasoningLogSentry(patientId, eval_).catch(() => {});
          }).catch(err => console.error('[SENTRY ASYNC]', err.message));
        }
      });

      // ═══ ONBOARDING PROFILE EXTRACTION ═══
      // Slot-filled from the latest turn only, keyed off the question Iris just asked.
      // Scanning the whole transcript instead lets each new answer re-match earlier
      // questions' patterns and overwrite good data.
      const pc = context.patientContext as any;
      const knownSlots: ProfileSlots = {
        name: pc.name || undefined,
        gender: pc.gender || undefined,
        age: pc.age ?? undefined,
        last_weight: pc.last_weight ?? undefined,
        height_inches: pc.height_inches ?? undefined,
      };

      if (Object.values(knownSlots).some(v => v === undefined)) {
        const lastAssistant = [...context.recentMessages]
          .reverse()
          .find(m => m.role === 'model')?.parts?.map((p: any) => p.text || '').join(' ');

        const updates = extractProfileSlots({
          lastUserMessage: cleanMessage,
          lastAssistantMessage: lastAssistant,
          known: knownSlots,
        });

        if (Object.keys(updates).length > 0) {
          console.log(`[ONBOARDING] Extracted profile:`, updates);
          if (updates.name) {
            metricsCaptured.name = updates.name;
            (metricsCaptured as any).patientName = updates.name;
          }
          if (updates.last_weight) metricsCaptured.weight = updates.last_weight;
          // Awaited: a fire-and-forget write races the next turn's context read, which
          // makes the same slots look unfilled and get extracted again.
          try {
            await db.updatePatient(patientId, updates);
          } catch (err: any) {
            console.error('[ONBOARDING] Save error:', err.message);
          }
        }
      }

      // ═══ PREFERRED NAME EXTRACTION (always, not just onboarding) ═══
      const userTexts = messages.filter(m => m.role === 'user').map(m => m.parts.map((p: any) => p.text || '').join(' ')).join(' ');
      const preferredNameMatch = userTexts.match(/(?:call me|go by|just call me|i go by|my name is)\s+([A-Za-z]+)/i);
      if (preferredNameMatch?.[1]) {
        const pName = preferredNameMatch[1].trim();
        console.log(`[PREFERRED NAME] Patient wants to be called: ${pName}`);
        db.updatePatient(patientId, { preferred_name: pName }).catch(() => {});
      }

      // ═══ EMOTION EXTRACTION from think tags ═══
      if (clinicalReasoning) {
        const emotionMatch = clinicalReasoning.match(/Patient emotion:\s*(anxious|frustrated|sad|happy|scared|worried|neutral|depressed|angry|hopeful|confused)/i);
        if (emotionMatch?.[1]) {
          (metricsCaptured as any).detectedEmotion = emotionMatch[1].toLowerCase();
        }
      }

      return { text, iterations, totalTokens, toolsUsed, guidelinesRetrieved: context.guidelines.map(g => `${g.sourceFile}:${g.sectionHeader}`), reflectionRevised: false, flags: allFlags, metricsCaptured, toolResults: toolResultsData, clinicalReasoning, sentryVerdict, selfCorrected, streamedText, investigation: investigation ? { leading: investigation.leading, distinguishable: investigation.distinguishable, hypotheses: investigation.reports.map(r => ({ id: r.id, label: r.label, score: r.score, for: r.support.length, against: r.contradict.length })) } : undefined };
    }

    // Tool execution
    for (const call of response.functionCalls) {
      const sig = `${call.name}:${JSON.stringify(call.args)}`;
      if (recentCalls.filter(c => c === sig).length >= 2) {
        messages.push({ role: 'user', parts: [{ functionResponse: { name: call.name, response: { error: 'Duplicate.' } } }] });
        continue;
      }
      recentCalls.push(sig);

      // Check both patient and provider tool registries
      const registry = toolRegistry.has(call.name) ? toolRegistry : providerToolRegistry.has(call.name) ? providerToolRegistry : null;
      if (!registry) {
        messages.push({ role: 'user', parts: [{ functionResponse: { name: call.name, response: { error: 'Unknown tool.' } } }] });
        continue;
      }

      try {
        stage('tools', 'start', call.name);
        const result = await registry.get(call.name)!.execute({ ...call.args, patient_id: patientId });
        stage('tools', 'done', call.name, { tool: call.name, data: result.data });
        toolsUsed.push(call.name);
        if (result.alerts) allFlags.push(...result.alerts);
        // Collect structured tool results for frontend rendering
        toolResultsData.push({ tool: call.name, data: result.data });
        if (call.name === 'check_weight_trend' && result.data) { metricsCaptured.weight = result.data.current_weight; metricsCaptured.weightTrend = result.data.trend; }
        if (call.name === 'assess_nyha_class' && result.data) metricsCaptured.nyhaClass = result.data.nyha_class;
        if (call.name === 'log_daily_checkin' && result.data) { if (result.data.weight_recorded) metricsCaptured.weight = result.data.weight_recorded; metricsCaptured.mood = result.data.mood; metricsCaptured.medicationsTaken = result.data.medications_taken; }
        messages.push({ role: 'user', parts: [{ functionResponse: { name: call.name, response: result.data as Record<string, unknown> } }] });
      } catch (err: any) {
        messages.push({ role: 'user', parts: [{ functionResponse: { name: call.name, response: { error: err.message } } }] });
      }
    }
  }

  const fallback = 'Let me connect you with your care team for this question.';
  setImmediate(() => runOuterLoop({ patientId, userMessage, responseText: fallback, isClinical, isEmergency: false, toolsUsed, guidelinesUsed: [] }).catch(() => {}));
  return { text: fallback, iterations, totalTokens, toolsUsed, guidelinesRetrieved: [], reflectionRevised: false, hitLimit: true, flags: allFlags, metricsCaptured };
}
