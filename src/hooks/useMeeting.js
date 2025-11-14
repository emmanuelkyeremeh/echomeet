import { useCallback, useEffect, useState } from 'react';
import { electronAPI } from '@utils/electron.js';

export const useMeeting = (meetingId) => {
  const [meeting, setMeeting] = useState(null);
  const [loading, setLoading] = useState(Boolean(meetingId));
  const [error, setError] = useState(null);

  const fetchMeeting = useCallback(
    async (id) => {
      if (!id) return null;
      setLoading(true);
      setError(null);
      try {
        const result = await electronAPI.getMeeting(id);
        setMeeting(result);
        return result;
      } catch (err) {
        console.error('Failed to fetch meeting', err);
        setError(err);
        setMeeting(null);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [setMeeting]
  );

  useEffect(() => {
    fetchMeeting(meetingId);
  }, [fetchMeeting, meetingId]);

  return {
    meeting,
    loading,
    error,
    refresh: () => fetchMeeting(meetingId),
  };
};


