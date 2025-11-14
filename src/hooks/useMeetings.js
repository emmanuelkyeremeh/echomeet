import { useEffect, useState } from 'react';
import { electronAPI } from '@utils/electron.js';

export const useMeetings = () => {
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const fetchMeetings = async () => {
      try {
        const items = await electronAPI.listMeetings();
        if (mounted) {
          setMeetings(items ?? []);
        }
      } catch (error) {
        console.error('Failed to load meetings', error);
        if (mounted) setMeetings([]);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    fetchMeetings();

    return () => {
      mounted = false;
    };
  }, []);

  return {
    meetings,
    loading,
    refresh: async () => {
      setLoading(true);
      try {
        const items = await electronAPI.listMeetings();
        setMeetings(items ?? []);
      } catch (error) {
        console.error('Failed to refresh meetings', error);
      } finally {
        setLoading(false);
      }
    },
  };
};
