// Simulator inputs in the address bar, so a teacher can share a link that opens a simulator
// with chosen inputs ("exercise links"). Inputs travel as in.<key>=<value> beside tab=sims and
// sim=<id>. A simulator panel swaps useState for useSimInput (one field) or useSimForm (an object
// of fields); its value starts from the URL when one is given and is written back as it changes.
// Keys are prefixed with the panel name (caesar_text), so two panels never read each other's input.
import { useEffect, useRef, useState } from 'react';
import { INPUT_PREFIX, LAB_SIM_IDS, MAX_INPUT_CHARS } from '../../../shared/labSims.js';

// Inputs of the mounted panels that differ from their defaults: key -> text.
const live = new Map();
// in.* keys this page has read or written, which syncUrl may remove.
const written = new Set();
let activeSim = '';

const KEY_PATTERN = /^[A-Za-z]\w{0,39}$/;

function searchParams() {
  if (typeof window === 'undefined') return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

function toText(value) {
  if (typeof value === 'boolean') return value ? '1' : '0';
  return String(value ?? '');
}

function fromText(text, fallback, options) {
  if (text === null || text === undefined || text.length > MAX_INPUT_CHARS) return fallback;
  let value;
  if (typeof fallback === 'number') {
    value = Number(text);
    if (text.trim() === '' || !Number.isFinite(value)) return fallback;
  } else if (typeof fallback === 'boolean') {
    if (text !== '1' && text !== '0') return fallback;
    value = text === '1';
  } else {
    value = text;
  }
  if (Array.isArray(options) && !options.includes(value)) return fallback;
  return value;
}

export function readSimInput(key, fallback, options) {
  if (!KEY_PATTERN.test(key)) return fallback;
  written.add(key);
  return fromText(searchParams().get(INPUT_PREFIX + key), fallback, options);
}

function syncUrl() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.searchParams.get('tab') !== 'sims') return;
  for (const key of written) url.searchParams.delete(INPUT_PREFIX + key);
  for (const [key, text] of live) url.searchParams.set(INPUT_PREFIX + key, text);
  if (url.search !== window.location.search) window.history.replaceState(window.history.state, '', url);
}

function publish(entries) {
  for (const [key, text, fallbackText] of entries) {
    written.add(key);
    if (text === fallbackText) live.delete(key);
    else live.set(key, text);
  }
  syncUrl();
}

function retract(keys) {
  for (const key of keys) live.delete(key);
  syncUrl();
}

// One input. options: the allowed values (a URL value outside them is ignored).
export function useSimInput(key, fallback, options) {
  const [value, setValue] = useState(() => readSimInput(key, fallback, options));
  useEffect(() => {
    publish([[key, toText(value), toText(fallback)]]);
    return () => retract([key]);
  }, [key, value, fallback]);
  return [value, setValue];
}

const isSimple = (v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
// Preset names and ids are not inputs.
const isShared = ([field, fallback]) => field !== 'label' && field !== 'id' && isSimple(fallback);

// An object of inputs: each string, number or boolean field becomes <prefix>_<field>.
// Other fields (arrays, nested objects, a preset's label and id) are kept from the defaults.
export function readSimForm(prefix, defaults) {
  const form = { ...defaults };
  for (const [field, fallback] of Object.entries(defaults).filter(isShared)) {
    form[field] = readSimInput(`${prefix}_${field}`, fallback);
  }
  return form;
}

export function useSimForm(prefix, defaults) {
  const [form, setForm] = useState(() => readSimForm(prefix, defaults));
  // A panel's defaults never change, but callers may pass a fresh object each render.
  const initialDefaults = useRef(defaults);
  useEffect(() => {
    const entries = Object.entries(initialDefaults.current)
      .filter(isShared)
      .map(([field, fallback]) => [`${prefix}_${field}`, toText(form[field]), toText(fallback)]);
    publish(entries);
    return () => retract(entries.map(([key]) => key));
  }, [prefix, form]);
  return [form, setForm];
}

// Called by the simulators tab when a simulator is shown.
export function setActiveSim(id) {
  activeSim = LAB_SIM_IDS.includes(id) ? id : '';
}

// Drops every in.* key from a URL (used when switching simulators).
export function clearInputs(url) {
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith(INPUT_PREFIX)) url.searchParams.delete(key);
  }
  written.clear();
  return url;
}

// sim=<id>&in.x=... for the simulator on screen, or '' when none has been shown yet.
export function simQuery() {
  if (!activeSim) return '';
  const params = new URLSearchParams({ sim: activeSim });
  for (const [key, text] of live) params.set(INPUT_PREFIX + key, text);
  return params.toString();
}

// Full address of the simulator on screen with its current inputs.
export function exerciseLink() {
  const query = simQuery();
  if (!query || typeof window === 'undefined') return '';
  return `${window.location.origin}/lab?tab=sims&${query}`;
}

// For a panel's first result: inputs from a shared link may be invalid, so a throw falls back
// to the result for the built-in preset.
export function firstRun(compute, fallback) {
  try {
    return compute();
  } catch {
    return fallback();
  }
}

function hasLinkInputs(prefix) {
  const start = `${INPUT_PREFIX}${prefix}_`;
  return [...searchParams().keys()].some((key) => key.startsWith(start));
}

// For panels that compute their result when "Run" is pressed: when the page was opened with
// inputs for this panel, run it once with them so the link shows its result straight away.
export function useLinkRun(prefix, run) {
  const [fromLink] = useState(() => hasLinkInputs(prefix));
  // The first render's run, which sees the inputs read from the link.
  const initialRun = useRef(run);
  useEffect(() => {
    if (fromLink) initialRun.current();
  }, [fromLink]);
}

// Shares a value the panel keeps in another shape (for example a table written as text).
// The panel reads it back once with readSimInput.
export function useShareSimInput(key, text, fallbackText) {
  useEffect(() => {
    publish([[key, text, fallbackText]]);
    return () => retract([key]);
  }, [key, text, fallbackText]);
}
