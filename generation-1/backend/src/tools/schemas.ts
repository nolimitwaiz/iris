export const toolDeclarations = [
  {
    name: 'assess_nyha_class',
    description: 'Assess NYHA functional classification from patient-reported symptoms. Use when the patient describes shortness of breath, fatigue, activity limitations, or breathing difficulty.',
    parameters: {
      type: 'object',
      properties: {
        dyspnea_at_rest: { type: 'boolean', description: 'Patient reports shortness of breath at rest' },
        dyspnea_on_exertion: { type: 'boolean', description: 'Patient reports shortness of breath with activity' },
        exertion_level: { type: 'string', enum: ['none', 'ordinary', 'less_than_ordinary', 'minimal'], description: 'Level of activity that causes symptoms' },
        fatigue_level: { type: 'string', enum: ['none', 'mild', 'moderate', 'severe'], description: 'Level of fatigue reported' },
        orthopnea: { type: 'boolean', description: 'Patient has difficulty breathing when lying flat' },
        edema_present: { type: 'boolean', description: 'Patient has swelling in ankles, legs, or abdomen' },
      },
      required: ['dyspnea_at_rest', 'dyspnea_on_exertion'],
    },
  },
  {
    name: 'check_weight_trend',
    description: 'Check weight trend and detect fluid retention. Use when the patient reports their weight, mentions swelling, or during daily check-ins.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        current_weight_lbs: { type: 'number', description: 'Current weight in pounds' },
      },
      required: ['patient_id', 'current_weight_lbs'],
    },
  },
  {
    name: 'check_med_interactions',
    description: 'Check for medication interactions relevant to heart failure. Use when the patient mentions a new medication or asks about drug interactions.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        new_medication: { type: 'string', description: 'Name of new medication to check' },
      },
      required: ['patient_id'],
    },
  },
  {
    name: 'log_daily_checkin',
    description: 'Log a daily health check-in for the patient. Use during structured check-in conversations.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        weight_lbs: { type: 'number', description: 'Weight in pounds' },
        symptoms: { type: 'array', items: { type: 'string' }, description: 'List of reported symptoms' },
        mood: { type: 'string', enum: ['good', 'okay', 'anxious', 'sad', 'scared', 'frustrated'], description: 'Patient mood' },
        medications_taken: { type: 'boolean', description: 'Whether medications were taken today' },
        notes: { type: 'string', description: 'Additional notes' },
      },
      required: ['patient_id'],
    },
  },
  {
    name: 'escalate_to_provider',
    description: 'Escalate to the care team. Use when: weight gain >2 lbs/day or >5 lbs/week, chest pain, worsened NYHA class, severe shortness of breath at rest, or significant patient distress.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        reason: { type: 'string', description: 'Clinical reason for escalation' },
        urgency: { type: 'string', enum: ['routine', 'urgent', 'emergency'], description: 'Urgency level' },
        recommended_action: { type: 'string', description: 'Recommended next steps for provider' },
      },
      required: ['patient_id', 'reason', 'urgency'],
    },
  },
  // ── Provider Discovery & Scheduling ──
  {
    name: 'find_providers',
    description: 'Search for healthcare providers (doctors, clinics, hospitals) by specialty and location. Use when a patient needs a new doctor, wants a second opinion, needs a specialist, or is looking for affordable care.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        specialty: { type: 'string', description: 'Medical specialty (e.g., cardiology, heart failure specialist, primary care)' },
        location: { type: 'string', description: 'City, state, or zip code' },
        max_distance_miles: { type: 'number', description: 'Maximum distance in miles (default 25)' },
        insurance_plan: { type: 'string', description: 'Insurance plan name to filter in-network' },
        accepts_uninsured: { type: 'boolean', description: 'Filter for sliding scale or uninsured-friendly' },
        accepts_medicaid: { type: 'boolean' },
        accepts_medicare: { type: 'boolean' },
        languages: { type: 'array', items: { type: 'string' }, description: 'Filter by languages spoken' },
        max_results: { type: 'number', description: 'Max results to return (default 5)' },
      },
      required: ['patient_id', 'specialty', 'location'],
    },
  },
  {
    name: 'get_provider_details',
    description: 'Get full details about a specific provider including ratings, insurance accepted, and hospital affiliations. Use when the patient wants to know more about a doctor from search results.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        provider_id: { type: 'string', description: 'Provider UUID from find_providers results' },
      },
      required: ['patient_id', 'provider_id'],
    },
  },
  {
    name: 'check_provider_availability',
    description: 'Check how to book an appointment with a provider and estimated wait time. Use when a patient wants to know how soon they can be seen.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        provider_id: { type: 'string', description: 'Provider UUID' },
        urgency: { type: 'string', enum: ['routine', 'soon', 'urgent'], description: 'How soon the patient needs to be seen' },
        appointment_type: { type: 'string', enum: ['new_patient', 'follow_up', 'consultation'] },
      },
      required: ['patient_id', 'provider_id', 'urgency'],
    },
  },
  {
    name: 'prepare_booking',
    description: 'Create an appointment request with everything the patient needs to book. Use after the patient selects a provider and wants to proceed.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        provider_id: { type: 'string', description: 'Provider UUID' },
        reason: { type: 'string', description: 'Reason for appointment' },
        urgency: { type: 'string', enum: ['routine', 'soon', 'urgent'] },
        preferred_dates: { type: 'array', items: { type: 'string' }, description: 'Preferred dates (ISO format)' },
        preferred_time: { type: 'string', enum: ['morning', 'afternoon', 'any'] },
        notes: { type: 'string', description: 'Special notes (wheelchair access, interpreter, etc.)' },
      },
      required: ['patient_id', 'provider_id', 'reason', 'urgency'],
    },
  },
  // ── Insurance & Cost Navigation ──
  {
    name: 'check_insurance_coverage',
    description: 'Check a patient\'s insurance status including deductible, out-of-pocket spending, copays, and whether a provider is in-network. Use when a patient asks about insurance, costs, or whether a doctor is covered.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        provider_npi: { type: 'string', description: 'NPI number to check if in-network' },
        service_type: { type: 'string', enum: ['office_visit', 'specialist', 'emergency', 'lab_work', 'imaging', 'medication'], description: 'Type of service to check' },
      },
      required: ['patient_id'],
    },
  },
  {
    name: 'find_affordable_care',
    description: 'Find affordable care options for uninsured or underinsured patients. Searches assistance programs, sliding-scale clinics, community health centers, and pharmaceutical assistance. Use when a patient expresses concern about costs or reports being uninsured.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        location: { type: 'string', description: 'City, state, or zip code' },
        needs: { type: 'array', items: { type: 'string', enum: ['doctor_visits', 'medications', 'hospital_care', 'lab_work', 'specialist_care', 'insurance_enrollment'] }, description: 'What the patient needs help affording' },
        has_insurance: { type: 'boolean', description: 'Whether the patient currently has insurance' },
        annual_income: { type: 'number', description: 'Approximate annual income (only if patient volunteers)' },
        household_size: { type: 'number', description: 'Household size for eligibility estimation' },
      },
      required: ['patient_id', 'location', 'needs', 'has_insurance'],
    },
  },
  // ── Web Search (Gemini grounding) ──
  {
    name: 'web_search',
    description: 'Search the web for real-time information. Use when you need current data about: insurance plan details, whether a specific doctor accepts a specific insurance, local assistance programs, medication prices, clinic hours, or any question that requires up-to-date information not available in your tools or knowledge.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        query: { type: 'string', description: 'The search query. Be specific — include doctor names, insurance plan names, locations, etc.' },
      },
      required: ['patient_id', 'query'],
    },
  },
  // ── Memory Tools ──
  {
    name: 'recall_patient_history',
    description: 'Search through this patient\'s clinical memory for past events, symptoms, patterns, and important notes. Use when: the patient mentions something recurring, you need temporal context, you want to check for patterns, or you need to reference past decisions.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        query: { type: 'string', description: 'What to search for — e.g., "ankle swelling episodes" or "medication concerns"' },
        memory_types: { type: 'array', items: { type: 'string', enum: ['symptom', 'vital_sign', 'medication', 'concern', 'preference', 'social', 'pattern', 'lesson', 'escalation'] } },
        min_significance: { type: 'string', enum: ['routine', 'notable', 'concerning', 'critical'] },
      },
      required: ['patient_id', 'query'],
    },
  },
  {
    name: 'save_important_note',
    description: 'Save an important clinical observation or patient information for future reference. Use when: patient shares something clinically relevant not captured by other tools (social situation, care preferences, barriers), you notice a pattern, or the patient asks you to remember something. Do NOT use for routine check-in data or weight measurements.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string', description: 'Patient UUID' },
        content: { type: 'string', description: 'What to remember — be specific and clinical' },
        memory_type: { type: 'string', enum: ['symptom', 'vital_sign', 'medication', 'concern', 'preference', 'social', 'pattern', 'lesson', 'escalation'] },
        clinical_significance: { type: 'string', enum: ['routine', 'notable', 'concerning', 'critical'] },
        tags: { type: 'array', items: { type: 'string' }, description: 'Clinical tags, format: category:value. Examples: symptom:edema, barrier:cost, preference:morning_appointments' },
        context_description: { type: 'string', description: 'Why this matters clinically' },
      },
      required: ['patient_id', 'content', 'memory_type', 'clinical_significance', 'tags'],
    },
  },
  // ── Lifestyle Guidance ──
  {
    name: 'get_dietary_guidance',
    description: 'Provide personalized dietary guidance for heart failure patients. Use when patient asks about diet, food, sodium, fluid intake, or nutrition.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string' },
        topic: { type: 'string', enum: ['sodium', 'fluid_intake', 'heart_healthy_diet', 'potassium', 'weight_management', 'meal_planning', 'restaurant_tips', 'reading_labels', 'general'] },
        specific_question: { type: 'string' },
      },
      required: ['patient_id'],
    },
  },
  {
    name: 'get_exercise_guidance',
    description: 'Provide personalized exercise recommendations based on NYHA class. Use when patient asks about exercise, walking, physical activity, or staying active.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string' },
        nyha_class: { type: 'number', description: 'NYHA class 1-4' },
        current_activity: { type: 'string' },
        specific_question: { type: 'string' },
      },
      required: ['patient_id'],
    },
  },
  // ── Goals & Communication ──
  {
    name: 'manage_patient_goals',
    description: 'Create, update, or check progress on patient health goals. Use when patient wants to set a goal or check progress on weight, exercise, medication adherence, or diet.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string' },
        action: { type: 'string', enum: ['create', 'check_progress', 'update', 'list_active'] },
        goal_type: { type: 'string', enum: ['weight', 'exercise', 'medication_adherence', 'dietary', 'custom'] },
        target_value: { type: 'string' },
        target_date: { type: 'string' },
        current_value: { type: 'string' },
        goal_id: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['patient_id', 'action'],
    },
  },
  {
    name: 'relay_to_provider',
    description: 'Send a non-emergency message from the patient to their care team. Use when patient has a question for their doctor or wants to report something not urgent enough for escalation.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string' },
        message: { type: 'string', description: 'The message for the provider' },
        category: { type: 'string', enum: ['question', 'scheduling', 'medication_concern', 'side_effect_report', 'general_update', 'request_callback'] },
      },
      required: ['patient_id', 'message'],
    },
  },
  {
    name: 'manage_appointment',
    description: 'Book, reschedule, cancel, or check appointment status. Use when patient asks about scheduling, wants to see their doctor, or needs to change an appointment.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string' },
        action: { type: 'string', enum: ['book', 'reschedule', 'cancel', 'check_upcoming', 'find_available'] },
        provider_name: { type: 'string' },
        preferred_dates: { type: 'array', items: { type: 'string' }, description: 'ISO dates' },
        preferred_time: { type: 'string', enum: ['morning', 'afternoon', 'any'] },
        appointment_type: { type: 'string', enum: ['cardiology', 'primary_care', 'lab', 'imaging', 'follow_up'] },
        reason: { type: 'string' },
      },
      required: ['patient_id', 'action'],
    },
  },
  {
    name: 'get_health_metrics',
    description: 'Retrieve health metrics (weight, blood pressure, heart rate, SpO2) for a patient over a time period. Shows trends, averages, and flags. Use when patient asks about their vitals, BP, heart rate, or health numbers.',
    parameters: {
      type: 'object',
      properties: {
        patient_id: { type: 'string' },
        metric_type: { type: 'string', enum: ['weight', 'blood_pressure', 'heart_rate', 'spo2', 'all'], description: 'Type of metric to retrieve. Default all.' },
        period_days: { type: 'number', description: 'Number of days to look back. Default 7.' },
      },
      required: ['patient_id'],
    },
  },
];

export function getToolDeclarations() {
  return [{ functionDeclarations: toolDeclarations }];
}
