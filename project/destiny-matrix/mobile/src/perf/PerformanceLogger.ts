import { useEffect, useRef, useSyncExternalStore } from 'react';
import { requireOptionalNativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { config } from '../native/config';

// Measuring tools of local builds (docs/mobile-tech.md «Как мерить отклик»): a log of what re-renders and why, and the
// JS profiler. Switched in the developer panel or from adb (mobile/scripts/perf.py); a store build has neither.
interface PerfNative {
  listen(): void;
  startProfiling(): void;
  stopProfiling(): string;
  addListener(event: 'onCommand', listener: (event: { cmd: string }) => void): { remove(): void };
}
// read on first use, not at import: screens and tests load this module before the app config is there
let nativeModule: PerfNative | null | undefined;
function native() {
  if (nativeModule === undefined) nativeModule = config.local ? requireOptionalNativeModule<PerfNative>('ArcanaPerf') : null;
  return nativeModule;
}

const KEY = 'arcana.perf.renders';
let renders: boolean | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getRenders = () => renders ??= config.local && (() => { try { return SecureStore.getItem(KEY) === '1'; } catch { return false; } })();

export const perfAvailable = () => config.local;
export const profilerAvailable = () => !!native();
export const useRenderLog = () => useSyncExternalStore(subscribe, getRenders, getRenders);

export function setRenderLog(on: boolean) {
  if (!config.local) return;
  renders = on;
  try { SecureStore.setItem(KEY, on ? '1' : '0'); } catch { /* quiet: still applies until restart */ }
  listeners.forEach(listener => listener());
  console.log(`PERF renders ${on ? 'on' : 'off'}`);
}

// One line per committed render: the props that changed, or «state/context» when none did (the cause is inside).
export function useWhyRender(name: string, props: Record<string, unknown>) {
  const previous = useRef<Record<string, unknown> | null>(null);
  useEffect(() => {
    if (!getRenders()) { previous.current = null; return; }
    const before = previous.current;
    previous.current = props;
    const changed = before ? Object.keys({ ...before, ...props }).filter(key => !Object.is(before[key], props[key])) : null;
    console.log(`PERF render ${name} ${changed === null ? 'first' : changed.length ? changed.join(',') : 'state/context'}`);
  });
}

// A new state object of a hook, which re-renders everything under its component
export function usePerfState(tag: string, value: unknown) {
  const seen = useRef(false);
  useEffect(() => {
    if (!seen.current) { seen.current = true; return; }
    if (getRenders()) console.log(`PERF state ${tag}`);
  }, [tag, value]);
}

export function startProfiling() { native()?.startProfiling(); }
export function stopProfiling(): string | null { return native()?.stopProfiling() ?? null; }

// adb: am broadcast -a com.arcanasense.PERF -p com.arcanasense.app --es cmd renders-on|renders-off|profile-start|profile-stop
export function listenForPerfCommands(): () => void {
  const perf = native();
  if (!perf) return () => {};
  perf.listen();
  const subscription = perf.addListener('onCommand', ({ cmd }) => {
    if (cmd === 'renders-on') setRenderLog(true);
    else if (cmd === 'renders-off') setRenderLog(false);
  });
  return () => subscription.remove();
}
