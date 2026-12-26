import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { SITE_NAME } from '../shared.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';

export function Layout() {
  const { pathname } = useLocation();
  const game = pathname.split('/')[1] === 'melee' ? 'melee' : 'ultimate';
  return (
    <div className="site" data-game={game}>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="top">
        <div className="wrap top-row">
          <Link to={`/${game}`} className="wordmark">
            <span className="pips" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {SITE_NAME}
          </Link>
          <nav className="games" aria-label="Game">
            <NavLink to="/melee">Melee</NavLink>
            <NavLink to="/ultimate">Ultimate</NavLink>
          </nav>
          <NavLink to="/method" className="method-link">
            How it works
          </NavLink>
        </div>
      </header>
      <main id="content" className="wrap">
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
      <footer className="wrap foot">
        <p>
          Ultimate results come from <a href="https://www.start.gg">start.gg</a> through{' '}
          <a href="https://github.com/tosakazu/smash_database">smash_database</a>. Melee results come from{' '}
          <a href="https://github.com/smashdata/ThePlayerDatabase">The Player Database</a> by smashdata.gg.
        </p>
        <p>A fan project, not connected with Nintendo or start.gg. Characters and their images belong to their owners.</p>
      </footer>
    </div>
  );
}
