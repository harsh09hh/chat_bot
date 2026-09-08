<h1 align="center">🧠 Multi-LLM Chatbot App</h1>

<p align="center">
  <img src="https://img.shields.io/badge/REACT-61DAFB?style=flat-square&logo=react&logoColor=black" />
  <img src="https://img.shields.io/badge/TAILWINDCSS-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white" />
  <img src="https://img.shields.io/badge/SHADCN_UI-9333EA?style=flat-square" />
  <img src="https://img.shields.io/badge/EXPRESS.JS-000000?style=flat-square&logo=express&logoColor=white" />
  <img src="https://img.shields.io/badge/VERCEL_AI_SDK-000000?style=flat-square&logo=vercel&logoColor=white" />
  <img src="https://img.shields.io/badge/GEMINI-4285F4?style=flat-square&logo=google&logoColor=white" />
  <img src="https://img.shields.io/badge/GROQ-F55036?style=flat-square" />
</p>

---

## 🚀 Overview
**Multi-LLM Chatbot App** is a streaming chat UI backed by a small **provider registry**. The frontend asks the server which models exist, the user picks one, and every turn of the conversation can go to a different provider while the history stays shared.

Providers today: **Google Gemini** and **Groq** (Llama, GPT-OSS, Qwen). Both have free tiers with no card required. Adding a provider is one file on the server; the UI picks it up automatically.

---

## ✨ Screenshots

<div align="center">
  <img src="https://github.com/harsh09hh/chat_bot/blob/66ef795edd639ff1e5a01a5a7d1e680ae366fd6e/home.png" width="600" />
</div>

<br/><br/>

<div align="center">
  <img src="https://github.com/harsh09hh/chat_bot/blob/66ef795edd639ff1e5a01a5a7d1e680ae366fd6e/exg.png" width="600" />
</div>

---

## ✨ Features
- 🔄 **Multi-provider switching** — Gemini and Groq models in one selector, grouped by provider
- 🧩 **Provider registry** — providers register their models and how to build a client; the server only enables the ones whose API key is set
- 📤 **Streaming responses** — Server-Sent Events with newline-safe JSON deltas, rendered live as Markdown
- 📊 **Per-reply metadata** — every answer shows which provider/model produced it, time to first token, total time and output tokens
- ⚠️ **Normalised errors** — invalid key, rate limit, retired model and provider outages surface as one readable message in the chat
- 🛑 **Client abort** — closing the tab mid-reply cancels the upstream request

---

## 🛠️ Tech Stack

### 🎨 Frontend (`gemni-chat/`)
- **React 19 + Vite** – UI
- **Tailwind CSS 4** + **ShadCN/UI** – styling and primitives
- **react-markdown** + **react-syntax-highlighter** – rendering replies
- **eventsource-parser** – parsing the SSE stream

### ⚙️ Backend (`server/`)
- **Express 5** – HTTP server
- **Vercel AI SDK v6** (`ai`) – one `streamText` call for every provider
- **`@ai-sdk/google`**, **`@ai-sdk/groq`** – provider adapters

---

## ⚡ Quick start

### 1. Get free API keys
| Provider | Key | Env var |
|---|---|---|
| Google AI Studio (Gemini) | https://aistudio.google.com/apikey | `GEMINI_API_KEY` |
| Groq | https://console.groq.com/keys | `GROQ_API_KEY` |

You need at least one. Models from providers without a key show up greyed out in the UI.

### 2. Configure and run the server
```bash
cd server
cp .env.example .env      # then paste your keys into .env
npm install
npm run dev               # http://localhost:3001
```
On start the server logs which providers are configured:
```
[providers] Google: 4 models (GEMINI_API_KEY set)
[providers] Groq: not configured. Set GROQ_API_KEY in server/.env (get a key at https://console.groq.com/keys)
Server running on http://localhost:3001
```

### 3. Run the frontend
```bash
cd gemni-chat
npm install
npm run dev               # http://localhost:5173
```
The frontend talks to `http://localhost:3001` by default. Set `VITE_API_URL` in `gemni-chat/.env` to point elsewhere.

---

## 🔌 API

### `GET /api/models`
Returns the catalog the UI renders. Model ids are namespaced as `<provider>:<model>` so the same model served by two providers never collides.
```json
{
  "providers": [{ "id": "google", "name": "Google", "envVar": "GEMINI_API_KEY", "configured": true, "modelCount": 4 }],
  "models": [{ "id": "google:gemini-3.5-flash-lite", "name": "Gemini 3.5 Flash Lite", "contextWindow": 1048576, "available": true }]
}
```

### `POST /api/chat`
```json
{ "modelId": "groq:llama-3.3-70b-versatile",
  "messages": [{ "role": "user", "content": "Hello" }] }
```
Responds with `text/event-stream`. Each event is `data: <json>` with a `type`:

| type | payload |
|---|---|
| `start` | `provider, providerName, model, modelName` |
| `text` | `text` – a delta, newlines preserved |
| `done` | `finishReason, usage {inputTokens, outputTokens, reasoningTokens}, ttftMs, totalMs` |
| `error` | `message, status?, retryable` |

Bad requests (unknown model, malformed messages) return a normal JSON `400`; a model whose provider has no key returns `503`.

### `GET /api/health`
`{ ok: true, providers: [...] }`

---

## ➕ Adding a provider
1. Create `server/src/providers/<name>.ts` exporting a `ProviderDefinition`: id, display name, the env var for its key, its model list, and a `create(apiKey)` that returns a Vercel AI SDK model factory.
2. Add it to the `PROVIDERS` array in `server/src/providers/registry.ts`.
3. Add the env var to `.env.example`.

Any OpenAI-compatible endpoint (Cerebras, OpenRouter, NVIDIA NIM, …) can use `@ai-sdk/openai-compatible` with a custom `baseURL`.

---

## 📂 Folder Structure

```bash
chat_bot/
├── gemni-chat/                 # React frontend
│   └── src/
│       ├── components/         # ChatBox, ModelSelector, Markdown, ...
│       └── lib/chat.ts         # fetchModels() + streamChat() SSE client
├── server/                     # Express backend
│   └── src/
│       ├── index.ts            # /api/models, /api/chat, error normalisation
│       ├── config.ts           # env loading
│       └── providers/
│           ├── types.ts        # ProviderDefinition / ModelInfo contracts
│           ├── registry.ts     # key-gated registry, "<provider>:<model>" refs
│           ├── google.ts       # Gemini adapter + model catalog
│           └── groq.ts         # Groq adapter + model catalog
└── README.md
```
