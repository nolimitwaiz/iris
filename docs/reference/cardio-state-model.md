# CardioState research strategy

Last reviewed: 2026-08-03

## Thesis

CardioState should not be another generic medical language model or another snapshot ECG/echo classifier.

It should be a compact continuous-time cardiovascular event-state model that estimates how a patient's latent state evolves from irregular, multimodal observations and produces calibrated event-time hazards with explicit uncertainty.

The eventual proprietary advantage is the combination of physiological events and verified Iris workflow outcomes: results, medication changes, appointments, contacts, acknowledgments, escalations, and closure.

Do not publicly call CardioState a foundation model until one shared pretrained representation demonstrates transfer across multiple tasks, sites, and low-label settings.

## Why not a snapshot foundation model

Large ECG and cardiac multimodal models already exist:

- [HeartBEiT](https://www.nature.com/articles/s41746-023-00840-9) was pretrained on 8.5 million ECGs from 2.1 million patients.
- [Open ECG-FM](https://academic.oup.com/jamiaopen/article/8/5/ooaf122/8287827) used approximately 1.5 million ECGs and released weights.
- [CARDIAC-FM](https://pmc.ncbi.nlm.nih.gov/articles/PMC13015624/) combines ECG and cardiac MRI for prospective AF/HF risk.
- [CSFM](https://doi.org/10.1038/s42256-026-01180-5) and [Echo-Vision-FM](https://www.nature.com/articles/s41467-025-66340-4) cover cardiac sensing and echo representation learning.

Iris should compete on longitudinal state estimation, operational usefulness, uncertainty, and execution-linked data—not scale alone.

## Intended-use research statement

Initial research question:

> Among adults with heart failure, at discharge or after an abnormal cardiac result, estimate the competing hazards of unplanned HF-related emergency or hospital care, urgent IV diuresis, and death over 7 and 30 days.

This is a research signal. It is not shown directly to patients and does not autonomously select treatment. The first product use, after external and prospective validation, would be clinician-facing prioritization of unresolved episodes.

## Inputs

CardioState v0 should accept:

- Timestamped labs, vitals, diagnoses, procedures, encounters, and care transitions.
- Medications, starts/stops, dose changes, and adherence observations where reliable.
- Twelve-lead ECG embeddings.
- Structured echo measurements; raw echo video is deferred.
- Event source, device, unit, missingness, observed time, and chart-entry time.
- Later: home weight, blood pressure, rhythm, symptoms, wearables, and Iris workflow events.

Clinical notes are deferred until timestamp and future-information leakage can be audited rigorously.

## Data available now

| Dataset | Primary use | Access and lineage constraint |
| --- | --- | --- |
| [PTB-XL](https://physionet.org/content/ptb-xl/1.0.3/) | ECG representation and label-efficient transfer baseline. | Open CC BY 4.0; not longitudinal decline data. |
| [CODE-15%](https://zenodo.org/records/4916206) | Repeated ECG and survival benchmark. | Open download; verify current license and model-weight commercialization rights before use in a commercial lineage. |
| [Chapman–Shaoxing/Ningbo](https://physionet.org/content/ecg-arrhythmia/1.0.0/) | ECG classification and geographic/device shift benchmark. | Open CC BY 4.0; not progression data. |
| [Synthea](https://github.com/synthetichealth/synthea) | FHIR ingestion, schema, authorization, and workflow testing. | Apache 2.0; never use for clinical performance claims. |
| [MIMIC-IV 3.1](https://physionet.org/content/mimiciv/3.1/) + [MIMIC-IV-ECG](https://physionet.org/content/mimic-iv-ecg/1.0/) | Hospital/ED longitudinal event encoder linked to roughly 800,000 ECGs. | PhysioNet credentialing, CITI training, and DUA. Treat derived data and weights as restricted until rights review. |
| [MIMIC-IV-ECHO](https://physionet.org/content/mimic-iv-echo/1.0/) | Structured echo alignment and phenotype transfer. | Credentialed/DUA. Begin with structured measurements rather than video. |
| [MDS-ED](https://physionet.org/content/multimodal-emergency-benchmark/1.0.0/) | Twenty-four-hour deterioration transfer task. | Credentialed/DUA; ED deterioration is not outpatient HF decline. |
| [eICU-CRD](https://physionet.org/content/eicu-crd/2.0/) | Cross-hospital structured-event stress test. | Credentialed/DUA. |
| [HF-Zigong](https://physionet.org/content/heart-failure-zigong/1.3/) | Small external sanity check. | Restricted license; too small and narrow for pretraining. |
| [EchoNet-Dynamic](https://echonet.github.io/dynamic/) | Echo video research comparator. | Personal non-commercial research license; exclude from commercial model lineage without separate permission. |

Longer-access cohorts include [ARIC](https://biolincc.nhlbi.nih.gov/studies/aric/), [MESA](https://biolincc.nhlbi.nih.gov/studies/mesa/), [UK Biobank](https://www.ukbiobank.ac.uk/about-our-data/types-of-data/healthcare-records/), and [All of Us](https://www.researchallofus.org/data-tools/data-access/). These require applications, institutional agreements, controlled environments, fees, or tiered commercial consent. They are not dependencies for the first 90 days.

No public dataset adequately represents the product setting: outpatient care-loop status, clinician acknowledgment, scheduling completion, cross-system records, and verified downstream outcomes. A cardiology or health-system partner with explicit model-development and commercial-use rights is required.

## Data-rights rule

Maintain two model lineages:

1. **Research lineage:** restricted academic datasets. Checkpoints remain under their source restrictions.
2. **Commercial lineage:** only contractually licensed partner data and clearly reusable open data.

For every checkpoint record the contributing dataset versions, commercial rights, weight-export rights, attribution, deletion duties, restricted fields, and code commit.

The initial machine-readable ledger is tracked at [`docs/reference/data-rights-ledger.csv`](data-rights-ledger.csv); acquisition status must be updated before any dataset enters a training run.

## Legitimate quant-finance transfer

| Technique | CardioState use | Guardrail |
| --- | --- | --- |
| State-space filtering | Infer latent cardiovascular state from noisy, irregular observations. | Treatment and measurement decisions are covariates; missingness is informative. |
| Regime switching/change points | Identify candidate stable, congested, decompensating, and recovering phases. | Learned regimes are hypotheses, not diagnoses. |
| Marked point processes and competing hazards | Estimate which event may occur and when. | Model censoring and coverage; do not make causal claims. |
| Event-time modeling | Update state whenever a measurement or care event occurs. | Separate observed time from chart-entry time and prevent future leakage. |
| Walk-forward backtesting with embargoes | Train on earlier periods and test later periods with patient separation. | Never randomly split visits from the same patient across sets. |
| Heteroscedastic and epistemic uncertainty | Separate measurement noise from unsupported model extrapolation. | “Volatility” is not disease severity; abstain when unsupported. |
| Sequential Bayesian updating | Update patient state as new evidence arrives. | Freeze production weights; no uncontrolled online weight learning. |
| Stress testing | Test delayed feeds, missing modalities, device/site shifts, and prevalence shifts. | Scenarios must be clinically and operationally plausible. |

Do not import technical indicators, price-return assumptions, naive GARCH analogies, portfolio theory, or reinforcement-learning treatment policies. Patients are not assets, treatment affects the observed trajectory, and care data are policy-confounded.

## Model design

Target 30–100 million parameters for v0:

1. A one-dimensional ECG encoder benchmarked against ECG-FM representations.
2. A clinical-event encoder for code, value, unit, source, and time.
3. A structured echo-measurement encoder.
4. Continuous-time latent dynamics, comparing switching linear state-space and neural controlled-differential-equation approaches.
5. Cause-specific survival heads plus uncertainty and abstention.

Candidate pretraining objectives:

- Masked ECG spans and physiologically safe contrastive learning.
- Masked event type, value, unit, and time.
- Next-event type and time-to-event.
- ECG/EHR/nearby-echo cross-modal alignment.
- Consistency across repeated ECGs from one patient.
- Trajectory denoising under realistic missingness.
- Multitask survival supervision only after self-supervised pretraining.

## Baselines

CardioState must beat:

- Current workflow without a model.
- Cox, cause-specific, and Fine–Gray survival models.
- Landmark and joint longitudinal-survival models.
- Gradient-boosted trees on audited features.
- GRU-D or temporal convolution.
- A standard temporal transformer.
- Frozen ECG-FM embeddings with linear and Cox heads.
- Relevant clinical scores at matching horizons.

## Evaluation gate

Report time-dependent AUROC/AUPRC, C-index, integrated Brier score, calibration intercept/slope, decision-curve net benefit, sensitivity and PPV at a fixed alert budget, useful lead time, alerts per 100 patients/week, abstention curves, and subgroup missed-event rates.

The “foundation model” label is earned only if the shared representation:

1. Improves at least three materially different downstream tasks.
2. Retains value with 1%, 10%, and 100% of labels.
3. Generalizes to a later period and an external institution.
4. Improves net benefit or operational performance, not only AUROC.
5. Remains calibratable and can abstain safely.

Use [TRIPOD+AI](https://www.bmj.com/content/385/bmj-2023-078378), [PROBAST+AI](https://www.bmj.com/content/388/bmj-2024-082505), and [DECIDE-AI](https://www.nature.com/articles/s41591-022-01772-9). A deterioration predictor may be a medical-device function depending on intended use; review [FDA's 2026 CDS guidance](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/clinical-decision-support-software) and [Good Machine Learning Practice](https://www.fda.gov/medical-devices/software-medical-device-samd/good-machine-learning-practice-medical-device-development-guiding-principles) before live use.

## Ninety-day program

### Days 1–14

- Freeze population, index event, endpoints, horizons, and intended use.
- Create the data-rights and checkpoint-lineage ledger.
- Begin PhysioNet credentialing, CITI training, and required DUAs.
- Acquire PTB-XL, CODE-15%, Chapman–Shaoxing, and Synthea.
- Build FHIR/event ingestion and automated future-leakage tests with Synthea.
- Recruit cardiology, biostatistics, and regulatory advisors.
- Draft a health-system partner data specification.

### Days 15–30

- Publish an internal cohort and label specification before deep experiments.
- Define the MIMIC HF cohort, exclusions, censoring, and competing events.
- Normalize units/codes while retaining source provenance.
- Implement Cox, competing-risk, boosted-tree, GRU-D, transformer, and ECG-FM baselines.
- Complete a formal timestamp and leakage audit.

### Days 31–60

- Train or adapt the ECG research encoder.
- Train the clinical event-state and marked event-time objectives.
- Align ECG, EHR, and structured echo representations.
- Run low-label transfer, ablations, uncertainty, and temporal validation.
- Keep all risk outputs offline.

### Days 61–75

- Stress test across CODE, PTB-XL, MDS-ED, eICU, and approved HF datasets.
- Evaluate device, geography, missingness, delayed feeds, prevalence, and subgroup shifts.
- Freeze a reproducible research checkpoint and model card.

### Days 76–90

- Produce a TRIPOD+AI report and PROBAST+AI self-assessment.
- Write a prospective silent-validation protocol.
- Prepare regulatory classification and FDA Pre-Submission questions.
- Finalize partner data-contract requirements.
- Decide whether evidence supports a transferable state model or a narrower task model.

The 90-day deliverable is not a flashy checkpoint. It is a legally traceable data pipeline, defensible endpoint, hard baselines, external tests, and a partner-ready silent-validation protocol.
