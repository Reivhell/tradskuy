# Tradskuy — AI and Privacy Policy

## 1. AI's role

AI is an optional reviewer of recorded trading behavior. It is not the source of financial facts, not an execution engine, and not a substitute for the user's own journal.

The backend is responsible for all calculations. AI receives computed metrics and selected text, then explains patterns and raises questions for reflection.

## 2. When data may be sent

Send data to OpenRouter only after the user explicitly requests a report. Do not silently send trade history on page load, background sync, or account connection.

## 3. Minimum context

A review request may include:

- selected period;
- selected account scope and currency metadata;
- backend-computed trade count, net PnL, win rate, profit factor, and other explicitly selected metrics;
- grouped results by symbol/setup/session when the sample supports them;
- journal entry reasons and evaluations for the selected positions;
- counts of missing journal fields and other data-quality warnings.

Do not include:

- broker passwords;
- Exness Personal Area credentials;
- connector tokens;
- Supabase keys;
- OpenRouter keys;
- raw terminal files;
- unrelated account identifiers or personal data;
- full raw MT5 payloads unless an explicit diagnostic feature is separately designed and approved.

## 4. Grounding rules

- Never invent an entry reason, trading setup, emotion, rule violation, or market condition.
- If the journal is empty, state that evidence is unavailable.
- If the sample is small, label conclusions as tentative.
- Do not present correlation as causation.
- Do not claim a setup is statistically superior without adequate sample size and consistent tagging.
- Never recalculate a displayed metric inside the model. Use the backend value verbatim.
- AI reports must cite their period and selected account/symbol scope within the report metadata.
- AI cannot update MT5 records, journals, tags, positions, or sync cursors.

## 5. Report structure

Suggested structured response:

1. **Overview** — period and sample size, then key metrics supplied by backend.
2. **What worked** — patterns supported by the available tagged/journaled sample.
3. **What to review** — possible weaknesses or outliers; distinguish facts from hypotheses.
4. **Data quality** — missing reason, missing setup, incomplete history, and small samples.
5. **Reflection prompts** — concise questions the user can answer in the journal.

## 6. Provider and model handling

- Keep OpenRouter credentials on the server only.
- Model IDs must be configurable.
- Verify current model availability and free-tier policies during implementation and periodically afterward.
- Handle rate limits, exhausted free quotas, provider timeouts, unavailable models, and invalid outputs.
- Do not promise that a model will remain free.
- Store model ID, prompt version, selected period, report status, and usage metadata if returned.

## 7. Retention and user control

- Keep saved reports within the user's private account.
- Provide delete behavior for reports if desired; deleting a report must not delete source trades or journals.
- Avoid retaining unnecessary raw prompt copies if the structured report metadata is sufficient.
- Provide a clear notice that the selected metrics and journal notes are sent to the configured AI provider when generating a report.
