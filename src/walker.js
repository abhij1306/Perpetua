// Walks a stranger's website in a thread of its own, with a clock and little memory, so that a huge or hostile page can only end its own walk.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { fileURLToPath } from 'node:url'; import { crawl } from './crawl.js';
const LATE = 'the website took too long to read';
export function walkApart(domain, { note = () => {}, ms = 75_000, mb = 160, script = fileURLToPath(import.meta.url), ...how } = {}) {
  return new Promise((ok, no) => {
    const w = new Worker(script, { workerData: { walk: domain, how }, resourceLimits: { maxOldGenerationSizeMb: mb } }), end = (f, x) => { clearTimeout(clock); f(x); w.terminate(); }, clock = setTimeout(() => end(no, new Error(LATE)), ms);
    w.on('message', (m) => (m.note ? note(...m.note) : m.done ? end(ok, m.done) : end(no, new Error(m.failed)))); w.on('error', (e) => end(no, e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? new Error('the website is too big to read here') : e)); w.on('exit', () => end(no, new Error(LATE)));
  });
}
if (!isMainThread && workerData?.walk) crawl(workerData.walk, { ...workerData.how, note: (...a) => parentPort.postMessage({ note: a }) }).then((done) => parentPort.postMessage({ done }), (e) => parentPort.postMessage({ failed: e.message }));
