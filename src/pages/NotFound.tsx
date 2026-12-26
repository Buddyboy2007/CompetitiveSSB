import { Link } from 'react-router';
import { SITE_NAME } from '../shared.ts';

export function NotFound() {
  return (
    <div className="notice">
      <title>{`Page not found · ${SITE_NAME}`}</title>
      <h1>Page not found</h1>
      <Link className="button" to="/ultimate">
        Go to the rankings
      </Link>
    </div>
  );
}
