import { buttonClass } from '../components/ui/Button';
import { PageTitle } from './PageTitle';

export function NotFound({ what = 'page' }: { what?: 'page' | 'match' }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <PageTitle>{what === 'match' ? 'Match not found' : 'Page not found'}</PageTitle>
      <h1 className="text-2xl font-semibold text-ink">
        Not <span className="font-normal text-muted">found</span>
      </h1>
      <p className="mt-2 text-ink-2">That {what} doesn't exist.</p>
      <a href="/match/demo" className={buttonClass('primary', 'md', 'mt-6')}>
        Go to the live match
      </a>
    </div>
  );
}
