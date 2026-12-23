import Constants from 'expo-constants';

export const VERSION = Constants.expoConfig?.version ?? '';
/** Such as "0.1.0 · Test version 1". The second part is `extra.stage` in app.json; leave it out for a release. */
export const VERSION_LABEL = [VERSION, Constants.expoConfig?.extra?.stage].filter(Boolean).join(' · ');
