# EchoMeet

**EchoMeet** is a local-first, privacy-focused AI meeting companion that transcribes and summarizes your meetings entirely on your device. No data leaves your computer—everything runs locally using Whisper.cpp for transcription and Ollama (Llama3.1) for intelligent summarization.

## ✨ Features

- 🎤 **Live Audio Capture** - Record meetings directly from your microphone
- 📁 **File Upload** - Upload audio/video files (MP4, WebM, WAV, M4A) for transcription
- 🗣️ **Accurate Transcription** - Powered by Whisper.cpp with timestamped segments
- 🤖 **Intelligent Summarization** - AI-powered summaries with speaker identification, action items, and decisions
- 💬 **Q&A Chat** - Ask questions about your meetings using semantic search
- 📄 **PDF Export** - Export meeting summaries as beautifully formatted PDFs
- 🌓 **Dark/Light Mode** - Beautiful UI that adapts to your system theme
- 🔒 **100% Private** - All processing happens locally on your machine

## 🎯 Use Cases

- Meeting notes and minutes
- Interview transcriptions
- Lecture recordings
- Podcast transcriptions
- Voice memo organization
- Team meeting documentation

## 📋 Prerequisites

Before you begin, ensure you have the following installed:

### Required Software

1. **Node.js** (v18 or higher)
   - Download from [nodejs.org](https://nodejs.org/)
   - Verify: `node --version`

2. **npm** (comes with Node.js)
   - Verify: `npm --version`

3. **FFmpeg**
   - **macOS**: `brew install ffmpeg`
   - **Linux**: `sudo apt-get install ffmpeg` (Ubuntu/Debian) or `sudo yum install ffmpeg` (Fedora)
   - **Windows**: Download from [ffmpeg.org](https://ffmpeg.org/download.html)
   - Verify: `ffmpeg -version`

4. **Whisper.cpp** (Binary and Model)
   - **macOS**: `brew install whisper-cpp`
   - **Linux**: Build from source or use package manager
   - **Windows**: Download pre-built binaries or build from source
   - Verify: `whisper-cli --help` (or `whisper-cpp --help`)

5. **Ollama** (with Llama3.1:8b model)
   - Download from [ollama.ai](https://ollama.ai)
   - Install: Follow instructions for your OS
   - Pull model: `ollama pull llama3.1:8b`
   - Verify: `ollama list` should show `llama3.1:8b`

### System Requirements

- **RAM**: 16GB+ recommended (8GB minimum)
- **Storage**: ~10GB free space (for models and dependencies)
- **CPU**: Modern multi-core processor (M1/M2 Mac or equivalent)
- **OS**: macOS, Linux, or Windows

## 🚀 Installation

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd echomeet
```

### 2. Install Dependencies

```bash
npm install
```

This will:
- Install all Node.js dependencies
- Rebuild native modules (better-sqlite3) for Electron

### 3. Set Up Whisper.cpp

#### Download a Whisper Model

Download a Whisper model from [Hugging Face](https://huggingface.co/ggerganov/whisper.cpp):

**Recommended models:**
- `ggml-base.en.bin` (~140MB) - Good balance of speed and accuracy
- `ggml-small.en.bin` (~466MB) - Better accuracy, slower
- `ggml-tiny.en.bin` (~75MB) - Fastest, less accurate

**Download example:**
```bash
# Create a models directory
mkdir -p ~/whisper-models

# Download base model (recommended)
cd ~/whisper-models
wget https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin
```

#### Set Environment Variables

Add these to your shell profile (`~/.zshrc`, `~/.bashrc`, or `~/.bash_profile`):

```bash
# Whisper.cpp binary path (if not in PATH)
export WHISPER_CPP_BIN="whisper-cli"  # or full path like "/usr/local/bin/whisper-cli"

# Whisper.cpp model path (REQUIRED)
export WHISPER_CPP_MODEL="$HOME/whisper-models/ggml-base.en.bin"

# FFmpeg path (if not in PATH)
export FFMPEG_PATH="ffmpeg"  # or full path if needed
```

**Reload your shell:**
```bash
source ~/.zshrc  # or ~/.bashrc
```

**Verify:**
```bash
echo $WHISPER_CPP_MODEL
# Should show: /path/to/ggml-base.en.bin
```

### 4. Set Up Ollama

#### Install Ollama

**macOS:**
```bash
brew install ollama
```

**Linux:**
```bash
curl -fsSL https://ollama.ai/install.sh | sh
```

**Windows:**
Download installer from [ollama.ai](https://ollama.ai/download)

#### Start Ollama Server

```bash
ollama serve
```

Keep this terminal open. The server runs on `http://localhost:11434`.

#### Download Llama3.1:8b Model

In a new terminal:
```bash
ollama pull llama3.1:8b
```

This downloads ~4.5GB. Wait for completion.

**Verify:**
```bash
ollama list
# Should show: llama3.1:8b
```

### 5. (Optional) Configure Environment Variables

Create a `.env` file in the project root for custom configuration:

```bash
# .env
VITE_OLLAMA_MODEL=llama3.1:8b
VITE_OLLAMA_BASE_URL=http://localhost:11434
VITE_EMBEDDING_MODEL=Xenova/all-MiniLM-L6-v2
```

## 🏃 Running the Application

### Development Mode

1. **Start Ollama** (if not already running):
   ```bash
   ollama serve
   ```

2. **Start the app**:
   ```bash
   npm run dev
   ```

   This will:
   - Start the Vite dev server (frontend)
   - Launch Electron (desktop app)
   - Open the app window

3. **First Run:**
   - The app will check for Whisper.cpp and Ollama
   - If anything is missing, you'll see helpful error messages

### Production Build

```bash
# Build the frontend
npm run build

# The built files will be in the `dist/` directory
# Electron will automatically use these when packaged
```

## 📖 Usage Guide

### Upload a Meeting Recording

1. Click **"Upload"** in the sidebar
2. Drag and drop an audio/video file, or click to browse
3. Wait for transcription (progress shown in real-time)
4. Summary is generated automatically
5. View the meeting in the dashboard

### Live Capture

1. Click **"Live Capture"** in the sidebar
2. Click **"Start live capture"**
3. Grant microphone permissions if prompted
4. Speak into your microphone
5. Click **"Stop capture"** when done
6. Full transcription and summary will appear

### View Meeting Details

1. Click any meeting card in the dashboard
2. View **Summary** tab for overview, speakers, and action items
3. View **Transcript** tab for full transcript with timestamps
4. Use **Chat** tab to ask questions about the meeting

### Edit Meeting Title

1. Open a meeting
2. Hover over the meeting title
3. Click the edit icon (✏️)
4. Edit the title
5. Press Enter or click ✓ to save

### Export PDF

1. Open a meeting
2. Click **"Export PDF"** button in the header
3. PDF will download with full summary, speakers, and action items
4. PDF styling matches your current theme (dark/light mode)

### Delete Meeting

1. Hover over a meeting card
2. Click the trash icon (🗑️)
3. Confirm deletion
4. All data (transcript, audio, embeddings) will be permanently deleted

## 🏗️ Project Structure

```
echomeet/
├── electron/              # Electron main process
│   ├── main.js           # Main entry point, IPC handlers
│   ├── preload.cjs       # Secure bridge between main/renderer
│   ├── ffmpeg.js         # Audio extraction/conversion
│   └── pipeline/         # Processing pipeline
│       ├── index.js      # Main processing orchestration
│       └── whisper.js    # Whisper.cpp integration
├── src/                   # React frontend
│   ├── components/       # Reusable UI components
│   ├── pages/            # Main pages (Dashboard, Upload, etc.)
│   ├── hooks/            # React hooks
│   ├── services/         # Business logic (LLM, embeddings)
│   └── utils/            # Utilities (PDF export, etc.)
├── db/                    # Database layer
│   ├── index.js          # SQLite database interface
│   └── schema.js          # Database schema
├── shared/                # Shared utilities
│   └── fs.js             # File system helpers
└── package.json           # Dependencies and scripts
```

## 🛠️ Tech Stack

- **Frontend**: React 18, Vite, TailwindCSS, Radix UI
- **Desktop**: Electron 32
- **Transcription**: Whisper.cpp
- **Summarization**: Ollama + Llama3.1:8b
- **Embeddings**: Transformers.js (Xenova/all-MiniLM-L6-v2)
- **Database**: SQLite (better-sqlite3)
- **Vector Storage**: IndexedDB
- **LLM Framework**: LangChain
- **Audio Processing**: FFmpeg

## 🔧 Troubleshooting

### Whisper.cpp Not Found

**Error**: `Whisper.cpp model path missing`

**Solution**:
1. Verify Whisper.cpp is installed: `which whisper-cli`
2. Set `WHISPER_CPP_MODEL` environment variable
3. Ensure the model file exists at the specified path
4. Check file permissions: `ls -la $WHISPER_CPP_MODEL`

### Ollama Connection Failed

**Error**: `Failed to connect to Ollama`

**Solution**:
1. Ensure Ollama is running: `ollama serve`
2. Check if model is downloaded: `ollama list`
3. Verify Ollama is accessible: `curl http://localhost:11434/api/tags`
4. Check `VITE_OLLAMA_BASE_URL` in `.env` if using custom URL

### FFmpeg Errors

**Error**: `FFmpeg exited with code X`

**Solution**:
1. Verify FFmpeg is installed: `ffmpeg -version`
2. Check `FFMPEG_PATH` environment variable
3. Ensure FFmpeg is in your PATH
4. Try converting a test file manually: `ffmpeg -i input.mp4 output.wav`

### Transcription Fails

**Error**: `Whisper.cpp exited with code 3`

**Solution**:
1. Check audio file format (should be convertible to WAV)
2. Verify Whisper model file is not corrupted
3. Check available disk space
4. Try a different Whisper model (smaller/faster)

### Summary Generation Fails

**Error**: `Failed to parse LLM JSON output`

**Solution**:
1. Ensure Ollama is running and model is loaded
2. Check system RAM (Llama3.1:8b needs ~8GB)
3. Try restarting Ollama: `pkill ollama && ollama serve`
4. Check console for detailed error messages

### Database Errors

**Error**: `Database locked` or SQLite errors

**Solution**:
1. Close all instances of the app
2. Delete the database file (backup first!)
3. Restart the app (new database will be created)
4. Check file permissions on database directory

### Build Errors

**Error**: `electron-rebuild` fails

**Solution**:
```bash
# Clean and rebuild
rm -rf node_modules
npm install
npm run rebuild
```

## 🧪 Development

### Running Tests

```bash
npm run lint
```

### Rebuilding Native Modules

If you get errors about `better-sqlite3`:

```bash
npm run rebuild
```

### Debugging

- **Electron DevTools**: Automatically opens in dev mode
- **Console Logs**: Check terminal for main process logs
- **React DevTools**: Install React DevTools extension for Electron

### Environment Variables

All environment variables can be set in `.env` file:

```bash
# LLM Configuration
VITE_OLLAMA_MODEL=llama3.1:8b
VITE_OLLAMA_BASE_URL=http://localhost:11434

# Embedding Model
VITE_EMBEDDING_MODEL=Xenova/all-MiniLM-L6-v2

# Data Directory (optional)
ECHOMEET_DATA_DIR=/custom/path
```

## 📦 Building for Production

### Using electron-builder (recommended)

1. Install electron-builder:
   ```bash
   npm install --save-dev electron-builder
   ```

2. Add build config to `package.json`:
   ```json
   {
     "build": {
       "appId": "com.echomeet.app",
       "productName": "EchoMeet",
       "mac": {
         "category": "public.app-category.productivity"
       },
       "win": {
         "target": ["nsis"]
       },
       "linux": {
         "target": ["AppImage"]
       }
     }
   }
   ```

3. Build:
   ```bash
   npm run build
   npx electron-builder
   ```

**Note**: Users will still need to install Whisper.cpp, Ollama, and models separately unless you bundle them.

## 🤝 Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## 📝 License

[Add your license here]

## 🙏 Acknowledgments

- [Whisper.cpp](https://github.com/ggerganov/whisper.cpp) - Fast Whisper transcription
- [Ollama](https://ollama.ai) - Local LLM inference
- [LangChain](https://langchain.com) - LLM application framework
- [Electron](https://www.electronjs.org) - Cross-platform desktop apps
- [React](https://react.dev) - UI framework

## 📧 Support

For issues, questions, or contributions:
- Open an issue on GitHub
- Check existing issues for solutions
- Review the troubleshooting section above

---

**Made with ❤️ for privacy-conscious users who want AI-powered meeting summaries without sending data to the cloud.**

