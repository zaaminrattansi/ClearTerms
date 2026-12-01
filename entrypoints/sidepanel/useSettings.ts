import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, getSettings, saveSettings, type Settings } from '@/lib/storage';

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getSettings().then((s) => {
      setSettings(s);
      setLoaded(true);
    });
    const onChange = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.settings) setSettings({ ...DEFAULT_SETTINGS, ...(changes.settings.newValue as Partial<Settings>) });
    };
    chrome.storage.local.onChanged.addListener(onChange);
    return () => chrome.storage.local.onChanged.removeListener(onChange);
  }, []);

  const update = useCallback(async (patch: Partial<Settings>) => setSettings(await saveSettings(patch)), []);
  return { settings, loaded, update };
}

export function engineLabel(s: Settings): string {
  if (s.engine === 'nano') return 'On-device · free';
  if (s.engine === 'gemini') return s.geminiModel;
  return s.claudeModel;
}
