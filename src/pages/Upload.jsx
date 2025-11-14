import { useCallback, useEffect, useRef, useState } from 'react';
import { Inbox, Loader2, CheckCircle2, AlertTriangle, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@components/ui/Button.jsx';
import { useMeetings } from '@hooks/useMeetings.js';
import { electronAPI } from '@utils/electron.js';
import { summarizeTranscript } from '@services/llm.js';
import { indexMeetingEmbeddings } from '@services/embeddings.js';

const acceptedFormats = ['.mp4', '.webm', '.wav', '.m4a'];

const Upload = () => {
  const navigate = useNavigate();
  const { refresh } = useMeetings();
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [status, setStatus] = useState({
    message: 'Drop a file to begin transcription',
    stage: 'idle',
    percent: 0,
  });
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState(null);
  const meetingIdRef = useRef(null);
  const processingRef = useRef(false);

  const pushLog = useCallback((message, meta = {}) => {
    setLogs((previous) => [
      ...previous,
      {
        id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
        message,
        timestamp: Date.now(),
        ...meta,
      },
    ]);
  }, []);

  useEffect(() => {
    const unsubscribe =
      electronAPI.onTranscriptionProgress?.((progress) => {
        if (!processingRef.current) return;
        if (!progress) return;

        if (progress.meetingId && !meetingIdRef.current) {
          meetingIdRef.current = progress.meetingId;
        }

        if (meetingIdRef.current && progress.meetingId && progress.meetingId !== meetingIdRef.current) {
          return;
        }

        const { message, percent, stage } = progress;
        setStatus((previous) => ({
          ...previous,
          message: message ?? previous.message,
          percent: percent ?? previous.percent,
          stage: stage ?? previous.stage,
        }));
        if (message) {
          pushLog(message, { source: 'whisper' });
        }
      }) ?? (() => undefined);

    return () => unsubscribe?.();
  }, [pushLog]);

  const resetState = useCallback(() => {
    setLogs([]);
    setError(null);
    setStatus({
      message: 'Drop a file to begin transcription',
      stage: 'idle',
      percent: 0,
    });
  }, []);

  const processFile = useCallback(async (file) => {
    if (!file) return;
    setProcessing(true);
    setError(null);
    setLogs([]);
    setStatus({
      message: `Processing ${file.name}...`,
      percent: 5,
      stage: 'init',
    });
    meetingIdRef.current = null;
    processingRef.current = true;

    try {
      pushLog(`Queued ${file.name} for processing`, { source: 'ui' });

      const meetingDraft = await electronAPI.processRecording({
        inputPath: file.path,
        language: 'en',
      });
      if (meetingDraft?.id) {
        meetingIdRef.current = meetingDraft.id;
      }

      pushLog('Transcription completed locally.', { source: 'whisper' });
      
      let summarisation = {
        summary: 'Summary generation unavailable. Transcript saved successfully.',
        actionItems: [],
        decisions: [],
        raw: '',
      };

      try {
        setStatus({
          message: 'Generating summary with local LLM...',
          percent: 92,
          stage: 'summarize',
        });

        summarisation = await summarizeTranscript({
          transcript: meetingDraft.transcript,
          onStatus: (message) => {
            if (message) {
              pushLog(message, { source: 'llm' });
            }
          },
        });
        pushLog('Summary generated successfully.', { source: 'llm' });
      } catch (llmError) {
        console.error('Ollama summarization failed:', llmError);
        pushLog(`Summary generation failed: ${llmError.message}. Make sure Ollama is running. Saving transcript without summary.`, { source: 'error' });
        setStatus({
          message: 'Saving transcript (summary unavailable)...',
          percent: 95,
          stage: 'persist',
        });
      }

      const meetingRecord = {
        ...meetingDraft,
        summary: summarisation.summary,
        action_items: summarisation.actionItems.join('\n'),
        decisions: summarisation.decisions.join('\n'),
        summarization_model:
          import.meta.env.VITE_OLLAMA_MODEL ?? 'phi3',
        metadata: {
          ...meetingDraft.metadata,
          llm_trace: summarisation.raw,
          summarization_failed: !summarisation.raw,
          speakers: summarisation.speakers || null,
        },
      };

      setStatus({
        message: 'Saving transcript and indexing embeddings...',
        percent: 97,
        stage: 'persist',
      });

      await electronAPI.saveMeeting(meetingRecord);
      await indexMeetingEmbeddings({
        meetingId: meetingRecord.id,
        summary: summarisation.summary,
        actionItems: summarisation.actionItems,
        decisions: summarisation.decisions,
        transcript: meetingRecord.transcript,
      });

      pushLog('Meeting saved locally.', { source: 'db' });
      setStatus({
        message: 'All done! Opening transcript...',
        percent: 100,
        stage: 'complete',
      });

      await refresh();

      setTimeout(() => {
        navigate(`/transcripts/${meetingRecord.id}`);
        resetState();
      }, 500);
    } catch (processingError) {
      console.error(processingError);
      setError(
        processingError?.message ??
          'Failed to process file. Please confirm Whisper.cpp is available locally.'
      );
      setStatus({
        message: 'Processing aborted.',
        percent: 0,
        stage: 'error',
      });
    } finally {
      setProcessing(false);
      processingRef.current = false;
      meetingIdRef.current = null;
    }
  }, [navigate, pushLog, refresh, resetState]);

  const handleDrop = useCallback(
    async (event) => {
      event.preventDefault();
      setIsDragging(false);
      const file = event.dataTransfer?.files?.[0];
      await processFile(file);
    },
    [processFile]
  );

  const handleDragOver = (event) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleBrowse = async () => {
    try {
      const filePath = await electronAPI.showOpenFileDialog();
      if (filePath) {
        // Create a file-like object from the path
        const file = {
          path: filePath,
          name: filePath.split(/[/\\]/).pop(),
        };
        await processFile(file);
      }
    } catch (error) {
      console.error('Failed to open file dialog', error);
      setError('Failed to open file picker. Please try again.');
    }
  };

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-8">
      <header className="space-y-2">
        <h3 className="text-xl font-semibold">Upload & Process Meeting</h3>
        <p className="text-sm text-muted-foreground">
          Supported formats: {acceptedFormats.join(', ')}. Your audio is processed locally with Whisper.cpp and
          never leaves your device.
        </p>
      </header>

      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={`flex min-h-[280px] flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-card/80 text-center transition ${
          isDragging ? 'border-primary bg-primary/10' : 'border-muted'
        }`}
      >
        <Inbox className="h-14 w-14 text-primary" />
        <p className="mt-4 text-lg font-semibold">Drag & drop your meeting recording</p>
        <p className="text-sm text-muted-foreground">or click the button below to browse</p>
        <div className="mt-6 flex gap-3">
          <Button onClick={handleBrowse}>Select file</Button>
          <Button variant="outline" disabled>
            Import from folder
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-xl border bg-card/80 px-4 py-3 text-sm text-muted-foreground">
        {processing ? (
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
        ) : status.stage === 'complete' ? (
          <CheckCircle2 className="h-4 w-4 text-green-500" />
        ) : status.stage === 'error' ? (
          <AlertTriangle className="h-4 w-4 text-destructive" />
        ) : (
          <Sparkles className="h-4 w-4 text-primary" />
        )}
        <span>{status.message}</span>
      </div>

      {(processing || logs.length > 0) && (
        <div className="rounded-xl border bg-card/70 p-4">
          <div className="flex items-center justify-between text-xs uppercase tracking-wide text-muted-foreground">
            <span>Processing status</span>
            <span>{Math.round(status.percent ?? 0)}%</span>
          </div>
          <div className="mt-3 max-h-60 space-y-2 overflow-y-auto text-sm">
            {logs.length ? (
              logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-md bg-background/80 px-3 py-2 text-muted-foreground"
                >
                  {log.message}
                </div>
              ))
            ) : (
              <div className="rounded-md bg-background/60 px-3 py-2 text-muted-foreground">
                Waiting for pipeline updates...
              </div>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}
    </section>
  );
};

export default Upload;
