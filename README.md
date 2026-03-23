# Repro #2086 – Subagent Streaming Data Incomplete in React `useStream`

Minimal reproduction for [langchain-ai/deepagents#2086](https://github.com/langchain-ai/deepagents/issues/2086).

This version uses a thin FastAPI SSE layer instead of `langgraph dev`, so the
frontend consumes a direct `deepagents` stream over HTTP rather than the
LangGraph dev server's hidden transport adapter.

## Problem

When using Python `deepagents` with React `useStream(...)` and `streamSubgraphs: true` / `filterSubagentMessages: true`:

- `stream.subagents` stays empty
- `stream.activeSubagents` stays empty
- `stream.getSubagentsByMessage(messageId)` may briefly contain data during the streamed turn, then disappears
- The frontend cannot render subagent progress from the native stream object

## Project Structure

```
repro-2086/
├── server/
│   ├── agent.py            # Deep agent with a "worker" subagent
│   ├── main.py             # FastAPI SSE bridge for agent.astream(...)
│   ├── langgraph.json      # Left here for reference; unused by the repro
│   ├── requirements.txt    # Python dependencies
│   └── .env.example        # Required env vars
├── frontend/
│   ├── package.json
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx         # Debug UI with subagent introspection
│   │   └── App.css
│   ├── index.html
│   ├── vite.config.ts
│   └── tsconfig.json
└── README.md
```

## Prerequisites

- Python >= 3.11 (deepagents requires it)
- Node.js >= 18
- [uv](https://docs.astral.sh/uv/) (recommended) or pip
- An OpenAI API key
- A LangSmith API key (free at https://smith.langchain.com)

## Setup

### 1. Server

```bash
cd server

# Copy env file and fill in your keys
cp .env.example .env

# Create a virtual environment with Python 3.11+ and install deps
uv venv --python 3.11 .venv
source .venv/bin/activate
uv pip install -r requirements.txt
```

### 2. Frontend

```bash
cd frontend

# Install dependencies
npm install
```

## Run

Open two terminals.

### Terminal 1: start the FastAPI server

```bash
cd server
uv run uvicorn main:app --reload --port 8000
```

The server will start at `http://localhost:8000`.

### Terminal 2: start the frontend

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser.

## Reproducing the Bug

1. Start the server with `uv run uvicorn main:app --reload --port 8000`.
2. Start the frontend with `npm run dev`.
3. Open `http://localhost:5173`.
4. In the chat input, submit this exact prompt:

   ```text
   Use the worker subagent once and return the number.
   ```

5. Click **Send** and watch the **Debug Panel** on the right side.
6. Observe:
   - `stream.subagents.size` stays at **0** (shown in red)
   - `stream.activeSubagents.length` stays at **0** (shown in red)
   - `getSubagentsByMessage(...)` stays empty
   - The **Verdict** section confirms the bug when no subagent data is captured
   - Debug snapshots are taken every 500ms during the run and logged with timestamps

### Expected

At least one of these should be true while the subagent is running:

- `stream.subagents` contains the delegated subagent(s)
- `stream.activeSubagents` reflects the active delegated subagent
- Subagent data remains stably attached to the final parent AI message via `getSubagentsByMessage`

### Actual

- `stream.subagents` remains empty
- `stream.activeSubagents` remains empty
- Only `getSubagentsByMessage(...)` may briefly contain data
- After the run completes, message-linked subagent data may also disappear

## Environment

### Server
- Python >= 3.11 (tested with 3.11.14)
- `deepagents==0.4.12`
- `fastapi`
- `langgraph==1.1.3`
- `langchain-openai==1.1.11`

### Frontend
- `langchain@^1.2.35`
- `@langchain/langgraph-sdk@^1.7.5`
- `@langchain/react@^0.2.0`
- `react@^19.2.3`
