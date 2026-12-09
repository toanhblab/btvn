/**
 * App GHIM vao mot nha — bo passcode (captain 2026-12-08: "chi nha minh dung app,
 * bo passcode, dung du lieu nha co ma 0308 tren production"; ma ghi thang vao
 * code, khong can dat gi tren Vercel).
 *
 * Phan lon bai dung ma GIA ('2468') qua BTVN_MA_NHA; bai cuoi kiem MAC DINH 0308
 * khi khong dat bien nao.
 *
 * Luat nam o lib/pin.ts (`maNhaCoDinh`) + lib/auth.ts (`nhaCoDinhId`): co nha
 * mang ma do thi MOI duong doc/ghi la nha do, khong man PIN, khong man chon nha,
 * cookie bi bo qua. Khong tim ra nha thi chay nhu cu (nhap PIN) — loi thi app
 * khoa lai, khong mo ra nha nao khac.
 *
 * Chay THAT tren PGlite trong RAM, goi chinh proxy.ts va route handler.
 */

import { test, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.BTVN_PGLITE_DIR = 'memory://';
delete process.env.DATABASE_URL; delete process.env.POSTGRES_URL;
delete process.env.DATABASE_URL_UNPOOLED; delete process.env.POSTGRES_URL_NON_POOLING;
delete process.env.BTVN_MA_NHA;

const hu = new Map<string, string>();

mock.module('next/headers', {
  namedExports: {
    cookies: async () => ({
      get: (ten: string) => (hu.has(ten) ? { name: ten, value: hu.get(ten)! } : undefined),
      set: (ten: string, giaTri: string) => { hu.set(ten, giaTri); },
      delete: (ten: string) => { hu.delete(ten); },
    }),
    headers: async () => new Headers(),
  },
});

const { chayMigrations } = await import('../scripts/db.mjs');
const { query, queryTx } = await import('./db.ts');
const { maNhaCoDinh, MA_NHA_MAC_DINH } = await import('./pin.ts');
const { signIn, hashPin, parentFamilyId, viewingFamilyId, deviceFamilyId, khongCanPin, nhaCoDinhId } =
  await import('./auth.ts');
const { insertFamily } = await import('./store.ts');
const { NextRequest } = await import('next/server');
const proxy = (await import('../proxy.ts')).default;
const pinRoute = await import('../app/api/pin/route.ts');
const familiesRoute = await import('../app/api/families/route.ts');

const PIN_B = '5678';
const MA = '2468';
let nhaMinh: { id: string };
let nhaB: { id: string };
/** Cookie that cua nha B, chup lai luc CHUA ghim nha (signIn dat duoc binh thuong). */
let cookieNhaB = new Map<string, string>();

before(async () => {
  await chayMigrations({
    ten: 'PGlite',
    query: (t: string, p: unknown[] = []) => query(t, p),
    chayGoi: async (cau: { sql: string; params?: unknown[] }[]) => { await queryTx(cau); },
  });
  nhaB = await insertFamily('Nha B', await hashPin(PIN_B));
});

beforeEach(() => {
  hu.clear();
  process.env.BTVN_MA_NHA = MA;
});

const demNha = async () => Number((await query<{ n: number }>('SELECT count(*)::int AS n FROM families'))[0].n);

test('maNhaCoDinh: khong dat bien = 0308 ghi trong code; dat ma khac thi doi; chuoi rong = nhieu nha', () => {
  delete process.env.BTVN_MA_NHA;
  assert.equal(MA_NHA_MAC_DINH, '0308');
  assert.equal(maNhaCoDinh(), '0308');
  process.env.BTVN_MA_NHA = ` ${MA} `;
  assert.equal(maNhaCoDinh(), MA);
  process.env.BTVN_MA_NHA = '';
  assert.equal(maNhaCoDinh(), null);
});

test('CHUA co nha ghim trong DB: van nhu cu — khong cookie thi khong vao, nhap PIN thi vao nha do', async () => {
  assert.equal(await nhaCoDinhId(), null);
  assert.equal(await khongCanPin(), false);
  assert.equal(await parentFamilyId(), null, 'khong mo ra nha nao');
  assert.equal(await viewingFamilyId(), null);
  await signIn(nhaB.id, true, PIN_B);
  assert.equal(await parentFamilyId(), nhaB.id);
  cookieNhaB = new Map(hu);
});

test('CO nha ghim: khong cookie nao van vao thang nha ghim, ca bo me lan man cua con', async () => {
  nhaMinh = await insertFamily('Nha minh', await hashPin(MA));
  assert.equal(hu.size, 0, 'khong co cookie nao');
  assert.equal(await nhaCoDinhId(), nhaMinh.id);
  assert.equal(await khongCanPin(), true);
  assert.equal(await parentFamilyId(), nhaMinh.id);
  assert.equal(await deviceFamilyId(), nhaMinh.id);
  assert.equal(await viewingFamilyId(), nhaMinh.id);
});

test('cookie cua nha khac bi bo qua: moi duong van la nha ghim', async () => {
  for (const [k, v] of cookieNhaB) hu.set(k, v);
  assert.ok(hu.get('btvn_parent') && hu.get('btvn_nha'), 'co cookie phien + thiet bi cua nha B');
  assert.equal(await parentFamilyId(), nhaMinh.id);
  assert.equal(await viewingFamilyId(), nhaMinh.id);
});

test('proxy: ghim nha thi /bome mo thang, khong day ve /bome/pin', () => {
  const res = proxy(new NextRequest('http://localhost/bome/them'));
  assert.equal(res.headers.get('location'), null);
  assert.equal(res.status, 200);
});

test('proxy: BTVN_MA_NHA rong (nhieu nha) thi van chan nhu cu', () => {
  process.env.BTVN_MA_NHA = '';
  const res = proxy(new NextRequest('http://localhost/bome/them'));
  assert.match(res.headers.get('location') ?? '', /\/bome\/pin\?tiep=%2Fbome%2Fthem$/);
});

test('ghim nha thi KHONG doi duoc PIN — doi di la app mat nha minh', async () => {
  const res = await pinRoute.PATCH(new Request('http://localhost/api/pin', {
    method: 'PATCH',
    body: JSON.stringify({ oldPin: MA, newPin: '9876' }),
  }));
  assert.equal(res.status, 409);
  assert.equal(await nhaCoDinhId(), nhaMinh.id, 'nha ghim van tim ra');
  const { findFamilyByPin } = await import('./auth.ts');
  assert.equal((await findFamilyByPin(MA))?.id, nhaMinh.id, 'PIN trong DB khong doi');
});

test('ghim nha thi KHONG tao them nha moi', async () => {
  const truoc = await demNha();
  const res = await familiesRoute.POST(new Request('http://localhost/api/families', {
    method: 'POST',
    body: JSON.stringify({ name: 'Nha la', pin: '4444' }),
  }));
  assert.equal(res.status, 409);
  assert.equal(await demNha(), truoc);
});

test('BTVN_MA_NHA tro toi ma khong co nha: lui ve che do nhap PIN, khong mo nha ghim', async () => {
  process.env.BTVN_MA_NHA = '9999';
  assert.equal(await khongCanPin(), false);
  assert.equal(await parentFamilyId(), null);
  await signIn(nhaB.id, true, PIN_B);
  assert.equal(await parentFamilyId(), nhaB.id);
});

test('KHONG dat BTVN_MA_NHA (nhu production hien tai): app tu ghim vao nha 0308, khong can cookie', async () => {
  delete process.env.BTVN_MA_NHA;
  const nha0308 = await insertFamily('Nha 0308', await hashPin('0308'));
  assert.equal(await parentFamilyId(), nha0308.id);
  assert.equal(await viewingFamilyId(), nha0308.id);
  assert.equal(await khongCanPin(), true);
  const res = proxy(new NextRequest('http://localhost/bome'));
  assert.equal(res.headers.get('location'), null, 'proxy khong day ve /bome/pin');
});
