import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { parseImportCsv, toCsv, type BlockedRow } from '../../lib/csv';
import { t } from '../../lib/i18n';
import {
  getLog,
  getSettings,
  removeLog,
  saveSettings,
  type BlockLogEntry,
  type Settings,
} from '../../lib/settings';

type Busy = 'export' | 'import' | null;

interface ImportResult {
  ok?: boolean;
  done?: number;
  failed?: number;
}

interface ExportResult {
  ok?: boolean;
  rows?: BlockedRow[];
}

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [log, setLog] = useState<BlockLogEntry[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void (async () => {
      setSettings(await getSettings());
      setLog(await getLog());
    })();

    const listener = (message: Record<string, unknown>) => {
      if (message?.type === 'QB_PROGRESS') {
        const current = Number(message.done ?? 0) + Number(message.failed ?? 0);
        const handle = message.handle ? ` @${message.handle}` : '';
        setProgress(`${current}/${Number(message.total ?? 0)}${handle}`);
      } else if (message?.type === 'QB_EXPORT_PROGRESS') {
        setProgress(t('exportProgress', [String(message.count ?? 0)]));
      }
    };

    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
  }, []);

  async function update(patch: Partial<Settings>): Promise<void> {
    if (!settings) return;
    const next = await saveSettings(patch);
    setSettings(next);
    setNotice(t('saved'));
    window.setTimeout(() => setNotice(''), 1500);
  }

  async function exportBlocked(): Promise<void> {
    setBusy('export');
    setNotice('');
    setProgress('');
    try {
      const result = (await browser.runtime.sendMessage({
        type: 'QB_EXPORT_START',
      })) as ExportResult | undefined;
      if (!result?.ok || !result.rows) {
        setNotice(t('exportFailed'));
        return;
      }
      downloadCsv(result.rows);
      setNotice(t('exportDone', [String(result.rows.length)]));
    } catch {
      setNotice(t('exportFailed'));
    } finally {
      setBusy(null);
      setProgress('');
    }
  }

  function downloadCsv(rows: BlockedRow[]): void {
    const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `x-blocked-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function onFile(file: File | undefined): Promise<void> {
    if (!file) return;
    setBusy('import');
    setNotice('');
    setProgress('');
    try {
      const parsed = parseImportCsv(await file.text());
      if (!parsed.ids.length && !parsed.handles.length) {
        setNotice(t('importEmpty'));
        return;
      }
      const result = (await browser.runtime.sendMessage({
        type: 'QB_IMPORT_START',
        ids: parsed.ids,
        handles: parsed.handles,
      })) as ImportResult | undefined;
      if (result?.ok) {
        setNotice(t('importDone', [String(result.done ?? 0), String(result.failed ?? 0)]));
      } else {
        setNotice(t('importFailed'));
      }
    } catch {
      setNotice(t('importFailed'));
    } finally {
      setBusy(null);
      setProgress('');
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function undo(entry: BlockLogEntry): Promise<void> {
    try {
      const result = (await browser.runtime.sendMessage({
        type: 'QB_UNBLOCK',
        id: entry.id,
      })) as { ok?: boolean } | undefined;
      if (result?.ok) {
        await removeLog(entry.id);
        setLog(await getLog());
      } else {
        setNotice(t('undoFailed'));
      }
    } catch {
      setNotice(t('undoFailed'));
    }
  }

  if (!settings) return <main className="app">{t('progressLabel')}</main>;

  return (
    <main className="app">
      <header className="header">
        <h1>{t('extName')}</h1>
        <p className="muted">{t('extDescription')}</p>
      </header>

      <section className="card">
        <h2>{t('settingsTitle')}</h2>

        <label className="row row-check">
          <input
            type="checkbox"
            checked={settings.hideBlockedTweets}
            onChange={(event) => void update({ hideBlockedTweets: event.target.checked })}
          />
          <span>{t('hideBlockedTweets')}</span>
        </label>

        <label className="row">
          <span>{t('toastMs')}</span>
          <input
            type="number"
            min={2000}
            max={30000}
            step={500}
            value={settings.toastMs}
            onChange={(event) => void update({ toastMs: Number(event.target.value) || 6000 })}
          />
        </label>

        <label className="row">
          <span>{t('bulkDelayMs')}</span>
          <input
            type="number"
            min={1200}
            max={15000}
            step={100}
            value={settings.bulkDelayMs}
            onChange={(event) => void update({ bulkDelayMs: Number(event.target.value) || 3000 })}
          />
        </label>
      </section>

      <section className="card">
        <h2>{t('exportTitle')}</h2>
        <p className="muted">{t('exportHint')}</p>
        <button type="button" disabled={busy !== null} onClick={() => void exportBlocked()}>
          {busy === 'export' ? t('progressLabel') : t('exportButton')}
        </button>
      </section>

      <section className="card">
        <h2>{t('importTitle')}</h2>
        <p className="muted">{t('importHint')}</p>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv,text/plain"
          disabled={busy !== null}
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
      </section>

      <section className="card">
        <h2>{t('logTitle')}</h2>
        {log.length === 0 ? (
          <p className="muted">{t('logEmpty')}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>{t('logHandle')}</th>
                <th>{t('logDate')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {log.map((entry) => (
                <tr key={`${entry.id}-${entry.at}`}>
                  <td>{entry.handle ? `@${entry.handle}` : entry.id}</td>
                  <td>{new Date(entry.at).toLocaleString()}</td>
                  <td>
                    <button type="button" className="link" onClick={() => void undo(entry)}>
                      {t('logUndo')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h2>{t('privacyTitle')}</h2>
        <p className="muted">{t('privacyText')}</p>
      </section>

      {progress && <div className="toast">{progress}</div>}
      {notice && <div className="toast notice">{notice}</div>}
    </main>
  );
}
