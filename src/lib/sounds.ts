import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import type { MoveSound } from './moveSound';
import { preferences } from './preferences';

/** Our own sounds, made by scripts/sounds/build.mjs. */
const SOURCES = {
  move: require('../../assets/sounds/move.wav'),
  capture: require('../../assets/sounds/capture.wav'),
  castle: require('../../assets/sounds/castle.wav'),
  check: require('../../assets/sounds/check.wav'),
  wrong: require('../../assets/sounds/wrong.wav'),
  done: require('../../assets/sounds/done.wav'),
} satisfies Record<MoveSound | 'wrong' | 'done', number>;

export type Sound = keyof typeof SOURCES;

/** Kept for as long as the app runs, so that each sound starts at once. */
const players = new Map<Sound, AudioPlayer>();
let ready: Promise<void> | null = null;

/** Plays a sound, unless sounds are off or the phone is on silent. Music from other apps keeps playing. */
export async function playSound(sound: Sound): Promise<void> {
  if (!preferences().sounds) return;
  try {
    ready ??= setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
    await ready;
    let player = players.get(sound);
    if (!player) players.set(sound, (player = createAudioPlayer(SOURCES[sound])));
    else await player.seekTo(0);
    player.play();
  } catch (e) {
    // The app works just as well without sound.
    console.warn('Could not play a sound', e);
  }
}
