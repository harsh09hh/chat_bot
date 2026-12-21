<p align="center">
  <img src="gemni-chat/public/kyro-logo.png" width="96" alt="Kyro logo" />
</p>

<h1 align="center">Kyro</h1>

<p align="center">
  <b>Every model. One calm place to think.</b><br/>
  A full-stack AI chat app: 9 LLMs in one chat, RAG memory over your past conversations,
  live web search with sources, and token-by-token streaming over SSE.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React_19-61DAFB?style=flat-square&logo=react&logoColor=black" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img src="https://img.shields.io/badge/Tailwind_CSS_4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white" />
  <img src="https://img.shields.io/badge/Express_5-000000?style=flat-square&logo=express&logoColor=white" />
  <img src="https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white" />
  <img src="https://img.shields.io/badge/Pinecone-000000?style=flat-square" />
  <img src="https://img.shields.io/badge/Vercel_AI_SDK-000000?style=flat-square&logo=vercel&logoColor=white" />
  <img src="https://img.shields.io/badge/Gemini-4285F4?style=flat-square&logo=google&logoColor=white" />
  <img src="https://img.shields.io/badge/Groq-F55036?style=flat-square" />
</p>

---

## 🎬 Demo

<!-- For an inline player: edit this file on github.com, drag docs/kyro-demo.mp4 into the editor,
     and replace the linked thumbnail below with the https://github.com/user-attachments/... link it gives you. -->
<p align="center">
  <a href="docs/kyro-demo.mp4">
    <img src="docs/demo-thumbnail.jpg" width="720" alt="Watch the 2-minute Kyro demo" />
  </a>
</p>

---

## ✨ Features

| | |
|---|---|
| 🔀 **9 models, one picker** | Gemini 3.x (Google) plus Llama, GPT-OSS and Qwen (Groq). Switch models mid-conversation and the history stays shared. |
| 🧠 **Memory across chats (RAG)** | Before each answer, Kyro runs a semantic search over your past conversations and adds the relevant ones to the prompt. |
| 🌐 **Web search with sources** | Toggle Search and the model browses the web, then shows the pages it used as clickable sources. |
| ⚡ **Real-time streaming** | Replies stream token by token over Server-Sent Events and render live as Markdown with syntax-highlighted code. |
| 📊 **Per-reply stats** | Every answer shows the model, time to first token, tokens per second and token count. |
| 📁 **Projects** | Group related chats into projects. Each chat also has a menu to pin, rename, move or delete it. |
| 🔐 **Accounts** | Sign up and log in with JWT access tokens and rotating refresh tokens. Chats are saved per user in MongoDB. |
| 🎨 **Calm UI** | A sidebar that folds into a slim icon rail, chat search, and light and dark themes. |

---

## 📸 Screenshots

<table>
  <tr>
    <td><img src="docs/chat.png" alt="Streaming answer with a code block" /></td>
    <td><img src="docs/models.png" alt="Model picker" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Streaming answers with Markdown and code</sub></td>
    <td align="center"><sub>One picker for every model</sub></td>
  </tr>
  <tr>
    <td><img src="docs/web-search.png" alt="Web search with sources" /></td>
    <td><img src="docs/memory-projects.png" alt="Memory recall and the chat menu" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Web search with sources</sub></td>
    <td align="center"><sub>Recalling an earlier chat, and the per-chat menu</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/light.png" width="70%" alt="Light theme" /><br/><sub>Light theme</sub></p>

---

## 🧩 How it works

```mermaid
flowchart LR
  UI["React client"] -- "POST /api/chat" --> API["Express API"]
  API -- "1. semantic search" --> PC[("Pinecone<br/>per-user namespace")]
  API -- "2. history" --> DB[("MongoDB")]
  API -- "3. prompt + memories" --> REG{"Provider registry"}
  REG --> G["Google Gemini"]
  REG --> Q["Groq: Llama, GPT-OSS, Qwen"]
  API == "SSE: start, memory, text, sources, done" ==> UI
  API -- "4. save exchange" --> DB
  API -- "5. embed exchange" --> PC
```

### Memory (RAG)
- Every finished exchange is stored in a **Pinecone** index with integrated embeddings (`llama-text-embed-v2`), so the server never calls an embedding model itself.
- Each user has their own **namespace**, so one user's search can never return another user's text.
- Before answering, the server fetches the **top 4** past exchanges and drops anything below a cosine similarity of **0.3**. What's left goes into the prompt as context.
- Memory is best effort: if Pinecone is slow (more than 5 s) or not configured, the chat answers without it instead of failing.

### Streaming (SSE)
`POST /api/chat` answers with `text/event-stream`. Each event is one JSON object:

| `type` | Sent when | Payload |
|---|---|---|
| `start` | the model is chosen | provider, model, `webSearch`, `conversationId` |
| `memory` | past chats were recalled | `hits` |
| `text` | each chunk of the reply | `text` |
| `sources` | web search returned pages | `sources: [{ url, title }]` |
| `done` | the reply is saved | usage, time to first token, total time, the saved conversation |
| `error` | something failed | `message`, `retryable` |

Closing the tab or pressing Stop aborts the upstream model request.

### Multi-model registry
- Each provider is one file in `server/src/providers/`. It lists its models and how to build a client with the Vercel AI SDK.
- Model ids are namespaced as `<provider>:<model>`, for example `groq:openai/gpt-oss-120b`.
- Only providers whose API key is set are enabled. The others show as greyed out in the picker.
- Errors such as a bad key, a rate limit, a retired model or a provider outage are turned into one readable message in the chat.

### Auth
- Access tokens last 15 minutes and are kept **in memory** on the client, never in `localStorage`.
- Refresh tokens live in an **HTTP-only cookie** and are **rotated** on every refresh. Each session is tracked in MongoDB. If an old, already-rotated token is replayed, it's treated as theft and every session of that user is revoked. A 10-second grace window keeps two open tabs from tripping it.
- Login and register are rate-limited.

---

## 🛠️ Tech stack

**Frontend** (`gemni-chat/`): React 19, TypeScript, Vite 7, Tailwind CSS 4, shadcn/ui + Radix, react-markdown, react-syntax-highlighter, eventsource-parser, axios.

**Backend** (`server/`): Node.js, Express 5, TypeScript, Vercel AI SDK v6 (`ai`, `@ai-sdk/google`, `@ai-sdk/groq`), Mongoose, Pinecone, JSON Web Tokens, express-rate-limit.

**Services** (all have free tiers): Google AI Studio, Groq, MongoDB Atlas, Pinecone.

---

## ⚡ Quick start

### 1. Get free keys

| Service | Where | Env var |
|---|---|---|
| Google Gemini | https://aistudio.google.com/apikey | `GEMINI_API_KEY` |
| Groq | https://console.groq.com/keys | `GROQ_API_KEY` |
| MongoDB Atlas | https://cloud.mongodb.com | `MONGO_HOST`, `MONGO_USERNAME`, `PASSWORD` (or `MONGO_URI`) |
| Pinecone (optional, for memory) | https://app.pinecone.io | `PINECONE` |

You need at least one model provider. Without Pinecone everything works except memory.

### 2. Run the server

```bash
cd server
cp .env.example .env      # fill in the keys, plus JWT_ACCESS_SECRET and JWT_REFRESH_SECRET
npm install
npm run dev               # http://localhost:3001
```

Generate the two JWT secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The Pinecone index (`chat-memory`) is created automatically the first time the server starts.

### 3. Run the client

```bash
cd gemni-chat
npm install
npm run dev               # http://localhost:5173
```

The client calls `http://localhost:3001` by default. Set `VITE_API_URL` in `gemni-chat/.env` to change it.

### Optional settings (`server/.env`)

| Variable | Default | What it does |
|---|---|---|
| `MAX_CHATS_PER_USER` | `4` | Saved chats per user |
| `MAX_MESSAGES_PER_CHAT` | `20` | User messages per chat |
| `MEMORY_MIN_SCORE` | `0.3` | Similarity cutoff for recalled chats |
| `GEMINI_WEB_SEARCH` | off | Google Search grounding for Gemini (needs a billing-enabled key) |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed client origins, comma-separated |
| `ACCESS_TOKEN_TTL_SECONDS` | `900` | Access-token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | Refresh-token lifetime |

> Web search works out of the box with the GPT-OSS models on Groq. On a free Gemini key, Google's search grounding hits its quota, so it's off by default.

---

## 🔌 API

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/health` | Status and configured providers |
| `GET` | `/api/models` | Model catalog for the picker |
| `POST` | `/api/auth/register` · `/login` · `/refresh` · `/logout` | Account and session |
| `GET` | `/api/auth/me` | The signed-in user |
| `POST` | `/api/chat` | Send a message; streams the reply over SSE |
| `GET` | `/api/conversations` | List your chats |
| `GET` · `PATCH` · `DELETE` | `/api/conversations/:id` | Read, rename / pin / move to a project, delete |
| `GET` · `POST` | `/api/projects` | List or create projects (max 20) |
| `PATCH` · `DELETE` | `/api/projects/:id` | Rename or delete a project (its chats are kept) |

`POST /api/chat` body:

```json
{
  "message": "What's new in React 19?",
  "modelId": "groq:openai/gpt-oss-120b",
  "conversationId": "optional, omit to start a new chat",
  "webSearch": true
}
```

---

## ➕ Adding a provider

1. Create `server/src/providers/<name>.ts` exporting a `ProviderDefinition`: an id, a display name, the env var for its key, its model list and a `create(apiKey)` that returns a Vercel AI SDK model.
2. Add it to `PROVIDERS` in `server/src/providers/registry.ts`.
3. Add the env var to `server/.env.example`.

Any OpenAI-compatible endpoint (OpenRouter, Cerebras, NVIDIA NIM, …) can use `@ai-sdk/openai-compatible` with a custom `baseURL`.

---

## 📂 Project structure

```
chat_bot/
├── gemni-chat/                  # React client
│   ├── public/kyro-logo.png
│   └── src/
│       ├── App.tsx              # layout, sidebar / rail, routing between chats
│       ├── components/          # ChatBox, ModelSelector, Sidebarbox, SidebarRail, AuthScreen, Markdown, ui/
│       ├── hooks/               # useConversations, useProjects
│       └── lib/                 # chat.ts (SSE client), http.ts (axios + token refresh), conversations, projects, theme
├── server/                      # Express API
│   └── src/
│       ├── index.ts             # app setup, /api/models, /api/health
│       ├── config.ts            # env loading and limits
│       ├── memory.ts            # Pinecone recall and storage
│       ├── auth/                # JWT tokens and middleware
│       ├── models/              # User, RefreshSession, Conversation, Message, Project
│       ├── providers/           # registry + Google and Groq adapters
│       └── routes/              # auth, chat (SSE), conversations, projects
└── docs/                        # demo video, thumbnail and screenshots
```
