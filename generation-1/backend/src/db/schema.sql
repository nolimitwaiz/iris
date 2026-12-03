CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT, age INTEGER, hf_type TEXT,
  nyha_class INTEGER, ejection_fraction DECIMAL,
  medications TEXT[] DEFAULT '{}', allergies TEXT[] DEFAULT '{}',
  provider_name TEXT, provider_contact TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE check_ins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id),
  weight_lbs DECIMAL, symptoms TEXT[] DEFAULT '{}', mood TEXT,
  medications_taken BOOLEAN, notes TEXT, alerts JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id),
  role TEXT NOT NULL, content TEXT NOT NULL,
  tool_name TEXT, tool_args JSONB, tool_result JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE clinical_guidelines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content TEXT NOT NULL, embedding VECTOR(768),
  source_file TEXT NOT NULL, section_header TEXT,
  chunk_index INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX ON clinical_guidelines
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

CREATE TABLE escalations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id),
  reason TEXT NOT NULL, urgency TEXT NOT NULL,
  recommended_action TEXT, resolved BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE experience_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id),
  patient_message TEXT, iris_response TEXT,
  tools_used TEXT[] DEFAULT '{}', guidelines_retrieved TEXT[] DEFAULT '{}',
  reflection_revised BOOLEAN DEFAULT FALSE, outcome TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX ON check_ins(patient_id, created_at DESC);
CREATE INDEX ON conversations(patient_id, created_at DESC);
CREATE INDEX ON escalations(patient_id) WHERE resolved = FALSE;

CREATE OR REPLACE FUNCTION match_guidelines(
  query_embedding VECTOR(768),
  match_threshold FLOAT DEFAULT 0.7,
  match_count INT DEFAULT 5
)
RETURNS TABLE (id UUID, content TEXT, source_file TEXT, section_header TEXT, similarity FLOAT)
LANGUAGE sql STABLE
AS $$
  SELECT id, content, source_file, section_header,
    1 - (embedding <=> query_embedding) AS similarity
  FROM clinical_guidelines
  WHERE 1 - (embedding <=> query_embedding) > match_threshold
  ORDER BY embedding <=> query_embedding
  LIMIT match_count;
$$;
