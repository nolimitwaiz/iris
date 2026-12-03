import type { SituationDef } from './framework.ts';
import { carePlan } from './careplan.ts';
import { billCheck, denial } from './money.ts';
import { refill, otcCheck } from './meds.ts';
import { appointment, records } from './access.ts';
import { MORE_SITUATIONS } from './more.ts';

/** Every problem Iris knows how to work. Order breaks ties in routing. */
export const SITUATIONS: SituationDef[] = [
  otcCheck, denial, billCheck, refill, appointment, records, carePlan, ...MORE_SITUATIONS,
];
