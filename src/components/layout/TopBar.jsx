import ThemeToggle from '../ui/ThemeToggle.jsx';
import { Button } from '../ui/Button.jsx';
import { useNavigate, useLocation } from 'react-router-dom';

const titleMap = {
  '/dashboard': 'Dashboard',
  '/upload': 'Upload & Process',
  '/live': 'Live Capture',
  '/transcripts': 'Transcripts',
};

const TopBar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const title = titleMap[location.pathname] ?? 'EchoMeet';

  return (
    <header className="flex items-center justify-between border-b bg-card/80 px-6 py-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="text-sm text-muted-foreground">
          Your local AI companion for meeting intelligence.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Button variant="outline" onClick={() => navigate('/upload')}>
          Upload Recording
        </Button>
        <Button onClick={() => navigate('/live')}>Start Live Capture</Button>
        <ThemeToggle />
      </div>
    </header>
  );
};

export default TopBar;
