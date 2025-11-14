# Ollama Setup for EchoMeet

EchoMeet uses Ollama for local LLM inference (summarization and Q&A). Follow these steps to set it up:

## 1. Install Ollama

**macOS:**
```bash
brew install ollama
```

**Or download from:** https://ollama.ai/download

## 2. Start Ollama

```bash
ollama serve
```

This starts the Ollama server on `http://localhost:11434` (default).

## 3. Download a Model

EchoMeet works best with smaller, faster models. Recommended options:

**Option 1: Phi-3 (Recommended - Fast & Good Quality)**
```bash
ollama pull phi3
```

**Option 2: Llama 3.2 (Better Quality, Slightly Slower)**
```bash
ollama pull llama3.2
```

**Option 3: Mistral (Balanced)**
```bash
ollama pull mistral
```

**Option 4: TinyLlama (Fastest, Lower Quality)**
```bash
ollama pull tinyllama
```

## 4. Configure EchoMeet (Optional)

By default, EchoMeet uses `phi3`. To use a different model, set:

```bash
export VITE_OLLAMA_MODEL=llama3.2
```

Or if Ollama is running on a different URL:

```bash
export VITE_OLLAMA_BASE_URL=http://localhost:11434
```

## 5. Verify Setup

Test that Ollama is working:

```bash
ollama run phi3 "Hello, can you summarize a meeting?"
```

## Long Meeting Support

EchoMeet automatically handles long meetings (2+ hours) by:
- Chunking transcripts into manageable sections
- Summarizing each chunk separately
- Consolidating summaries into a final coherent summary
- Extracting action items and decisions across all chunks

The system can handle transcripts of any length, though processing time will increase with longer meetings.

## Troubleshooting

**Error: "Failed to generate answer. Please ensure Ollama is running."**
- Make sure `ollama serve` is running
- Check that the model is downloaded: `ollama list`
- Verify the model name matches `VITE_OLLAMA_MODEL`

**Slow Summarization:**
- Use a smaller model (phi3 or tinyllama)
- Ensure Ollama has enough RAM allocated
- Close other applications using GPU/CPU

**Model Not Found:**
- Download the model: `ollama pull <model-name>`
- Check available models: `ollama list`

