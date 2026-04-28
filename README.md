# Model Router Playground

Free dev tool. Paste a prompt, set a budget. Fan-out to Claude, GPT and Gemini in parallel and see latency, cost and outputs side by side.

Doubles as a live demo for the "stop coupling to one model" narrative.

## Stack

Next.js 16 App Router, TypeScript, Tailwind v4 (dark, mobile-first), Neon Postgres for run history, Vercel.

## Local dev

```
npm install
cp .env.example .env.local  # fill in keys
npm run dev
```

## Required environment

```
DATABASE_URL=postgresql://...   # Neon connection string
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
GEMINI_API_KEY=...
```

You only need one of the provider keys to use the playground; missing providers are shown as "no key" in the UI.

## Optional environment

Override model names and pricing if defaults drift:

```
ANTHROPIC_MODEL=claude-opus-4-7
OPENAI_MODEL=gpt-5.5
GEMINI_MODEL=gemini-3.0-pro
ANTHROPIC_INPUT_COST=15     # USD per 1M input tokens
ANTHROPIC_OUTPUT_COST=75
OPENAI_INPUT_COST=5
OPENAI_OUTPUT_COST=15
GEMINI_INPUT_COST=7
GEMINI_OUTPUT_COST=21
```

## Routes

- `GET /` - playground UI
- `GET /api/providers` - configured providers and pricing
- `POST /api/run` - run a prompt across enabled providers
- `GET /api/history?limit=20` - recent runs with metadata
- `GET /api/snippet` - the copy-paste TypeScript router

## Drop-in snippet

The "Copy the routing snippet" button hands back a single self-contained TypeScript file that uses fetch only (no SDKs) and tries providers in priority order, skipping any whose estimated cost exceeds the budget.

## Schema

`mr_runs` and `mr_results`. Created on first request via `ensureDb()`. No init endpoint.
