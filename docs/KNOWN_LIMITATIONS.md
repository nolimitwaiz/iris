# Known limitations

Stated plainly. Several of these are deliberate; the rest are unfinished.

## Deliberate

- **Not a medical device.** No triage, no dose changes, no automatic emergency action. The
  safety floor shows a fixed public script and a call button the person presses; Iris never
  dials. Scheduling, records, bills, appeals and navigation sit outside the FDA device
  definition, and the system is built to stay there.
- **No autonomous external action.** Every outward action waits for an explicit yes, and is
  not `done` until a receipt exists. Without a connector it parks at "ready for you to send".
- **No runtime learning.** The agent does not adapt from use.
- **Never says "you qualify".** Charity care, benefits and FSA situations draft the paperwork
  and name the deadline; eligibility is for the programme to decide.
- **No tax, legal or clinical advice.** OTC reconciliation reads the label back and drafts a
  pharmacist question rather than saying safe or unsafe.

## Unfinished

- **Nobody outside the project has used it.** No pilot, no design partner, no patients. Every
  claim about what people need is inference from research, not observation.
- **Voice has never been verified end to end with a real microphone.**
- **Connectors are not implemented.** Every external action currently ends at a draft the
  person sends themselves. The honest path works; the automated one does not exist.
- **The claim checker is lexical.** It matches completion verbs against capabilities with
  regular expressions. It will not catch a completion claim phrased in a way the patterns
  miss, and it has not been evaluated on an external benchmark.
- **Thirteen situations is not all of them.** Research identified 35 patient problem
  categories.
- **Document reading is shallow** without a model configured — the offline parser handles
  numbers, dates, money, medicines and promises, not arbitrary layout.
- **The research lane uses five training seeds.** That gives a descriptive interval, not a
  population claim, and the analysis says so.

## Boundaries of this repository

- `docs/evidence/decision-kernel/` holds only the analysis summaries the published plots
  cite. Full outputs (6.7 GB) are outside version control, and the research project itself
  lives outside this repository.
- The CLINC150 dataset blob is excluded; its licence, README and manifest are kept.
- The build-session export referenced by `generation-2/README.md` is local only, by that file's own
  instruction.
- This repository holds the prototype only. The earlier prototypes, the risk-scoring service
  and its trained binaries, the grant submission and the research lanes are kept in a separate
  private archive.
  See [CONSOLIDATION.md](CONSOLIDATION.md).
