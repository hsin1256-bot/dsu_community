'use client';

/**
 * 로그인한 사용자의 보관함·개인 일정·알림 설정·키워드를 계정과 맞춥니다.
 *
 * - 화면들은 지금처럼 localStorage 를 읽고 씁니다. 이 모듈은 그 값을 계정(/api/my/data)과 주고받기만 합니다.
 * - 로그인하면: 계정에 저장된 값을 이 기기로 가져옴. 이 기기에서 처음 로그인하면 로그인 전 데이터도 계정에 합침
 * - 기기에서 바꾸면: 1초 뒤 바뀐 항목만 계정에 저장
 * - 앱으로 돌아오면: 다른 기기에서 바꾼 내용을 다시 가져옴
 * - 로그아웃하면: 이 기기에서 지움 (계정에는 남음). 공용 기기에서 다음 사람이 보지 못하게
 */

import { getCurrentAuthHeaders } from '@/lib/current-user';
import {
  ACCOUNT_DATA_KEYS,
  ACCOUNT_DATA_STORAGE,
  AccountData,
  AccountDataKey,
  mergeGuestData,
} from '@/lib/account-data';

/** 이 기기의 데이터가 어느 계정 것인지 (없으면 로그인 전 데이터) */
const OWNER_KEY = 'dsu_account_data_owner';
const PUSH_DELAY_MS = 1000;

let userId: string | null = null;
let ready = false;
let applying = false;
let starting: Promise<void> | null = null;
const pending = new Set<AccountDataKey>();
let timer: ReturnType<typeof setTimeout> | undefined;

function readLocal(key: AccountDataKey): unknown {
  try {
    const raw = localStorage.getItem(ACCOUNT_DATA_STORAGE[key].storageKey);
    return raw == null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** 계정에서 가져온 값을 기기에 씀. 화면이 다시 그려지도록 이벤트를 보내되, 다시 계정으로 보내지는 않음 */
function writeLocal(key: AccountDataKey, value: unknown) {
  const { storageKey, event } = ACCOUNT_DATA_STORAGE[key];
  applying = true;
  try {
    if (value === undefined) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify(value));
    window.dispatchEvent(new Event(event));
  } catch (e) {
    console.error('[account-sync] 기기에 저장 실패', e);
  } finally {
    applying = false;
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function fetchRemote(): Promise<AccountData | null | 'error'> {
  try {
    const res = await fetch('/api/my/data', { headers: await getCurrentAuthHeaders(), cache: 'no-store' });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) return 'error';
    return json.data && typeof json.data === 'object' ? (json.data as AccountData) : null;
  } catch {
    return 'error';
  }
}

async function sendPatch(patch: AccountData, keepalive = false): Promise<boolean> {
  try {
    const res = await fetch('/api/my/data', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...(await getCurrentAuthHeaders()) },
      body: JSON.stringify(patch),
      keepalive,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** 기기에서 바뀐 항목을 계정에 저장. 실패하면 다음 기회에 다시 보냄 */
export async function flushAccountSync(keepalive = false): Promise<void> {
  clearTimeout(timer);
  if (!userId || !ready || !pending.size) return;
  const keys = [...pending];
  pending.clear();
  const patch: AccountData = {};
  for (const key of keys) {
    const value = readLocal(key);
    if (value !== undefined) patch[key] = value;
  }
  if (!Object.keys(patch).length) return;
  // keepalive 요청은 64KB 까지만 보낼 수 있음
  const ok = await sendPatch(patch, keepalive && JSON.stringify(patch).length < 60_000);
  if (!ok) keys.forEach((k) => pending.add(k));
}

/** 화면에서 데이터가 바뀌었을 때 (각 항목의 *_updated 이벤트) */
export function noteLocalChange(key: AccountDataKey) {
  if (!userId || applying) return;
  pending.add(key);
  if (!ready) return; // 처음 가져오기가 끝나면 함께 보냄
  clearTimeout(timer);
  timer = setTimeout(() => void flushAccountSync(), PUSH_DELAY_MS);
}

async function start(id: string) {
  const remote = await fetchRemote();
  if (userId !== id) return; // 그사이 로그아웃·계정 변경
  if (remote === 'error') return; // 기기 데이터는 그대로 두고, 앱으로 돌아올 때 다시 시도

  let owner: string | null = null;
  try {
    owner = localStorage.getItem(OWNER_KEY);
  } catch {}

  const patch: AccountData = {};
  for (const key of ACCOUNT_DATA_KEYS) {
    const local = readLocal(key);
    const server = remote?.[key];
    let result: unknown;
    if (owner === id) {
      // 이 기기에서 이미 쓰던 계정: 계정 값이 기준. 아직 못 보낸 변경이 있으면 기기 값이 기준
      result = pending.has(key) || server === undefined ? local : server;
    } else if (!owner) {
      // 이 기기에서 처음 로그인: 로그인 전에 쓰던 데이터를 계정에 합침
      result = mergeGuestData(key, local, server);
    } else {
      // 다른 계정이 쓰던 데이터가 남아 있음: 섞지 않고 내 계정 값만
      result = server;
    }
    if (!same(result, local)) writeLocal(key, result);
    if (result !== undefined && !same(result, server)) patch[key] = result;
  }
  pending.clear();
  try {
    localStorage.setItem(OWNER_KEY, id);
  } catch {}
  ready = true;
  if (Object.keys(patch).length && !(await sendPatch(patch))) {
    (Object.keys(patch) as AccountDataKey[]).forEach((k) => pending.add(k));
  }
}

/** 로그인 상태가 확인되면 호출. 같은 계정이면 다른 기기에서 바뀐 내용만 다시 가져옴 */
export function startAccountSync(id: string): Promise<void> {
  if (userId !== id) {
    userId = id;
    ready = false;
    starting = null;
  }
  if (!starting) {
    starting = start(id).finally(() => {
      starting = null;
    });
  }
  return starting;
}

/** 앱으로 돌아왔을 때: 보낼 게 있으면 먼저 보내고, 계정 값을 다시 가져옴 */
export async function refreshAccountSync(): Promise<void> {
  if (!userId) return;
  if (!ready) return void startAccountSync(userId);
  await flushAccountSync();
  if (pending.size) return; // 저장 실패 → 덮어쓰지 않음
  const id = userId;
  const remote = await fetchRemote();
  if (remote === 'error' || !remote || userId !== id || pending.size) return;
  for (const key of ACCOUNT_DATA_KEYS) {
    if (remote[key] !== undefined && !same(remote[key], readLocal(key))) writeLocal(key, remote[key]);
  }
}

/** 로그인하지 않은 상태. 계정 데이터가 이 기기에 남아 있으면 지움 (계정에는 남아 있음) */
export function stopAccountSync() {
  clearTimeout(timer);
  userId = null;
  ready = false;
  starting = null;
  pending.clear();
  let owner: string | null = null;
  try {
    owner = localStorage.getItem(OWNER_KEY);
  } catch {}
  if (!owner) return;
  for (const key of ACCOUNT_DATA_KEYS) writeLocal(key, undefined);
  try {
    localStorage.removeItem(OWNER_KEY);
  } catch {}
}
