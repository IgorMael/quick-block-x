import { browser } from 'wxt/browser';

const getMessage = browser.i18n.getMessage as unknown as (
  key: string,
  substitutions?: string | string[],
) => string;

export function t(key: string, substitutions?: string | string[]): string {
  try {
    return getMessage(key, substitutions) || key;
  } catch {
    return key;
  }
}

export function uiLanguage(): string {
  try {
    return browser.i18n.getUILanguage();
  } catch {
    return 'en';
  }
}
