import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@components/ui/Button.jsx';
import { Mic, Square, Radio } from 'lucide-react';
import { electronAPI } from '@utils/electron.js';
import { summarizeTranscript } from '@services/llm.js';
import { indexMeetingEmbeddings } from '@services/embeddings.js';
import { useMeetings } from '@hooks/useMeetings.js';

const DEFAULT_LANGUAGE = 'en';

const LiveCapture = () => {
  const navigate = useNavigate();
  const { refresh } = useMeetings();

  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [processing, setProcessing] = useState(false);
  const [status, setStatus] = useState({
    stage: 'idle',
    message: 'Ready to capture audio',
    percent: 0,
  });
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState(null);

  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const snippetQueueRef = useRef(Promise.resolve());
  const processingRef = useRef(false);
  const activeMeetingRef = useRef(null);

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

        if (progress.meetingId && !activeMeetingRef.current) {
          activeMeetingRef.current = progress.meetingId;
        }

        if (activeMeetingRef.current && progress.meetingId && progress.meetingId !== activeMeetingRef.current) {
          return;
        }

        setStatus((previous) => ({
          message: progress.message ?? previous.message,
          percent: progress.percent ?? previous.percent,
          stage: progress.stage ?? previous.stage,
        }));

        if (progress.message) {
          pushLog(progress.message, { source: 'whisper' });
        }
      }) ?? (() => undefined);

    return () => unsubscribe?.();
  }, [pushLog]);

  const resetState = useCallback(() => {
    setTranscript('');
    setStatus({
      stage: 'idle',
      message: 'Ready to capture audio',
      percent: 0,
    });
    setLogs([]);
    setError(null);
    activeMeetingRef.current = null;
  }, []);

  const handleSnippetTranscription = useCallback((blob) => {
    if (!blob || !blob.size) return;

    snippetQueueRef.current = snippetQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          const arrayBuffer = await blob.arrayBuffer();
          const partial = await electronAPI.transcribeSnippet({
            arrayBuffer,
            extension: 'webm',
            language: DEFAULT_LANGUAGE,
          });
          if (partial) {
            setTranscript((previous) => `${previous}\n${partial}`.trim());
            pushLog('Live snippet transcribed.', { source: 'whisper' });
          }
        } catch (snippetError) {
          console.error('Failed to transcribe live snippet', snippetError);
          pushLog('Failed to transcribe snippet chunk.', { source: 'error' });
        }
      });
  }, [pushLog]);

  const stopMediaStream = () => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    mediaRecorderRef.current = null;
  };

  const finalizeRecording = useCallback(async (mimeType = 'audio/webm') => {
    setProcessing(true);
    processingRef.current = true;
    setStatus({
      stage: 'init',
      message: 'Finalising capture...',
      percent: 10,
    });
    pushLog('Finalising capture for Whisper transcription...', { source: 'ui' });

    try {
      await snippetQueueRef.current.catch(() => undefined);

      const blob = new Blob(chunksRef.current, {
        type: mimeType,
      });
      const arrayBuffer = await blob.arrayBuffer();

      const meetingDraft = await electronAPI.processRecordingBuffer({
        arrayBuffer,
        extension: 'webm',
        language: DEFAULT_LANGUAGE,
        title: `Live capture ${new Date().toLocaleString()}`,
      });

      if (meetingDraft?.id) {
        activeMeetingRef.current = meetingDraft.id;
      }

      pushLog('Transcription completed.', { source: 'whisper' });
      setStatus({
        stage: 'summarize',
        message: 'Generating summary with local LLM...',
        percent: 92,
      });

      const summarisation = await summarizeTranscript({
        transcript: meetingDraft.transcript,
        onStatus: (message) => {
          if (message) {
            pushLog(message, { source: 'llm' });
          }
        },
      });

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
          speakers: summarisation.speakers || null,
        },
      };

      setStatus({
        stage: 'persist',
        message: 'Saving meeting and indexing embeddings...',
        percent: 97,
      });

      await electronAPI.saveMeeting(meetingRecord);
      await indexMeetingEmbeddings({
        meetingId: meetingRecord.id,
        summary: summarisation.summary,
        actionItems: summarisation.actionItems,
        decisions: summarisation.decisions,
        transcript: meetingRecord.transcript,
      });

      pushLog('Live capture saved locally.', { source: 'db' });
      setTranscript(meetingRecord.transcript);
      await refresh();

      setStatus({
        stage: 'complete',
        message: 'Capture complete! Opening transcript...',
        percent: 100,
      });

      setTimeout(() => {
        navigate(`/transcripts/${meetingRecord.id}`);
        resetState();
      }, 600);
    } catch (captureError) {
      console.error(captureError);
      setError(
        captureError?.message ??
          'Live capture failed. Confirm Whisper.cpp and FFmpeg are configured locally.'
      );
      setStatus({
        stage: 'error',
        message: 'Capture aborted.',
        percent: 0,
      });
    } finally {
      processingRef.current = false;
      setProcessing(false);
      chunksRef.current = [];
    }
  }, [navigate, pushLog, refresh, resetState]);

  const startRecording = useCallback(async () => {
    try {
      resetState();
      setIsRecording(true);
      pushLog('Initialising microphone capture...', { source: 'ui' });

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 44100,
          echoCancellation: false,
          noiseSuppression: false,
        },
      });

      mediaStreamRef.current = stream;
      const recorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus',
      });
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
          handleSnippetTranscription(event.data);
        }
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType;
        stopMediaStream();
        setIsRecording(false);
        finalizeRecording(mimeType);
      };

      recorder.start(4000);
      setStatus({
        stage: 'recording',
        message: 'Listening... live transcript will appear below.',
        percent: 25,
      });
      pushLog('Live capture started.', { source: 'ui' });
    } catch (startError) {
      console.error('Failed to start live capture', startError);
      setError(
        startError?.message ??
          'Unable to access microphone. Please grant permissions in system preferences.'
      );
      setIsRecording(false);
      stopMediaStream();
    }
  }, [finalizeRecording, handleSnippetTranscription, pushLog, resetState]);

  const stopRecording = useCallback(() => {
    if (!isRecording) return;
    pushLog('Stopping live capture...', { source: 'ui' });
    mediaRecorderRef.current?.stop();
  }, [isRecording, pushLog]);

  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
    } else {
      void startRecording();
    }
  };

  const isBusy = useMemo(() => processing || isRecording, [processing, isRecording]);

  return (
    <section className="mx-auto grid max-w-4xl gap-8">
      <header className="space-y-2">
        <h3 className="text-xl font-semibold">Live Capture</h3>
        <p className="text-sm text-muted-foreground">
          Capture microphone audio in real time. Live snippets use Whisper.cpp locally; once you stop, the full
          recording is transcribed, summarised, and saved automatically.
        </p>
      </header>

      <div className="flex flex-col gap-6 rounded-3xl border bg-card/80 p-10">
        <div className="flex items-center justify-between rounded-2xl bg-muted/50 p-6">
          <div className="flex items-center gap-4">
            <div className="rounded-full bg-primary/10 p-4 text-primary">
              <Radio className="h-6 w-6" />
            </div>
            <div>
              <h4 className="text-lg font-semibold">
                {isRecording ? 'Listening...' : processing ? 'Processing capture' : 'Ready to record'}
              </h4>
              <p className="text-sm text-muted-foreground">{status.message}</p>
            </div>
          </div>
          <Button size="lg" variant={isRecording ? 'destructive' : 'default'} onClick={toggleRecording} disabled={processing}>
            {isRecording ? (
              <span className="flex items-center gap-2">
                <Square className="h-4 w-4" /> Stop capture
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <Mic className="h-4 w-4" /> Start live capture
              </span>
            )}
          </Button>
        </div>

        <div className="min-h-[260px] rounded-2xl border border-dashed bg-background/80 p-6">
          {transcript ? (
            <div className="space-y-3">
              {transcript.split('\n').map((line, index) => (
                <p key={index} className="text-sm text-foreground">
                  {line}
                </p>
              ))}
            </div>
          ) : (
            <div className="grid h-full place-items-center text-muted-foreground">
              <p>
                {isRecording
                  ? 'Listening for audio...'
                  : processing
                    ? 'Finalising capture...'
                    : 'Live transcript will display here once you start recording.'}
              </p>
            </div>
          )}
        </div>

        {(isBusy || logs.length > 0) && (
          <div className="rounded-xl border bg-card/70 p-4">
            <div className="flex items-center justify-between text-xs uppercase tracking-wide text-muted-foreground">
              <span>Capture status</span>
              <span>{Math.round(status.percent ?? 0)}%</span>
            </div>
            <div className="mt-3 max-h-52 space-y-2 overflow-y-auto text-sm">
              {logs.length ? (
                logs.map((log) => (
                  <div key={log.id} className="rounded-md bg-background/80 px-3 py-2 text-muted-foreground">
                    {log.message}
                  </div>
                ))
              ) : (
                <div className="rounded-md bg-background/60 px-3 py-2 text-muted-foreground">
                  Waiting for activity...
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
      </div>
    </section>
  );
};

export default LiveCapture;
