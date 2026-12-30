import { Share, TurboModule, TurboModuleRegistry } from 'react-native';

/** React Native has this built in, though it no longer gives apps a wrapper for it. */
const clipboard = TurboModuleRegistry.get<TurboModule & { setString: (text: string) => void }>('Clipboard');

/** Copies text. Where that isn't possible it opens the share sheet, which can copy, and gives false. */
export function copyText(text: string): boolean {
  if (clipboard) {
    clipboard.setString(text);
    return true;
  }
  void Share.share({ message: text }).catch(() => {});
  return false;
}
