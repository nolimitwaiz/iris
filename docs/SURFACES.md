# Surfaces — rethink

A list of 85 escalations fails the same way 150 unreviewed holds fail: **volume without
triage.** Nobody reads row 40. The fix is not a nicer list.

---

## The clinician's actual question

Not *"show me my patients."* It is:

> **Which of my 167 patients changed, in a way that matters, since I last looked?**

A list cannot answer that — it has no notion of change, and it makes every row cost the
same attention. Three representations answer it, and the clinician should be able to move
between them freely.

### 1. Language — the briefing (default)

Iris says it in a paragraph. *"Three need you today. Kenan's weight is up 4 lb over five
days with new dyspnea. Two others are drifting."*

**This capability already exists** — `/api/provider/briefing`, `get_daily_digest`,
`get_attention_needed`, `generate_intelligence_pack`. It is built and unsurfaced. That is
the cheapest, highest-value change available.

### 2. Shape — the panel strip

The population on one Möbius surface:

| axis | meaning |
|---|---|
| **u** (around) | time since last contact |
| **v** (across) | stance — self-reported wellbeing ↔ observed data |
| size | acuity |
| colour | trajectory direction |

The twist earns its place here. **The clinically dangerous patient is the one who says
they're fine while the data says otherwise** — and that is exactly the patient sitting
where the surface inverts. Walking the strip, you meet every patient from both stances.
A list cannot express disagreement between what someone reports and what was observed;
this can.

Read at a glance: a cluster far around **u** is a group nobody has contacted. A cluster at
one **v** edge is a group whose self-report and data disagree.

### 3. Enumeration — the list

Keep it. It is the correct fallback for "show me everyone" and for accessibility. It is
just not the *default*, because it answers the wrong question.

---

## Search should be a question, not a filter

A filter box makes the clinician translate intent into field names. The agent already has
20 tools and provider tooling; the search bar should take:

> *"who's gained weight this week"* · *"anyone I haven't spoken to in 10 days"* ·
> *"show me the ones Iris held answers for"*

That routes to the agent, and the result **re-projects the strip** rather than returning
its own list. Query narrows the surface; the surface stays the view.

---

## Patient side

Same principle, different question. The patient's is: **"am I okay, and what changed?"**

- **Summary first.** *"Steadier than last week. You've mentioned swelling twice."* Not a
  chart, not a number. `runWeeklyPatternDetection` already computes this.
- **Their own strip** for history, which exists — time around, stance across, so they can
  see where what they said and what was measured diverged.
- **No list anywhere.** A patient should never be handed rows.

---

## What Eve provides

The surfaces above need three judgments, and each is a head on the model:

| Surface need | Eve head | Trainable |
|---|---|---|
| Rank the panel — who actually needs attention | **acuity** | 471 Sentry verdicts |
| Is the briefing itself grounded? | **grounding** | 150 holds + synthetic |
| Which patients are drifting? | **trajectory** | needs a cohort |
| Would this clinician dismiss this? | **override** | `provider_corrections` = 0 |

The summary is where grounding matters most and is currently unchecked: **a hallucinated
briefing is worse than a hallucinated chat reply**, because a clinician acts on it without
seeing the underlying turn. Any generated summary should pass the grounding head before it
is shown — that is Eve's clearest product role inside Iris.

Ranking is the other one. Today the panel would sort by recency or severity string. Eve's
acuity head replaces that with a learned ordering, which is precisely the difference
between "85 escalations" and "these three."

---

## Order

1. ~~Surface the briefing on the provider dashboard~~ — **done**, `/provider/panel`
2. ~~Panel strip as an alternative view, list retained behind a toggle~~ — **done**
3. Agent-backed search — **wired**; re-projecting the strip from the answer is still to do
4. Patient weekly summary — not started
5. Eve acuity head → real ranking; grounding head → verified summaries

---

## What building it proved

The argument above was that this is a presentation problem. Half true. Wiring the surface
to real data exposed four backend defects that no amount of UI work would have fixed, and
each one had been invisible because nothing rendered the output:

- Every provider question **created a blank patient row**, so the roster inflated itself.
- Two N+1 queries. The second mattered most: forced tools ran *inside* the agent's 10s
  budget, so `get_attention_needed` consumed the whole turn and every provider question
  returned the fallback string. The pipeline looked functional and answered nothing.
- "anyone I haven't spoken to in 10 days" matched no intent. Iris said *"I can't filter by
  that"* while holding exactly that data.

The lesson for the rest of this plan: **a capability that is never rendered is a capability
nobody has verified.** `get_daily_digest`, `generate_intelligence_pack` and
`runWeeklyPatternDetection` are all still unrendered, and should be assumed broken in the
same way until something displays them.

One more, which changes the ranking argument: the tool handed the model 150 inactivity rows
and the model answered with 150 rows. Truncating the payload to the 8 longest-silent — and
reporting the rest as a count — was what turned the answer into prose. **Ranking is not a
presentation step; it decides what the model can say.** That is the case for Eve's acuity
head, made concrete.
