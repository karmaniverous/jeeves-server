import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { Loading } from '@/components/Loading';

/**
 * Root route — immediately redirects to /browse.
 *
 * The server-side auth gate (#253) guarantees that the SPA only loads for
 * authenticated users, so no client-side auth check is needed here.
 */
export function Home() {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate('/browse', { replace: true });
  }, [navigate]);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <Loading />
    </div>
  );
}
