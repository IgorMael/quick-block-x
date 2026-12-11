import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { t } from '../../lib/i18n';
import { getLog } from '../../lib/settings';

export default function App() {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [count, setCount] = useState(0);

  useEffect(() => {
    void (async () => {
      setCount((await getLog()).length);
      try {
        const tabs = await browser.tabs.query({
          url: ['https://x.com/*', 'https://twitter.com/*'],
        });
        const tab = tabs.find((candidate) => candidate.id !== undefined);
        if (tab?.id === undefined) {
          setConnected(false);
          return;
        }
        const result = (await browser.tabs.sendMessage(tab.id, { type: 'QB_PING' })) as
          | { ready?: boolean; hasAuth?: boolean }
          | undefined;
        setConnected(Boolean(result?.ready && result.hasAuth));
      } catch {
        setConnected(false);
      }
    })();
  }, []);

  return (
    <main className="popup">
      <h1>{t('extName')}</h1>
      <p className={connected ? 'status ok' : 'status'}>
        {connected === null
          ? t('progressLabel')
          : connected
            ? t('popupReady')
            : t('popupWaiting')}
      </p>
      <p className="count">{t('popupBlockedCount', [String(count)])}</p>
      <button
        type="button"
        onClick={() =>
          void browser.tabs.create({ url: browser.runtime.getURL('/options.html') })
        }
      >
        {t('openOptions')}
      </button>
    </main>
  );
}
