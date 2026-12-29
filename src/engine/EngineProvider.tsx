import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { Chess } from 'chess.js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, WebViewMessageEvent, WebViewProps } from 'react-native-webview';
import type { Evaluate } from '../lib/mistakes';
import { buildEngineHtml } from './engineHtml';

export type EngineStatus = 'loading' | 'ready' | 'error';

export interface EngineLine {
  multipv: number;
  depth: number;
  /** Centipawns from White's point of view. */
  cp?: number;
  /** Moves to mate from White's point of view (negative: Black mates). */
  mate?: number;
  pvUci: string[];
  pvSan: string[];
}

export interface Analysis {
  fen: string;
  depth: number;
  lines: EngineLine[];
  done: boolean;
  /** The move the engine chose, once done. With limited strength it can differ from the best line. */
  bestmove?: string;
}

interface EngineValue {
  status: EngineStatus;
  error?: string;
  /** Starts analysing a position. Any earlier search is stopped. */
  analyze: (fen: string, onUpdate: (a: Analysis) => void, opts?: { depth?: number; multipv?: number }) => void;
  stop: () => void;
  /**
   * The engine's choice of move, for playing against it: `elo` limits its strength (Stockfish's
   * weakest is 1320), `movetime` caps its thinking. Also gives its top `multipv` moves, best first.
   * Resolves with no move if the game is over or the search was replaced by another.
   */
  bestMove: (fen: string, opts: { elo?: number; movetime: number; multipv?: number }) => Promise<{ best?: string; top: string[] }>;
  /**
   * A single verdict on a position. Null if another search replaced it; rejects if the engine gives no
   * answer in time.
   */
  evaluate: Evaluate;
}

const EngineContext = createContext<EngineValue | null>(null);

interface WebViewHandle {
  injectJavaScript: (js: string) => void;
  reload: () => void;
}
// The library's class typing resolves its props to `never` under strict TypeScript, so retype it.
const EngineWebView = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebViewHandle> }>;

const CHUNK = 256 * 1024;
/** The longest one evaluation may think. Usually it reaches its depth well before this. */
const EVALUATE_MS = 5000;

function toSan(fen: string, pv: string[], max = 10): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, max)) {
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

interface RawLine {
  multipv: number;
  depth: number;
  cp?: number;
  mate?: number;
  pv: string[];
}

export function EngineProvider({ children }: { children: React.ReactNode }) {
  const webRef = useRef<WebViewHandle>(null);
  const [status, setStatus] = useState<EngineStatus>('loading');
  const [error, setError] = useState<string>();
  const html = useMemo(() => buildEngineHtml(), []);
  const reqId = useRef(0);
  const active = useRef<{ id: number; fen: string; onUpdate: (a: Analysis) => void; lines: EngineLine[] } | null>(
    null,
  );
  const started = useRef(false);
  /** Settles a bestMove still waiting when another search replaces it. */
  const settlePending = useRef<(() => void) | null>(null);
  const replace = useCallback(() => {
    settlePending.current?.();
    settlePending.current = null;
  }, []);

  const inject = useCallback((js: string) => {
    webRef.current?.injectJavaScript(js + ';true;');
  }, []);

  const loadEngine = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    try {
      const asset = Asset.fromModule(require('../../assets/engine/stockfish.wasm'));
      await asset.downloadAsync();
      const uri = asset.localUri ?? asset.uri;
      const b64 = await new File(uri).base64();
      const total = Math.ceil(b64.length / CHUNK);
      for (let i = 0; i < total; i++) {
        inject(`window.__addChunk(${i},${total},${JSON.stringify(b64.slice(i * CHUNK, (i + 1) * CHUNK))})`);
      }
      inject('window.__startEngine()');
    } catch (e) {
      setStatus('error');
      setError(String((e as Error)?.message ?? e));
    }
  }, [inject]);

  const onMessage = useCallback(
    (ev: WebViewMessageEvent) => {
      let msg: any;
      try {
        msg = JSON.parse(ev.nativeEvent.data);
      } catch {
        return;
      }
      if (msg.type === 'page-loaded') {
        // The page reloads if the WebView process is restarted, so allow loading again.
        started.current = false;
        void loadEngine();
      } else if (msg.type === 'ready') {
        setStatus('ready');
      } else if (msg.type === 'error') {
        console.warn('Engine error', msg.message);
        setStatus((s) => (s === 'ready' ? s : 'error'));
        setError(msg.message);
      } else if ((msg.type === 'info' || msg.type === 'done') && active.current && msg.id === active.current.id) {
        const a = active.current;
        if (msg.type === 'info') {
          const white = a.fen.split(' ')[1] === 'w';
          a.lines = (msg.lines as RawLine[])
            .map((l) => ({
              multipv: l.multipv,
              depth: l.depth,
              cp: l.cp === undefined ? undefined : white ? l.cp : -l.cp,
              mate: l.mate === undefined ? undefined : white ? l.mate : -l.mate,
              pvUci: l.pv,
              pvSan: toSan(a.fen, l.pv),
            }))
            .sort((x, y) => x.multipv - y.multipv);
        }
        const depth = a.lines.reduce((d, l) => Math.max(d, l.depth), 0);
        a.onUpdate({
          fen: a.fen,
          depth,
          lines: a.lines,
          done: msg.type === 'done',
          bestmove: msg.type === 'done' && msg.bestmove && msg.bestmove !== '(none)' ? msg.bestmove : undefined,
        });
      }
    },
    [loadEngine],
  );

  const analyze = useCallback<EngineValue['analyze']>(
    (fen, onUpdate, opts) => {
      replace();
      const id = ++reqId.current;
      active.current = { id, fen, onUpdate, lines: [] };
      const chess = new Chess(fen);
      if (chess.isGameOver()) {
        onUpdate({ fen, depth: 0, lines: [], done: true });
        return;
      }
      const cmd = { type: 'analyze', id, fen, depth: opts?.depth ?? 20, multipv: opts?.multipv ?? 3 };
      inject(`window.__cmd(${JSON.stringify(cmd)})`);
    },
    [inject, replace],
  );

  const bestMove = useCallback<EngineValue['bestMove']>(
    (fen, opts) =>
      new Promise((resolve) => {
        replace();
        const id = ++reqId.current;
        settlePending.current = () => resolve({ top: [] });
        const chess = new Chess(fen);
        if (chess.isGameOver()) {
          resolve({ top: [] });
          return;
        }
        let top: string[] = [];
        active.current = {
          id,
          fen,
          lines: [],
          onUpdate: (a) => {
            top = a.lines.map((l) => l.pvUci[0]).filter(Boolean);
            if (a.done) {
              settlePending.current = null;
              resolve({ best: a.bestmove ?? top[0], top });
            }
          },
        };
        const cmd = { type: 'analyze', id, fen, depth: 30, multipv: opts.multipv ?? 1, movetime: opts.movetime, elo: opts.elo };
        inject(`window.__cmd(${JSON.stringify(cmd)})`);
      }),
    [inject, replace],
  );

  const evaluate = useCallback<EngineValue['evaluate']>(
    (fen, { depth, only, moves = 1 }) =>
      new Promise((resolve, reject) => {
        replace();
        const id = ++reqId.current;
        const timer = setTimeout(() => {
          settlePending.current = null;
          reject(new Error('The engine did not answer'));
        }, 3 * EVALUATE_MS);
        settlePending.current = () => {
          clearTimeout(timer);
          resolve(null);
        };
        active.current = {
          id,
          fen,
          lines: [],
          onUpdate: (a) => {
            if (!a.done) return;
            clearTimeout(timer);
            settlePending.current = null;
            const top = a.lines[0];
            const best = a.bestmove ?? top?.pvUci[0];
            if (top && best) {
              resolve({
                cp: top.cp,
                mate: top.mate,
                best,
                line: top.pvSan,
                top: moves > 1 ? a.lines.filter((l) => l.pvUci[0]).map((l) => ({ uci: l.pvUci[0], cp: l.cp, mate: l.mate })) : undefined,
              });
            } else reject(new Error('The engine gave no verdict'));
          },
        };
        const cmd = { type: 'analyze', id, fen, depth, multipv: moves, movetime: EVALUATE_MS, only };
        inject(`window.__cmd(${JSON.stringify(cmd)})`);
      }),
    [inject, replace],
  );

  const stop = useCallback(() => {
    replace();
    active.current = null;
    inject(`window.__cmd({type:'stop'})`);
  }, [inject, replace]);

  const value = useMemo(() => ({ status, error, analyze, stop, bestMove, evaluate }), [status, error, analyze, stop, bestMove, evaluate]);

  return (
    <EngineContext.Provider value={value}>
      {children}
      <View style={styles.hidden} pointerEvents="none">
        <EngineWebView
          ref={webRef}
          source={{ html, baseUrl: 'https://localhost/' }}
          originWhitelist={['*']}
          javaScriptEnabled
          onMessage={onMessage}
          onContentProcessDidTerminate={() => webRef.current?.reload()}
          onRenderProcessGone={() => webRef.current?.reload()}
        />
      </View>
    </EngineContext.Provider>
  );
}

export function useEngine(): EngineValue {
  const ctx = useContext(EngineContext);
  if (!ctx) throw new Error('useEngine must be used inside EngineProvider');
  return ctx;
}

/** Formats an evaluation from White's point of view, like "+0.35" or "#-3". */
export function formatEval(line: Pick<EngineLine, 'cp' | 'mate'> | undefined): string {
  if (!line) return '…';
  if (line.mate !== undefined) return `#${line.mate}`;
  if (line.cp === undefined) return '…';
  const v = line.cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}

const styles = StyleSheet.create({
  // Kept on screen at 1x1 so the WebView keeps running JavaScript on both platforms.
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, left: 0, bottom: 0 },
});
