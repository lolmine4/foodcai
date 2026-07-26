# AI Rules

## Default model

Vision default: `google/gemini-2.5-flash` (Gemini 2.5 Flash).

## Fallback chains

Fallbacks apply only when model selection is `auto`. A manually selected model must
always be called by itself.

Photo Analysis and Nutrition Label:

1. `google/gemini-2.5-flash`
2. `google/gemini-3.5-flash-lite`

Gemini 3.5 Flash Lite is used only after provider unavailability, rate limiting,
timeout, overload, or no available endpoint. Invalid input, authentication,
credits, moderation, and malformed JSON do not advance the fallback chain.

Food Text, AI Coach, and Weekly Analysis:

1. `google/gemini-3.5-flash-lite`
2. `google/gemini-2.5-flash`
3. `nvidia/nemotron-3-ultra-550b-a55b:free`
4. `google/gemma-4-31b-it:free`
5. `openai/gpt-oss-20b:free`

Food Refinement:

1. `google/gemini-2.5-flash`
2. `google/gemini-3.5-flash-lite`

Connection Test:

1. `google/gemini-3.5-flash-lite`
2. `google/gemini-2.5-flash`
3. `nvidia/nemotron-3-ultra-550b-a55b:free`
4. `google/gemma-4-31b-it:free`
5. `nvidia/nemotron-3-super-120b-a12b:free`
6. `openai/gpt-oss-20b:free`

Fast Fallback:

1. `nvidia/nemotron-3-super-120b-a12b:free`
2. `openai/gpt-oss-20b:free`

## Cost optimization

- Reuse the previous analysis JSON for refinement.
- Reuse the original image, previous JSON, and user correction in one refinement request.
- Apply weight, quantity, servings, nutrition, and deletion changes locally.
- Search the local food catalog before using AI to add a product.
- Prefer one AI request and recalculate totals locally.
- Repair malformed JSON locally; initial analysis may retry the same model once.

## JSON schema

Food analysis must include the dish name, cooking method, ingredients, products,
estimated weight, nutrition totals, and a 0-100 confidence value for every product.
Values below 70 must be presented to the user as low confidence.

## Logging

Write structured JSON logs for model selection, request duration, token usage,
JSON validation, and retry reasons. Never log API keys or image contents.


Never introduce new database columns, tables, API fields, configuration keys or environment variables unless explicitly requested.

Always inspect the existing schema first.

If a required field does not exist, stop and explain instead of inventing one.


Never introduce new database columns, API fields, JSON fields, environment variables or configuration keys unless explicitly requested.

Always inspect the existing implementation first.

When using Supabase, verify that every referenced column already exists.

Before finishing, search the repository for every newly introduced identifier and ensure it is valid.


## AI Response Rules

- Always request structured JSON only.
- Never ask the model for explanations unless the UI needs them.
- Never ask the model to explain its reasoning.
- Keep prompts under the minimum length required.
- Keep responses under the minimum length required.
- Minimize input and output tokens.
- Prefer local calculations over AI.
- Call AI only when semantic understanding is required.



## Completion Checklist (Mandatory)

Before claiming the task is complete, the agent MUST verify:

- The application starts without runtime errors.
- The browser UI loads correctly.
- The requested feature works.
- All Supabase columns referenced by the code exist.
- Search returns zero matches for newly introduced identifiers.
- No placeholder variables remain.
- No undefined variables remain.
- No invented database fields remain.

If any check fails, DO NOT finish the task.



Never report success based only on a successful build.

The task is complete only after runtime verification succeeds.