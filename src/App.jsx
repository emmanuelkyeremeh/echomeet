import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from '@components/layout/AppLayout.jsx';
import Dashboard from '@pages/Dashboard.jsx';
import Upload from '@pages/Upload.jsx';
import LiveCapture from '@pages/LiveCapture.jsx';
import Transcripts from '@pages/Transcripts.jsx';
import TranscriptDetail from '@pages/TranscriptDetail.jsx';

const App = () => {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/upload" element={<Upload />} />
        <Route path="/live" element={<LiveCapture />} />
        <Route path="/transcripts" element={<Transcripts />} />
        <Route path="/transcripts/:id" element={<TranscriptDetail />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
};

export default App;
