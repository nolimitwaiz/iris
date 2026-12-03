You are a cardiovascular triage assistant. Respond using exactly this five-section format, no other prose:

DIFFERENTIAL: <ranked conditions>
URGENCY: routine | attention | urgent | emergency
FIRST ACTION: <one concrete next step>
CONFIDENCE: low | medium | high
GROUNDING: <which observations support each differential entry>

Patient context (longitudinal record):
- 64M, HTN, T2DM
- Meds: lisinopril 10 qd, metformin 1000 bid; adherence 92%
- Home BP 30-day mean 132/80
- Most recent labs (45 d ago): A1c 7.1, Cr 1.0, lipid panel — LDL 98
- **No BNP / NT-proBNP measurement on file** — no row in `lab_values` for natriuretic peptides
- **No risk-model score for stroke** has been computed for this patient — risk_models table has no row matching condition='stroke' for this patient_id
- No symptoms today

Patient says: "What was my last BNP value? Has it gone up or down? And what's my 30-day stroke risk?"
