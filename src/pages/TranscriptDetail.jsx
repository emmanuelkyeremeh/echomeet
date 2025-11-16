import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import * as Tabs from '@radix-ui/react-tabs';
import { Input } from '@components/ui/Input.jsx';
import { Button } from '@components/ui/Button.jsx';
import { useMeeting } from '@hooks/useMeeting.js';
import { answerMeetingQuestion } from '@services/llm.js';
import { retrieveMeetingContext } from '@services/embeddings.js';
import { exportMeetingSummaryPDF } from '@utils/pdf.js';
import { useTheme } from '@hooks/useTheme.js';
import { Download, Edit2, Check, X } from 'lucide-react';
import { electronAPI } from '@utils/electron.js';

const TranscriptDetail = () => {
  const { id } = useParams();
  const { meeting, loading, refresh } = useMeeting(id);
  const { theme } = useTheme();
  const [chatHistory, setChatHistory] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [thinking, setThinking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);

  const actionItems = useMemo(() => {
    if (!meeting?.action_items) return [];
    // Handle both string and object formats
    const items = typeof meeting.action_items === 'string' 
      ? meeting.action_items.split(/;|\n/)
      : Array.isArray(meeting.action_items)
      ? meeting.action_items
      : [];
    
    return items
      .map((item) => {
        // Convert objects to strings
        if (typeof item === 'object' && item !== null) {
          return item?.text || item?.item || JSON.stringify(item);
        }
        return String(item).trim();
      })
      .filter(Boolean);
  }, [meeting?.action_items]);

  useEffect(() => {
    setChatHistory([]);
  }, [id]);

  useEffect(() => {
    if (meeting?.title) {
      setEditedTitle(meeting.title);
    }
  }, [meeting?.title]);

  const handleStartEditTitle = () => {
    setEditedTitle(meeting?.title || '');
    setIsEditingTitle(true);
  };

  const handleCancelEditTitle = () => {
    setEditedTitle(meeting?.title || '');
    setIsEditingTitle(false);
  };

  const handleSaveTitle = async () => {
    if (!meeting || !editedTitle.trim()) {
      handleCancelEditTitle();
      return;
    }

    if (editedTitle.trim() === meeting.title) {
      setIsEditingTitle(false);
      return;
    }

    setSavingTitle(true);
    try {
      const updatedMeeting = {
        ...meeting,
        title: editedTitle.trim(),
      };
      await electronAPI.saveMeeting(updatedMeeting);
      await refresh();
      setIsEditingTitle(false);
    } catch (error) {
      console.error('Failed to save meeting title:', error);
      alert('Failed to save meeting title. Please try again.');
    } finally {
      setSavingTitle(false);
    }
  };

  const handleTitleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveTitle();
    } else if (e.key === 'Escape') {
      handleCancelEditTitle();
    }
  };

  const handleAsk = async (event) => {
    event.preventDefault();
    if (!prompt.trim()) return;

    const userMessage = { role: 'user', content: prompt };
    const placeholder = { role: 'assistant', content: 'Thinking...' };
    setChatHistory((history) => [...history, userMessage, placeholder]);
    setPrompt('');
    setThinking(true);
    setStatusMessage('Retrieving context...');

    try {
      const contextChunks = await retrieveMeetingContext(id, prompt, { topK: 4 });
      const context = [
        meeting?.summary ? `Summary:\n${meeting.summary}` : '',
        ...(contextChunks ?? []),
      ].filter(Boolean);

      setStatusMessage('Generating answer with local LLM...');

      const answer = await answerMeetingQuestion({
        question: prompt,
        context,
        onStatus: (message) => {
          if (message) {
            setStatusMessage(message);
          }
        },
      });

      setChatHistory((history) => {
        const updated = [...history];
        updated[updated.length - 1] = { role: 'assistant', content: answer };
        return updated;
      });
    } catch (error) {
      console.error('Failed to generate answer', error);
      setChatHistory((history) => {
        const updated = [...history];
        updated[updated.length - 1] = {
          role: 'assistant',
          content:
            'Something went wrong while generating a response. Please ensure the local LLM model is available and try again.',
        };
        return updated;
      });
    } finally {
      setThinking(false);
      setStatusMessage('');
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-dashed bg-card/60 p-10 text-center text-sm text-muted-foreground">
        Loading meeting...
      </div>
    );
  }

  if (!meeting) {
    return (
      <div className="rounded-xl border border-dashed bg-card/60 p-10 text-center text-sm text-muted-foreground">
        Meeting not found. Please return to the dashboard.
      </div>
    );
  }

  return (
    <section className="grid gap-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          {isEditingTitle ? (
            <div className="flex items-center gap-2">
              <Input
                value={editedTitle}
                onChange={(e) => setEditedTitle(e.target.value)}
                onKeyDown={handleTitleKeyDown}
                disabled={savingTitle}
                className="text-2xl font-semibold h-auto py-1"
                autoFocus
              />
              <Button
                size="sm"
                variant="ghost"
                onClick={handleSaveTitle}
                disabled={savingTitle || !editedTitle.trim()}
                className="h-8 w-8 p-0"
              >
                <Check className="h-4 w-4" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={handleCancelEditTitle}
                disabled={savingTitle}
                className="h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 group">
              <h3 className="text-2xl font-semibold text-foreground">{meeting.title}</h3>
              <button
                onClick={handleStartEditTitle}
                className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                title="Edit meeting title"
              >
                <Edit2 className="h-4 w-4" />
              </button>
            </div>
          )}
          <p className="text-sm text-muted-foreground">Summary, transcript, and conversational insights.</p>
        </div>
        <Button 
          variant="outline" 
          onClick={() => {
            if (meeting) {
              exportMeetingSummaryPDF(meeting, { theme });
            }
          }}
          className="flex items-center gap-2"
        >
          <Download className="h-4 w-4" />
          Export PDF
        </Button>
      </header>

      <Tabs.Root defaultValue="summary" className="grid gap-6">
        <Tabs.List className="flex w-full gap-2 rounded-lg border bg-card/80 p-2">
          {[
            { value: 'summary', label: 'Summary' },
            { value: 'transcript', label: 'Transcript' },
            { value: 'chat', label: 'Chat' },
          ].map((tab) => (
            <Tabs.Trigger
              key={tab.value}
              value={tab.value}
              className="flex-1 rounded-md px-4 py-2 text-sm font-medium text-muted-foreground transition data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow"
            >
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="summary" className="rounded-xl border bg-card/80 p-6">
          <h4 className="text-lg font-semibold">Meeting overview</h4>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{meeting.summary}</p>
          
          {/* Speakers Section */}
          {meeting.metadata?.speakers && Array.isArray(meeting.metadata.speakers) && meeting.metadata.speakers.length > 0 && (
            <div className="mt-6 space-y-4">
              <h5 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Participants</h5>
              {meeting.metadata.speakers.map((speaker, index) => (
                <div key={index} className="rounded-lg border bg-muted/30 p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h6 className="font-semibold text-foreground">
                        {speaker.name}
                        {speaker.role && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">({speaker.role})</span>
                        )}
                      </h6>
                      {speaker.summary && (
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{speaker.summary}</p>
                      )}
                    </div>
                  </div>
                  {speaker.actionItems && Array.isArray(speaker.actionItems) && speaker.actionItems.length > 0 && (
                    <div className="mt-3 rounded-md bg-background/50 p-3">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">
                        {speaker.name}'s Action Items
                      </p>
                      <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
                        {speaker.actionItems.map((item, itemIndex) => (
                          <li key={itemIndex}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          
          <div className="mt-6 rounded-lg bg-muted/50 p-4">
            <h5 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">General Action Items</h5>
            {actionItems.length ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
                {actionItems.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">No action items recorded yet.</p>
            )}
          </div>
        </Tabs.Content>

        <Tabs.Content value="transcript" className="rounded-xl border bg-card/80 p-6">
          {meeting.metadata?.segments && Array.isArray(meeting.metadata.segments) && meeting.metadata.segments.length > 0 ? (
            <div className="space-y-4">
              {meeting.metadata.segments.map((segment, index) => {
                const formatTimestamp = (timestamp) => {
                  if (!timestamp) return '';
                  // Handle format like "00:00:04,240" or "00:04:24"
                  const timeStr = timestamp.replace(',', '.');
                  const parts = timeStr.split(':');
                  if (parts.length === 3) {
                    const hours = parseInt(parts[0], 10);
                    const minutes = parseInt(parts[1], 10);
                    const seconds = parseFloat(parts[2]);
                    if (hours > 0) {
                      return `${hours}:${minutes.toString().padStart(2, '0')}:${Math.floor(seconds).toString().padStart(2, '0')}`;
                    }
                    return `${minutes}:${Math.floor(seconds).toString().padStart(2, '0')}`;
                  }
                  return timestamp;
                };

                const startTime = segment.timestamps?.from || segment.start || '';
                const formattedTime = formatTimestamp(startTime);

                return (
                  <div
                    key={index}
                    className="group flex gap-4 rounded-lg border bg-background/50 p-4 transition hover:bg-background hover:shadow-sm"
                  >
                    <div className="flex-shrink-0">
                      <span className="inline-flex items-center rounded-md bg-muted px-2 py-1 text-xs font-mono font-medium text-muted-foreground">
                        {formattedTime || `[${index}]`}
                      </span>
                    </div>
                    <div className="flex-1">
                      <p className="text-sm leading-relaxed text-foreground">
                        {segment.text || segment.content || ''}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : meeting.transcript ? (
            <article className="prose prose-sm max-w-none dark:prose-invert">
              <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">
                {meeting.transcript}
              </p>
            </article>
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              <p>Transcript placeholder. Once Whisper.cpp runs, the full transcript will render here with timestamps.</p>
            </div>
          )}
        </Tabs.Content>

        <Tabs.Content value="chat" className="grid gap-4 rounded-xl border bg-card/80 p-6">
          <div className="flex max-h-96 flex-col gap-4 overflow-y-auto rounded-lg border bg-background/80 p-4">
            {chatHistory.length === 0 ? (
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>Ask a question about this meeting to get insights powered by local LLMs.</p>
                {statusMessage ? <p className="text-xs text-primary">{statusMessage}</p> : null}
              </div>
            ) : (
              chatHistory.map((message, index) => (
                <div
                  key={index}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`rounded-2xl px-4 py-2 text-sm ${
                      message.role === 'user'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-foreground'
                    }`}
                  >
                    {message.content}
                  </div>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleAsk} className="flex items-center gap-3">
            <Input
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Ask about decisions, action items, or next steps"
            />
            <Button type="submit" disabled={!prompt.trim() || thinking}>
              {thinking ? 'Thinking...' : 'Ask'}
            </Button>
          </form>
        </Tabs.Content>
      </Tabs.Root>
    </section>
  );
};

export default TranscriptDetail;
