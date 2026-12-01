import { useState } from 'react';
import { PageView } from './components/PageView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { Logo } from './components/Logo';

type View = 'page' | 'history' | 'settings';

export function App() {
  const [view, setView] = useState<View>('page');

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span>ClearTerms</span>
        </div>
        <nav className="tabs" aria-label="Views">
          <button className={view === 'page' ? 'on' : ''} onClick={() => setView('page')}>
            This page
          </button>
          <button className={view === 'history' ? 'on' : ''} onClick={() => setView('history')}>
            History
          </button>
          <button className={`icon ${view === 'settings' ? 'on' : ''}`} onClick={() => setView('settings')} aria-label="Settings" title="Settings">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                fill="currentColor"
                d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4L10.7 6a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.7 1.7 1l.3 2.5h4l.3-2.5c.6-.3 1.2-.6 1.7-1l2.4 1 2-3.4-2-1.6ZM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"
                transform="translate(-1 0)"
              />
            </svg>
          </button>
        </nav>
      </header>
      <main className="body">
        {/* PageView stays mounted so an analysis in progress survives a peek at History. */}
        <div hidden={view !== 'page'}>
          <PageView onOpenSettings={() => setView('settings')} />
        </div>
        {view === 'history' && <HistoryView />}
        {view === 'settings' && <SettingsView />}
      </main>
    </div>
  );
}
