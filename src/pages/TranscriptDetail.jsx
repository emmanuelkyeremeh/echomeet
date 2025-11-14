import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import * as Tabs from '@radix-ui/react-tabs';
import { Input } from '@components/ui/Input.jsx';
import { Button } from '@components/ui/Button.jsx';
import { useMeeting } from '@hooks/useMeeting.js';
import { answerMeetingQuestion } from '@services/llm.js';
import { retrieveMeetingContext } from '@services/embeddings.js';

const TranscriptDetail = () => {
  const { id } = useParams();
  const { meeting, loading } = useMeeting(id);
  const [chatHistory, setChatHistory] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [thinking, setThinking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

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
        <div>
          <h3 className="text-2xl font-semibold text-foreground">{meeting.title}</h3>
          <p className="text-sm text-muted-foreground">Summary, transcript, and conversational insights.</p>
        </div>
        <Button variant="outline">Export transcript</Button>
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
          <article className="prose prose-sm max-w-none dark:prose-invert">
            <p>
              {meeting.transcript ||
                'Transcript placeholder. Once Whisper.cpp runs, the full transcript will render here with speaker diarization.'}
            </p>
          </article>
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
