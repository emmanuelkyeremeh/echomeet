import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Button } from '@components/ui/Button.jsx';
import { useMeetings } from '@hooks/useMeetings.js';
import { formatDistanceToNow } from 'date-fns';
import { Trash2 } from 'lucide-react';
import { electronAPI } from '@utils/electron.js';
import { removeMeetingEmbeddings } from '@services/embeddings.js';

const Dashboard = () => {
  const { meetings, loading, refresh } = useMeetings();
  const [deletingId, setDeletingId] = useState(null);

  const handleDelete = async (e, meetingId, meetingTitle) => {
    e.preventDefault();
    e.stopPropagation();
    
    const confirmed = window.confirm(
      `Are you sure you want to delete "${meetingTitle}"?\n\nThis will permanently delete the meeting, transcript, summary, and all associated files. This action cannot be undone.`
    );
    
    if (!confirmed) return;
    
    setDeletingId(meetingId);
    try {
      // Delete embeddings
      await removeMeetingEmbeddings(meetingId);
      
      // Delete from database and files
      await electronAPI.deleteMeeting(meetingId);
      
      // Refresh the list
      await refresh();
    } catch (error) {
      console.error('Failed to delete meeting:', error);
      alert('Failed to delete meeting. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-xl font-semibold">Recent Meetings</h3>
          <p className="text-sm text-muted-foreground">
            Review transcripts, summaries, and action items.
          </p>
        </div>
        <div className="flex gap-3">
          <Button asChild>
            <Link to="/upload">Upload Recording</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/live">Live Capture</Link>
          </Button>
        </div>
      </header>

      {loading ? (
        <div className="grid place-items-center rounded-lg border border-dashed p-12 text-center text-muted-foreground">
          Loading meetings...
        </div>
      ) : meetings.length === 0 ? (
        <div className="grid place-items-center rounded-lg border border-dashed p-12 text-center">
          <div className="space-y-3">
            <h4 className="text-lg font-medium">No meetings yet</h4>
            <p className="text-sm text-muted-foreground">
              Upload a recording or start a live capture to see your meeting summaries here.
            </p>
            <div className="flex justify-center gap-3">
              <Button asChild>
                <Link to="/upload">Upload recording</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/live">Live capture</Link>
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {meetings.map((meeting) => (
            <div
              key={meeting.id}
              className="group relative flex h-full flex-col gap-3 rounded-xl border bg-card/70 p-5 pr-12 shadow-sm transition hover:shadow-lg"
            >
              <Link
                to={`/transcripts/${meeting.id}`}
                className="flex h-full flex-col gap-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wide text-muted-foreground">
                    {meeting.duration ? `${meeting.duration} min` : 'Duration unknown'}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDistanceToNow(meeting.created_at, { addSuffix: true })}
                  </span>
                </div>
                <h4 className="text-lg font-semibold text-foreground group-hover:text-primary pr-2">
                  {meeting.title}
                </h4>
                <p className="text-sm text-muted-foreground line-clamp-3">{meeting.summary}</p>
                <div className="space-y-3 rounded-md bg-muted/60 p-3 text-xs text-muted-foreground">
                  <div>
                    <p className="font-medium text-foreground">Decisions</p>
                    <p className="mt-1 line-clamp-2">
                      {meeting.decisions || 'No decisions captured yet.'}
                    </p>
                  </div>
                  <div>
                    <p className="font-medium text-foreground">Action items</p>
                    <p className="mt-1 line-clamp-2">
                      {meeting.action_items || 'No action items recorded.'}
                    </p>
                  </div>
                </div>
              </Link>
              <button
                onClick={(e) => handleDelete(e, meeting.id, meeting.title)}
                disabled={deletingId === meeting.id}
                className="absolute right-3 top-3 rounded-md p-1.5 text-muted-foreground opacity-0 transition hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 disabled:opacity-50"
                title="Delete meeting"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default Dashboard;
