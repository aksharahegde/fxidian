<p align="center"><img src="fxidian.svg" alt="fxidian logo" width="120"></p>

# fxidian

fxidian is a minimal Obsidian chat plugin for a local Ollama model. Chat with the open note, approve edits through a diff, and create notes while brainstorming. Chats are saved as Markdown in your vault. Desktop only.

## Features

- Chat sidebar that follows your theme and fonts.
- Context chip showing the open note, with an eye toggle to include or exclude it.
- Streaming replies with collapsible reasoning (one block per thinking step, in order) and one tool pill per tool call.
- Five vault tools: read the active note, read a note, search notes, edit a note (find and replace), create a note.
- Every write opens a diff modal first. Auto-apply is off by default.
- Ask about selected text and brainstorm new notes into a configurable folder.
- Model picker, with a hint when a model cannot use tools.
- Chat history: search, reopen, open the chat file, or delete.
- Everything stays local: only your Ollama server is contacted.

## Requirements

- Obsidian desktop new enough to support WebAssembly JSPI. Otherwise the plugin shows a Notice and stays disabled.
- Ollama running locally.
- A model with tool support, for example `qwen3:8b`. Models without tools can chat but cannot read or edit notes.
- Ollama must allow the Obsidian origin: `OLLAMA_ORIGINS=app://obsidian.md`.

Set the origin for your platform, then restart Ollama.

macOS app:

```sh
launchctl setenv OLLAMA_ORIGINS "app://obsidian.md"
```

Linux (systemd): run `systemctl edit ollama.service` and add

```ini
[Service]
Environment="OLLAMA_ORIGINS=app://obsidian.md"
```

then run `systemctl daemon-reload` and `systemctl restart ollama`.

Windows: add a user environment variable `OLLAMA_ORIGINS` with the value `app://obsidian.md`, then restart Ollama.

Manual server:

```sh
OLLAMA_ORIGINS=app://obsidian.md ollama serve
```

Set `OLLAMA_CONTEXT_LENGTH` on the Ollama side as well. Ollama's OpenAI-compatible endpoint ignores `num_ctx`. fxidian reads the size Ollama actually loaded and trims notes and history to fit, so a small context means shorter notes.

## Install

With BRAT:

1. Install BRAT from community plugins.
2. Run "Add beta plugin" and enter `aksharahegde/fxidian`.
3. Enable fxidian.

Manually: download `main.js`, `manifest.json`, and `styles.css` from the latest GitHub release into `<vault>/.obsidian/plugins/fxidian/`, reload Obsidian, and enable the plugin.

## Usage

- Open the chat with the command "Open chat".
- The context chip shows the open note. Click the eye to exclude or include it. Click the name to open the note.
- Type in the composer. Enter sends, Shift+Enter adds a newline. While a reply streams, the send button becomes Stop (Esc in the composer also stops).
- When the model edits or creates a note, a diff modal opens. Enter applies, Esc rejects. The modal has a checkbox to apply future edits in this chat without asking. The Auto-apply edits setting is off by default.
- "Ask about selection" attaches the selected text to your next message.
- "Brainstorm new note" prefills the composer so the model can create a note in the brainstorm folder.
- History: Enter opens a chat, Shift+Enter opens the chat file, Shift+Backspace deletes.

## Commands

| Command | Action |
| --- | --- |
| Open chat | Open the chat view |
| New chat | Start a new chat |
| Ask about selection | Attach the editor selection to the next message |
| Brainstorm new note | Open the chat with a brainstorm prompt |
| Open chat history | Search and open saved chats |
| Open chat file | Open the Markdown file of the current chat |

No default hotkeys. Assign them in Obsidian hotkey settings.

## Settings

Connection

- Ollama base URL
- Test connection

Model

- Default model
- Temperature (0 to 2)
- Thinking: Show (default) displays the model reasoning, Hide keeps reasoning but does not display it, Off asks thinking models (for example `qwen3`) not to reason. Show and Hide apply to the next message; Off applies to new chats, opened chats, and after switching model.
- Context length (`num_ctx`, blank for the model default)

Behavior

- Auto-apply edits (off by default)
- Instructions override (blank uses the default instructions)

Files

- Chat folder (default `fxidian-chats`)
- Brainstorm folder (default `Brainstorm`)
- Autosave chats

## Chat history

Each chat is one Markdown file in the chat folder (`fxidian-chats/` by default). The frontmatter has `fxidian: chat` and a stable `id`. Files are safe to read and edit by hand. Tool calls are stored as collapsed callouts. Reasoning is not stored. A checkpoint cache lives in the plugin folder and is safe to delete.

## Privacy and safety

- Requests go only to the configured Ollama URL.
- No telemetry.
- Vault writes need your approval unless auto-apply is on.
- Tools cannot touch `.obsidian`, the chat folder, paths outside the vault, or non-Markdown files.

## Troubleshooting

- Ollama not reachable: start Ollama and check the base URL in settings, then use Test connection or Retry.
- CORS banner ("Ollama blocked the request"): set `OLLAMA_ORIGINS=app://obsidian.md` and restart Ollama.
- No models: run `ollama pull qwen3:8b`, then Retry.
- Model without tools: the chat works, but note reads, edits, and search are unavailable. Pick a tool-capable model.
- JSPI Notice: update Obsidian to a version that supports WebAssembly JSPI.

## Limitations

Out of scope: history sync, encryption, multiple providers, terminal, durable agents, mobile, and RAG or embeddings. Ollama is the only provider.

## Development

```sh
npm install
npm run dev
npm run build
npm test
npm run lint
npm run typecheck
```

The build embeds `fx-core.wasm` into `main.js`.

Release: bump the version in `manifest.json` and `package.json`, add it to `versions.json`, commit, then push a tag equal to the version (for example `0.1.0`, no `v` prefix). The release workflow runs checks and publishes `main.js`, `manifest.json`, and `styles.css`.

## License

MIT
