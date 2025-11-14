import { useEffect, useMemo, useState } from 'react';
import { Input } from '@components/ui/Input.jsx';
import { useMeetings } from '@hooks/useMeetings.js';
import { Link } from 'react-router-dom';
import { semanticSearchMeetings } from '@services/embeddings.js';

const Transcripts = () => {
  const { meetings } = useMeetings();
  const [query, setQuery] = useState('');
  const [semanticResults, setSemanticResults] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const runSemanticSearch = async () => {
      if (!query.trim()) {
        setSemanticResults([]);
        return;
      }

      setSearching(true);
      try {
        const results = await semanticSearchMeetings({ query, limit: 20 });
        if (!cancelled) {
          setSemanticResults(results);
        }
      } catch (error) {
        console.error('Semantic search failed', error);
        if (!cancelled) {
          setSemanticResults([]);
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    };

    runSemanticSearch();

    return () => {
      cancelled = true;
    };
  }, [query]);

  const filteredMeetings = useMemo(() => {
    if (!query) return meetings;
    if (!semanticResults.length) {
      const lower = query.toLowerCase();
      return meetings.filter((meeting) =>
        [meeting.title, meeting.summary, meeting.action_items, meeting.decisions]
          .filter(Boolean)
          .some((field) => field.toString().toLowerCase().includes(lower))
      );
    }

    const meetingMap = new Map(meetings.map((meeting) => [meeting.id, meeting]));

    return semanticResults
      .map((result) => meetingMap.get(result.meetingId))
      .filter(Boolean);
  }, [meetings, query, semanticResults]);

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <h3 className="text-xl font-semibold">Search Transcripts</h3>
        <p className="text-sm text-muted-foreground">
          Ask questions about your meetings and find insights instantly. Semantic search powered by Xenova embeddings.
        </p>
      </header>

      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search transcripts, action items, or decisions"
      />

      <div className="grid gap-4 md:grid-cols-2">
        {searching && query ? (
          <div className="rounded-xl border border-dashed bg-card/60 p-10 text-center text-sm text-muted-foreground">
            Searching your transcripts...
          </div>
        ) : null}
        {filteredMeetings.map((meeting) => (
          <Link
            key={meeting.id}
            to={`/transcripts/${meeting.id}`}
            className="rounded-xl border bg-card/70 p-5 shadow-sm transition hover:border-primary hover:shadow-lg"
          >
            <h4 className="text-lg font-semibold text-foreground">{meeting.title}</h4>
            <p className="mt-2 text-sm text-muted-foreground line-clamp-3">{meeting.summary}</p>
            <p className="mt-4 text-xs uppercase tracking-wide text-muted-foreground">
              Decisions: {meeting.decisions || 'N/A'}
            </p>
          </Link>
        ))}
        {!filteredMeetings.length && (
          <div className="rounded-xl border border-dashed bg-card/60 p-10 text-center text-sm text-muted-foreground">
            No transcripts match that search yet.
          </div>
        )}
      </div>
    </section>
  );
};

export default Transcripts;
