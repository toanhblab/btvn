/**
 * Xac thuc bo me bang MA PIN — khong tai khoan, khong email, khong mat khau.
 *
 * Nhieu gia dinh dung chung mot app (bo me chia se cho ban be), va ma PIN vua la
 * MAT KHAU vua la DANH TINH cua nha: nhap PIN -> tra ra dung mot nha. Vi vay hai
 * nha khong duoc trung PIN (unique index families_pin_idx, xem migrations/).
 *
 * PIN chi de tranh con tu sua/xoa bai tap va tranh nham nha, khong nham bao mat
 * manh (PRD muc 4.5 ghi ro dieu nay). Du vay van hash PIN va gioi han so lan
 * nhap sai de con khong mo mo ra duoc (PRD muc 10).
 *
 * Hai cookie, hai viec khac nhau:
 *
 *   btvn_parent  Phien cua bo me — mo duoc /bome, them/sua/xoa bai. Mac dinh het
 *                khi dong trinh duyet.
 *   btvn_nha     "May nay la cua nha nao" — CHI de man cua con biet phai hien
 *                danh sach con nao, khong mo duoc gi cua bo me. Song mot nam vi
 *                iPad cua cac con phai mo len la chay, khong dang nhap (PRD 4.5).
 */

import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { PIN_LEN, maNhaCoDinh } from './pin';
import { pinDanhRieng } from './i18n/ngonNgu';
import type { Key, Tham } from './i18n/chu';
import {
  findFamilyByPinHash,
  insertFamily,
  pinHashTaken,
  updateFamilyPinHash,
  type Family,
} from './store';

const PARENT_COOKIE = 'btvn_parent';
export const DEVICE_COOKIE = 'btvn_nha';
const SECRET = process.env.PIN_SECRET || 'dev-secret-doi-truoc-khi-deploy';

export { PIN_LEN, maNhaCoDinh };

/** PIN phai la dung 4 chu so — ban phim o man nhap chi co so nen day la chot cuoi. */
export const pinOk = (pin: string) => new RegExp(`^\\d{${PIN_LEN}}$`).test(pin);

/* ---------------- Hash PIN ---------------- */

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const hashPin = (pin: string) => sha256(`${SECRET}:${pin}`);

/** Nha nao dung ma PIN nay. null = khong nha nao. */
export async function findFamilyByPin(pin: string): Promise<Family | null> {
  if (!pinOk(pin)) return null;
  return findFamilyByPinHash(await hashPin(pin));
}

/* ---------------- Cookie co chu ky ----------------
 *
 * Cookie phai chua familyId de biet dang la nha nao, nhung familyId de doan
 * khong duoc — sua cookie thanh id nha khac la xem duoc du lieu nha do. Nen dinh
 * kem chu ky tinh tu PIN_SECRET; khong co secret thi khong ky duoc.
 */

async function sign(value: string): Promise<string> {
  return (await sha256(`${SECRET}:sig:${value}`)).slice(0, 32);
}

async function seal(familyId: string): Promise<string> {
  return `${familyId}.${await sign(familyId)}`;
}

async function unseal(raw: string | undefined): Promise<string | null> {
  if (!raw) return null;
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return null;
  const id = raw.slice(0, dot);
  return (await sign(id)) === raw.slice(dot + 1) ? id : null;
}

const baseOpts = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

const DEVICE_MAX_AGE = 60 * 60 * 24 * 365;

/* ---------------- Phien cua bo me ---------------- */

/**
 * @param remember  Bo me tu chon "Nho tren thiet bi nay".
 *   Mac dinh FALSE — PRD 4.5 noi khong duoc nho PIN tren iPad cua con vi day la
 *   may dung chung; nho o do thi PIN mat tac dung. Chi nho khi bo me chu dong tick.
 * @param pin  Chinh ma vua nhap — chi de biet co phai PIN demo khong.
 *
 * Gan luon may vao nha: bo me vua nhap PIN thi may nay ro rang la cua nha do, nho
 * vay bam "Man hinh cua con" la xem duoc ngay. Di qua `setDeviceFamily` nhu moi
 * duong gan may khac, khong tu `jar.set` — o day nha cua phien va nha gan may la
 * MOT nen no khong go phien vua dat.
 *
 * TRU PIN DEMO: ba ma 1111/2222/3333 ai cung biet va captain nhap chung ngay tren
 * may cua minh de demo. Gan may la gan MOT NAM, nen het phien bo me (dong trinh
 * duyet, khong tick "nho") thi `viewingFamilyId` roi ve cookie thiet bi va man cua
 * con hien nha demo tieng Nhat — dung ngay tren may nha minh. Nhap PIN demo chi mo
 * PHIEN bo me; het phien la may tro lai nha cu.
 */
export async function signIn(familyId: string, remember: boolean, pin: string): Promise<void> {
  const jar = await cookies();
  jar.set(PARENT_COOKIE, await seal(familyId), {
    ...baseOpts,
    maxAge: remember ? 60 * 60 * 24 * 30 : undefined, // undefined = het khi dong trinh duyet
  });
  await ganMaySauKhiNhapPin(familyId, pin);
}

/**
 * Gan may sau khi NHAP PIN — tra ve false neu KHONG gan vi day la PIN demo.
 *
 * Luat o MOT cho cho ca hai duong nhap PIN (`signIn` mo phan bo me, POST
 * /api/nha gan may o man "Day la may cua nha nao?"): ba ma demo ai cung biet,
 * ma gan may la gan MOT NAM — go 1111 mot lan tren iPad cua cac con la tu do
 * man cua con hien nha Nhat. Muon may vao han nha demo thi mo link
 * /nha/demo-ja, duong do CO Y giu nguyen.
 */
export async function ganMaySauKhiNhapPin(familyId: string, pin: string): Promise<boolean> {
  if (pinDanhRieng(pin)) return false;
  await setDeviceFamily(familyId);
  return true;
}

/**
 * Dong phien bo me. KHONG xoa cookie thiet bi: man cua con phai mo len la chay,
 * ke ca khi phan bo me da dong (iPad dung chung, PRD 4.5).
 *
 * Nut "Quen PIN tren thiet bi nay" da bo o issue #17; tu 2026-10-22 nut "Dang
 * xuat" (app/bome/(khung)/NutDangXuat.tsx, o man Cai dat va thanh ben Macbook)
 * goi `DELETE /api/pin` de bo me dong phan cua minh tren may nay.
 */
export async function signOut(): Promise<void> {
  (await cookies()).delete(PARENT_COOKIE);
}

/* ---------------- Mot nha duy nhat (khong passcode) ----------------
 *
 * Tu 2026-12-08 chi nha captain dung app: `maNhaCoDinh()` (lib/pin.ts) cho ma
 * PIN cua nha do, mac dinh 0308 (doi duoc bang BTVN_MA_NHA). Tim ra nha mang ma do thi ca phan bo me lan man
 * cua con deu la nha do — khong can nhap PIN, khong can gan may, cookie bi bo qua.
 *
 * KHONG tim ra (DB chua co nha mang ma do, hoac PIN_SECRET khac nen hash lech)
 * thi tra null va moi thu chay nhu cu, nhap PIN nhu truoc — tuc la loi thi app
 * khoa lai chu khong mo ra mot nha nao khac.
 *
 * Nho id theo ma: id nha khong doi, ma moi request goi `viewingFamilyId` nhieu
 * lan. Chi nho khi TIM THAY — chua co nha thi lan sau tim lai.
 */
const nhoNhaCoDinh = new Map<string, string>();

export async function nhaCoDinhId(): Promise<string | null> {
  const ma = maNhaCoDinh();
  if (!ma) return null;
  const daNho = nhoNhaCoDinh.get(ma);
  if (daNho) return daNho;
  const nha = await findFamilyByPin(ma);
  if (!nha) return null;
  nhoNhaCoDinh.set(ma, nha.id);
  return nha.id;
}

/** App dang ghim vao mot nha — man nhap PIN, nut Dang xuat, doi PIN deu an. */
export async function khongCanPin(): Promise<boolean> {
  return (await nhaCoDinhId()) !== null;
}

/**
 * Nha cua phien bo me hien tai. null = chua nhap PIN.
 * Ghim vao mot nha (xem `nhaCoDinhId`) thi luon la nha do.
 */
export async function parentFamilyId(): Promise<string | null> {
  return (await nhaCoDinhId()) ?? unseal((await cookies()).get(PARENT_COOKIE)?.value);
}

export async function isParent(): Promise<boolean> {
  return (await parentFamilyId()) !== null;
}

/* ---------------- Nha gan voi thiet bi ---------------- */

export async function deviceFamilyId(): Promise<string | null> {
  return (await nhaCoDinhId()) ?? unseal((await cookies()).get(DEVICE_COOKIE)?.value);
}

/**
 * GAN MAY VAO MOT NHA phai GO phien bo me neu phien do la CUA NHA KHAC — luat
 * nay o day, khong o tung route, de MOI duong gan may deu thua huong.
 *
 * Vi sao phai go: `viewingFamilyId` uu tien phien bo me, nen neu chi doi cookie
 * thiet bi thi gan may sang nha khac xong man cua con van hien nha cu — ma man
 * nhap PIN tu chuyen huong di khi da co phien, va nut "Quen PIN tren thiet bi
 * nay" da bo (issue #17), nen se khong con duong nao doi nha trong app.
 *
 * Gan LAI chinh nha dang o thi GIU nguyen phien: bo me dang lam viec o phan cua
 * minh ma bi dang xuat chi vi bam link cua chinh nha minh la vo ly.
 *
 * Hai duong gan may, cung mot luat: POST /api/nha (man "Day la may cua nha
 * nao?") di qua `setDeviceFamily`, con link /nha/<slug> di qua
 * `attachFamilyLink` vi no dat cookie tren mot response redirect da tao san.
 */
async function laPhienCuaNhaKhac(familyId: string): Promise<boolean> {
  const phienBoMe = await parentFamilyId();
  return phienBoMe !== null && phienBoMe !== familyId;
}

/** Gan thiet bi nay vao mot nha (goi trong route handler). */
export async function setDeviceFamily(familyId: string): Promise<void> {
  const doiNha = await laPhienCuaNhaKhac(familyId);
  const jar = await cookies();
  jar.set(DEVICE_COOKIE, await seal(familyId), { ...baseOpts, maxAge: DEVICE_MAX_AGE });
  if (doiNha) jar.delete(PARENT_COOKIE);
}

/**
 * Gan thiet bi khi tra ve mot response da tao san (vi du redirect). KHONG export:
 * no dat cookie thiet bi ma khong kiem phien bo me, tuc dung la duong gan may thu
 * ba ma luat tren cam. Ngoai tep nay chi co `setDeviceFamily` / `attachFamilyLink`.
 */
async function attachDeviceFamily(res: NextResponse, familyId: string): Promise<void> {
  res.cookies.set(DEVICE_COOKIE, await seal(familyId), { ...baseOpts, maxAge: DEVICE_MAX_AGE });
}

/** `setDeviceFamily` cho mot response da tao san — cung luat go phien bo me. */
export async function attachFamilyLink(res: NextResponse, familyId: string): Promise<void> {
  const doiNha = await laPhienCuaNhaKhac(familyId);
  await attachDeviceFamily(res, familyId);
  if (doiNha) res.cookies.set(PARENT_COOKIE, '', { ...baseOpts, maxAge: 0 });
}

/**
 * Nha dang xem o man cua con.
 *
 * Uu tien phien bo me: bo me dang mo /con de xem thu tren dien thoai cua minh
 * thi phai thay dung nha minh, ke ca khi may do tung duoc gan vao nha khac.
 */
export async function viewingFamilyId(): Promise<string | null> {
  return (await parentFamilyId()) ?? (await deviceFamilyId());
}

/* ---------------- Tao nha / doi PIN ----------------
 *
 * Loi tra ve la KHOA dich (cau tieng Viet goc, lib/i18n/chu.ts) + tham so, de
 * route handler dich sang ngon ngu cua nha dang mo (`T(loi, tham)`) — tep nay
 * khong tu dich vi lib/i18n/server.ts import nguoc lai tep nay.
 */

export interface LoiPin { ok: false; error: Key; tham?: Tham }

export type CreateResult =
  | { ok: true; family: Family }
  | LoiPin;

/**
 * Ba ma PIN demo (PIN_DEMO) bi giu cho vinh vien — chan o ca tao nha lan doi PIN
 * de khong ai dang ky trung roi gap loi "co nha khac dung" kho hieu (nha demo
 * co the chua duoc nap tren DB nay, nen kiem theo DANH SACH, khong theo DB).
 */
const LOI_PIN_DEMO: LoiPin = { ok: false, error: 'Mã PIN này dành riêng cho bản demo, chọn mã khác nhé.' };

export async function createFamily(name: string, pin: string): Promise<CreateResult> {
  if (!pinOk(pin)) return { ok: false, error: 'Mã PIN phải là {n} chữ số.', tham: { n: PIN_LEN } };
  if (pinDanhRieng(pin)) return LOI_PIN_DEMO;
  const hash = await hashPin(pin);
  if (await pinHashTaken(hash)) {
    return { ok: false, error: 'Mã PIN này có nhà khác dùng rồi, chọn mã khác nhé.' };
  }
  return { ok: true, family: await insertFamily(name, hash) };
}

export async function changePin(
  familyId: string,
  oldPin: string,
  newPin: string
): Promise<{ ok: true } | LoiPin> {
  const current = await findFamilyByPin(oldPin);
  if (!current || current.id !== familyId) {
    return { ok: false, error: 'Mã PIN cũ không đúng.' };
  }
  if (!pinOk(newPin)) return { ok: false, error: 'Mã PIN mới phải là {n} chữ số.', tham: { n: PIN_LEN } };
  if (pinDanhRieng(newPin)) return LOI_PIN_DEMO;

  const hash = await hashPin(newPin);
  if (await pinHashTaken(hash, familyId)) {
    return { ok: false, error: 'Mã PIN này có nhà khác dùng rồi, chọn mã khác nhé.' };
  }
  await updateFamilyPinHash(familyId, hash);
  return { ok: true };
}

/* ---------------- Chan mo PIN ----------------
 *
 * Dem trong RAM nen tren Vercel moi instance dem rieng — chan duoc tre ngoi mo
 * lien tuc, khong chan duoc may quet co to chuc. Voi khoang muoi nha va du lieu
 * khong co gi nhay cam thi chap nhan duoc (PRD muc 10).
 */

const attempts = new Map<string, { count: number; until: number }>();
const MAX_TRIES = 5;
const LOCK_MS = 60_000;

export function isLocked(key: string): number {
  const a = attempts.get(key);
  if (a && a.until > Date.now()) return Math.ceil((a.until - Date.now()) / 1000);
  return 0;
}

export function recordFail(key: string): void {
  const a = attempts.get(key) ?? { count: 0, until: 0 };
  a.count += 1;
  if (a.count >= MAX_TRIES) { a.until = Date.now() + LOCK_MS; a.count = 0; }
  attempts.set(key, a);
}

export function recordSuccess(key: string): void {
  attempts.delete(key);
}

/**
 * Mot lan nhap PIN: kiem tra khoa, tra ve nha tuong ung, ghi nhan sai/dung.
 *
 * Dung chung cho ca hai duong nhap PIN (mo phan bo me, va gan iPad vao nha) de
 * hai duong khong the co gioi han khac nhau — bo qua mot duong la coi nhu khong
 * co gioi han nao.
 *
 * BA MA DEMO LA TRUNG TINH: khong recordSuccess ma cung khong recordFail, bo dem
 * giu nguyen. Chung tra ra mot nha THAT (seed-demo chay trong `npm run build`) va
 * duoc in cong khai o README + HUONG-DAN-BO-ME, nen neu chung xoa bo dem nhu mot
 * lan nhap dung thi bo chan mo PIN het tac dung: sai 4 lan -> go 1111 -> bo dem ve
 * 0 -> lap lai vo han, khong bao gio cham khoa 60 giay, va phan thuong cua nguoi
 * mo la phan bo me cua mot nha THAT.
 *
 * @param ipKey  Khoa dem, thuong la IP. Cung IP thi dung chung han muc.
 */
export async function attemptPin(
  pin: string,
  ipKey: string
): Promise<{ ok: true; family: Family } | (LoiPin & { status: number })> {
  const wait = isLocked(ipKey);
  if (wait > 0) {
    return { ok: false, status: 429, error: 'Sai nhiều lần quá. Thử lại sau {n} giây.', tham: { n: wait } };
  }

  const family = await findFamilyByPin(pin);
  const demo = pinDanhRieng(pin);
  if (!family) {
    if (!demo) recordFail(ipKey);
    return { ok: false, status: 401, error: 'Mã PIN không đúng.' };
  }

  if (!demo) recordSuccess(ipKey);
  return { ok: true, family };
}
