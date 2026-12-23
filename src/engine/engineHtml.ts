import { STOCKFISH_WORKER_JS } from './stockfishWorkerSource';

/**
 * The page that hosts Stockfish inside a hidden WebView.
 *
 * The app injects the engine's WASM binary as base64 chunks (window.__addChunk), then calls
 * window.__startEngine(). The worker is started from a blob URL, and its fetch() of the WASM file
 * is answered from memory, so the engine runs fully offline.
 *
 * Messages to the app (via ReactNativeWebView.postMessage, JSON):
 *   {type:'ready'}                        engine answered "uciok"/"readyok"
 *   {type:'info', id, lines:[{multipv, depth, cp?, mate?, pv}]}
 *   {type:'done', id, bestmove}
 *   {type:'error', message}
 * Messages from the app (window.__cmd(obj)):
 *   {type:'analyze', id, fen, depth, multipv, movetime?, elo?, only?}   elo: play at that strength
 *                                                              (UCI_Elo); only: consider just this move
 *   {type:'stop'}
 */
export function buildEngineHtml(): string {
  const workerSource = JSON.stringify(STOCKFISH_WORKER_JS).replace(/<\/script/gi, '<\\/script');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>
(function(){
  var WORKER_JS = ${workerSource};
  var chunks = [];
  var expected = -1;
  var worker = null;
  var ready = false;
  var busy = false;
  var current = null;
  var pending = null;
  var latest = {};
  var flushTimer = null;

  function send(obj){
    try { window.ReactNativeWebView.postMessage(JSON.stringify(obj)); } catch (e) {}
  }
  window.onerror = function(msg){ send({type:'error', message: String(msg)}); };

  window.__addChunk = function(i, total, data){
    expected = total;
    chunks[i] = data;
  };

  window.__startEngine = function(){
    try {
      for (var i = 0; i < expected; i++) {
        if (typeof chunks[i] !== 'string') { send({type:'error', message:'missing engine chunk ' + i}); return; }
      }
      var b64 = chunks.join('');
      chunks = [];
      // Serve the WASM file to the worker from memory instead of the network.
      var shim = 'self.__WASM_B64=' + JSON.stringify(b64) + ';' +
        '(function(){var bin=atob(self.__WASM_B64);var bytes=new Uint8Array(bin.length);' +
        'for(var i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);self.__WASM_B64=null;' +
        'var realFetch=self.fetch;' +
        'self.fetch=function(u,o){if(String(u).indexOf("stockfish.wasm")!==-1){' +
        'return Promise.resolve(new Response(bytes,{status:200,headers:{"Content-Type":"application/wasm"}}));}' +
        'return realFetch.apply(self,arguments);};})();\\n';
      var blob = new Blob([shim, WORKER_JS], {type: 'application/javascript'});
      var url = URL.createObjectURL(blob);
      worker = new Worker(url + '#stockfish.wasm');
      worker.onmessage = function(ev){ onLine(String(ev.data)); };
      worker.onerror = function(ev){ send({type:'error', message: 'worker: ' + (ev.message || 'failed')}); };
      worker.postMessage('uci');
      worker.postMessage('isready');
    } catch (e) {
      send({type:'error', message: String(e && e.message || e)});
    }
  };

  function startSearch(req){
    busy = true;
    current = req;
    latest = {};
    worker.postMessage('setoption name MultiPV value ' + (req.multipv || 1));
    // Full strength for analysis; limited strength only when sparring asks for it.
    worker.postMessage('setoption name UCI_LimitStrength value ' + (req.elo ? 'true' : 'false'));
    if (req.elo) worker.postMessage('setoption name UCI_Elo value ' + req.elo);
    worker.postMessage('position fen ' + req.fen);
    worker.postMessage('go depth ' + (req.depth || 20) + (req.movetime ? ' movetime ' + req.movetime : '') +
      (req.only ? ' searchmoves ' + req.only : ''));
  }

  function flush(){
    flushTimer = null;
    if (!current) return;
    var lines = Object.keys(latest).map(function(k){ return latest[k]; });
    if (lines.length) send({type:'info', id: current.id, lines: lines});
  }

  function onLine(line){
    if (line === 'uciok') return;
    if (line === 'readyok') {
      if (!ready) { ready = true; send({type:'ready'}); if (pending) { var p = pending; pending = null; startSearch(p); } }
      return;
    }
    if (line.indexOf('info ') === 0 && current && line.indexOf(' pv ') !== -1) {
      var t = line.split(' ');
      var info = {multipv: 1, depth: 0, pv: []};
      for (var i = 1; i < t.length; i++) {
        if (t[i] === 'depth') info.depth = parseInt(t[++i], 10);
        else if (t[i] === 'multipv') info.multipv = parseInt(t[++i], 10);
        else if (t[i] === 'score') {
          var kind = t[++i]; var val = parseInt(t[++i], 10);
          if (kind === 'cp') info.cp = val; else if (kind === 'mate') info.mate = val;
        }
        else if (t[i] === 'pv') { info.pv = t.slice(i + 1); break; }
      }
      latest[info.multipv] = info;
      if (!flushTimer) flushTimer = setTimeout(flush, 150);
      return;
    }
    if (line.indexOf('bestmove') === 0) {
      if (flushTimer) { clearTimeout(flushTimer); flush(); }
      var finished = current;
      busy = false;
      current = null;
      if (finished) send({type:'done', id: finished.id, bestmove: line.split(' ')[1]});
      if (pending) { var next = pending; pending = null; startSearch(next); }
    }
  }

  window.__cmd = function(msg){
    if (msg.type === 'analyze') {
      if (!ready || busy) {
        pending = msg;
        if (busy) worker.postMessage('stop');
      } else {
        startSearch(msg);
      }
    } else if (msg.type === 'stop') {
      pending = null;
      if (busy) worker.postMessage('stop');
    }
  };

  send({type:'page-loaded'});
})();
</script></body></html>`;
}
