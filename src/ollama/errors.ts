export class OllamaUnreachableError extends Error {
  constructor(message = 'Ollama is unreachable') {
    super(message);
    this.name = 'OllamaUnreachableError';
  }
}

export class OllamaCorsError extends Error {
  constructor(message = 'Ollama blocked the request (CORS). Set OLLAMA_ORIGINS=app://obsidian.md and restart Ollama.') {
    super(message);
    this.name = 'OllamaCorsError';
  }
}

export class OllamaResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OllamaResponseError';
  }
}
