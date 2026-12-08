import { NextResponse } from 'next/server';
import { attemptPin, changePin, khongCanPin, parentFamilyId, signIn, signOut } from '@/lib/auth';
import { chu } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

/** GET — kiem tra thiet bi nay da mo khoa chua (man PIN dung de tu chuyen huong). */
export async function GET() {
  return NextResponse.json({ unlocked: (await parentFamilyId()) !== null });
}

/**
 * POST { pin, remember } — nhap PIN de mo phan bo me.
 *
 * PIN vua la mat khau vua la danh tinh: no quyet dinh LA NHA NAO, khong chi
 * dung/sai. Gioi han so lan nhap sai theo IP (PRD muc 10).
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const pin = String(body?.pin ?? '');
  const key = req.headers.get('x-forwarded-for') ?? 'local';

  const tried = await attemptPin(pin, key);
  if (!tried.ok) {
    const T = await chu();
    return NextResponse.json({ error: T(tried.error, tried.tham) }, { status: tried.status });
  }

  // remember mac dinh false — PRD 4.5: KHONG nho PIN tren iPad dung chung cua cac con.
  await signIn(tried.family.id, body?.remember === true, pin);
  return NextResponse.json({ ok: true, family: tried.family });
}

/**
 * PATCH { oldPin, newPin } — doi ma PIN cua nha.
 *
 * Khong dang xuat cac thiet bi khac: cookie phien ky theo id cua nha chu khong
 * theo PIN. Dong phan bo me tren mot may la bam "Dang xuat" tren may do (DELETE
 * ben duoi).
 */
export async function PATCH(req: Request) {
  const T = await chu();
  const familyId = await parentFamilyId();
  if (!familyId) return NextResponse.json({ error: T('Cần mã PIN của bố mẹ.') }, { status: 401 });
  // App ghim vao nha co ma nay (lib/pin.ts): doi PIN di la app khong tim ra nha
  // minh nua va quay ve man nhap PIN. Khoa han, man Cai dat cung da an nut nay.
  if (await khongCanPin()) {
    return NextResponse.json({ error: T('App đang dùng riêng cho nhà mình, không cần mã PIN.') }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const result = await changePin(familyId, String(body?.oldPin ?? ''), String(body?.newPin ?? ''));
  if (!result.ok) return NextResponse.json({ error: T(result.error, result.tham) }, { status: 400 });

  return NextResponse.json({ ok: true });
}

/** DELETE — dang xuat phan bo me tren thiet bi nay (van giu "may nay la cua nha nao"). */
export async function DELETE() {
  await signOut();
  return NextResponse.json({ ok: true });
}
