import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { Layout } from './components/Layout.tsx';
import { MethodPage } from './pages/MethodPage.tsx';
import { NotFound } from './pages/NotFound.tsx';
import { PlayerPage } from './pages/PlayerPage.tsx';
import { RankingsPage } from './pages/RankingsPage.tsx';

export function App() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/ultimate" replace />} />
        {(['melee', 'ultimate'] as const).map((game) => (
          <Route key={game} path={game}>
            <Route index element={<RankingsPage key={game} game={game} />} />
            <Route path="player/:id" element={<PlayerPage game={game} />} />
          </Route>
        ))}
        <Route path="method" element={<MethodPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
