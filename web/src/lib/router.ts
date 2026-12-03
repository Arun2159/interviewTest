import { useEffect, useState } from 'react';

export type Route =
  | { name: 'dashboard' }
  | { name: 'new' }
  | { name: 'case'; id: string; runId: string | null }
  | { name: 'notFound' };

/** Tiny hash router: #/  ·  #/cases/new  ·  #/cases/:id  ·  #/cases/:id/runs/:runId */
export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts.length === 0 || (parts.length === 1 && parts[0] === 'cases')) return { name: 'dashboard' };
  if (parts[0] === 'cases' && parts[1] === 'new' && parts.length === 2) return { name: 'new' };
  if (parts[0] === 'cases' && parts[1]) {
    if (parts.length === 2) return { name: 'case', id: parts[1], runId: null };
    if (parts[2] === 'runs' && parts[3] && parts.length === 4) return { name: 'case', id: parts[1], runId: parts[3] };
  }
  return { name: 'notFound' };
}

export const paths = {
  dashboard: () => '#/',
  newCase: () => '#/cases/new',
  caseDetail: (id: string, runId?: string | null) =>
    `#/cases/${encodeURIComponent(id)}${runId ? `/runs/${encodeURIComponent(runId)}` : ''}`,
};

export function navigate(href: string, opts: { replace?: boolean } = {}): void {
  if (opts.replace) {
    history.replaceState(null, '', href);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = href.replace(/^#/, '');
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
