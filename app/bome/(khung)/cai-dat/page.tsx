import Link from 'next/link';
import { redirect } from 'next/navigation';
import { khongCanPin, parentFamilyId } from '@/lib/auth';
import { getFamilyById, listBooks, listChildren, listChores, todayISO, trangThaiDonVideo } from '@/lib/store';
import type { LanDonVideo } from '@/lib/store';
import { hasNeon } from '@/lib/db';
import { SO_NGAY_GIU_VIDEO, SO_VIDEO_MOI_NHAT_GIU_LAI, laNhaDemo, lauKhongDon } from '@/lib/donVideo';
import CaiDat from './CaiDat';
import { chu } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

/**
 * Cai dat — nen tu stitch-parent 05 (dien thoai) va stitch-parent-macbook 01
 * (Macbook), NHUNG doi noi dung.
 *
 * Ban Stitch co email, "Dang xuat", "Goi dang ky". PRD muc 4.5 chot khong tai
 * khoan / khong email / khong mat khau, va muc 5 de "tai khoan that" ra ngoai
 * pham vi. Nen man nay chuyen thanh: ho so nha, ho so cac con, doi ma PIN, va
 * "Dang xuat" phan bo me tren thiet bi nay (DELETE /api/pin).
 */
export default async function Page() {
  const familyId = await parentFamilyId();
  if (!familyId) redirect('/bome/pin');

  const [children, family, chores, books, lanDon] = await Promise.all([
    listChildren(familyId),
    getFamilyById(familyId),
    listChores(familyId),
    listBooks(familyId),
    trangThaiDonVideo(familyId),
  ]);
  if (!family) redirect('/bome/pin');
  const T = await chu();
  // App ghim vao mot nha (lib/pin.ts): khong co PIN nao, an moi cau noi ve PIN.
  const coPin = !(await khongCanPin());

  /** Luot nao chua ket thuc tu te thi to do — chay xong ma sai cung vay. */
  const hong = (l: LanDonVideo | null) => Boolean(l && (l.coLoi || l.chuaXong));

  // Ham nay noi MOT luot da chay ra sao, va che do luon duoc xet: mot luot chay
  // THU khong xoa gi nen khong bao gio duoc goi la "da don".
  const dongTrangThai = (l: LanDonVideo) =>
    l.coLoi
      ? T('Lần chạy ngày {date} bị lỗi giữa chừng.', { date: l.ngay })
      : l.chuaXong
        ? T('Lần chạy ngày {date} chưa chạy xong.', { date: l.ngay })
        : l.cheDo === 'thu'
          ? T('Đã chạy thử ngày {date} — chưa xoá gì cả.', { date: l.ngay })
          : T('Đã dọn ngày {date} — {n} video của nhà mình.', { date: l.ngay, n: l.soCuaNha });

  // "Lau khong co luot nao" la cau hoi ve DONG MOI NHAT, khong phai ve tung luot:
  // hoi no cho ca dong thu hai thi ra hai cau "lan gan nhat" voi hai ngay khac
  // nhau. Va cau tra loi noi ve LAN CHAY, khong noi ve lan don — dong moi nhat
  // co the la mot luot chay thu, ma luot do khong xoa gi.
  //
  // KHONG CO dong nao cung la mot cau tra loi, va la cau dang lo nhat: do dung
  // la thu mot ban deploy thieu CRON_SECRET de lai — route tra 401 moi dem nen
  // khong dong nao duoc ghi bao gio. Coi no la "van on" thi cai hong de xay ra
  // nhat lai thanh cai duy nhat khong bao gio to do.
  const lauKhongChay = !lanDon.moiNhat || lauKhongDon(lanDon.moiNhat.ngay, todayISO());

  return (
    <main className="px-p-page pt-4 xl:max-w-[1080px] xl:mx-auto xl:px-12 xl:py-12">
      <h1 className="text-p-headline text-on-background mb-1">{T('Cài đặt')}</h1>
      {coPin ? (
        <p className="text-p-body-sm text-on-surface-variant mb-5 xl:text-p-body xl:max-w-3xl xl:mb-8">
          {T('Nhà mình dùng chung một mã PIN, không cần tài khoản. Nhà khác dùng mã riêng của họ và không thấy được gì của nhà mình.')}
        </p>
      ) : (
        <div className="mb-5 xl:mb-8" />
      )}

      {/* Tu 1280px chia hai cot (ban thiet ke 01): trai la ho so cac con, phai la
          ten nha / ma PIN / vung nguy hiem. Duoi 1280px hai khung chi la the
          <div> thuong nen thu tu doc van y nguyen ban dien thoai. */}
      <div className="xl:grid xl:grid-cols-2 xl:gap-6 xl:items-start">
        <div>
          {/* Loi di sang man hinh cua tre. Tu 1280px thanh ben trai da co san loi
              nay o day duoi nen bo di cho khoi lap. */}
          <Link
            href="/con"
            className="w-full bg-surface-container-lowest rounded-card card-shadow p-3 flex items-center gap-3
                       min-h-p-tap mb-4 xl:hidden"
          >
            <span className="w-9 h-9 rounded-lg bg-primary-fixed flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-primary">tablet_android</span>
            </span>
            <span className="flex-1">
              <span className="block text-p-body text-on-surface font-bold">{T('Mở màn hình của con')}</span>
              <span className="block text-p-body-sm text-on-surface-variant">
                {T('Xem đúng những gì các con đang thấy trên iPad')}
              </span>
            </span>
            <span className="material-symbols-outlined text-outline">chevron_right</span>
          </Link>

          <section className="xl:bg-surface-container-lowest xl:rounded-card xl:shadow-[0_2px_8px_rgba(0,0,0,0.10)] xl:p-6">
            <h2 className="text-p-label uppercase text-on-surface-variant mb-2">{T('Hồ sơ các con')}</h2>
            <p className="text-p-body-sm text-on-surface-variant mb-2 xl:mb-4">
              {T('Bấm vào một con để đổi tên, ảnh, lớp, màu riêng — hoặc xoá.')}
            </p>
            <div className="flex flex-col gap-p-tight mb-3 xl:mb-4">
              {children.map((c) => (
                <Link
                  key={c.id}
                  href={`/bome/con/${c.id}/sua`}
                  className="bg-surface-container-lowest rounded-card card-shadow p-3 flex items-center gap-3
                             min-h-p-tap xl:shadow-none xl:border xl:border-outline-variant/40 xl:p-4"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.avatarUrl} alt="" className="w-10 h-10 rounded-full object-cover shrink-0 xl:w-12 xl:h-12" />
                  <span className="flex-1">
                    <span className="block text-p-body text-on-surface font-bold">{c.name}</span>
                    <span className="block text-p-body-sm text-on-surface-variant">{c.grade}</span>
                  </span>
                  <span className="material-symbols-outlined text-outline">chevron_right</span>
                </Link>
              ))}
            </div>

            <Link
              href="/bome/them-con"
              className="w-full rounded-card min-h-p-tap h-12 border-2 border-primary text-primary
                         text-p-body font-bold flex items-center justify-center gap-1.5 mb-5 xl:mb-0"
            >
              <span className="material-symbols-outlined">person_add</span>
              {T('Thêm con')}
            </Link>
          </section>

          {/* Cai thanh app tren may cua con (issue #70). Chi la HUONG DAN: viec cai
              do trinh duyet lam (app/manifest.ts + icon), khong co nut nao goi
              duoc tu trang. Buoc theo iOS vi may cua cac con la iPhone/iPad; mot
              dong cho Android/Chrome. HUONG-DAN-BO-ME.md co ban dai hon. */}
          <section className="mb-4 xl:mt-6 xl:mb-0">
            <h2 className="text-p-label uppercase text-on-surface-variant mb-2">{T('Cài thành app trên máy của con')}</h2>
            <div className="bg-surface-container-lowest rounded-card card-shadow p-3 xl:p-4">
              <div className="flex items-start gap-3 mb-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icons/icon-192.png" alt="" className="w-12 h-12 rounded-xl shrink-0" />
                <p className="text-p-body-sm text-on-surface-variant">
                  {T('Cài xong, con chạm biểu tượng "Bài tập" ở màn hình chính là vào thẳng bài, không phải mở trình duyệt.')}
                </p>
              </div>
              <ol className="list-decimal pl-5 text-p-body-sm text-on-surface flex flex-col gap-1.5">
                <li>{T('Trên iPhone / iPad của con, mở trang này bằng Safari.')}</li>
                <li>{T('Bấm nút Chia sẻ (ô vuông có mũi tên lên) rồi chọn "Thêm vào MH chính".')}</li>
                {coPin && (
                  <li>{T('Bấm "Thêm". Lần mở đầu, nếu app hỏi máy này của nhà nào thì nhập mã PIN của nhà một lần.')}</li>
                )}
              </ol>
              <p className="text-p-body-sm text-on-surface-variant mt-3">
                {T('Trên Android hoặc máy tính dùng Chrome: bấm menu ⋮ rồi chọn "Cài đặt ứng dụng" (hoặc "Thêm vào Màn hình chính").')}
              </p>
            </div>
          </section>

          {/* Khoi "He thong" chi con o ban dien thoai.
              O co Macbook, ma nha da nam san o dau thanh ben trai; de them o day
              nua la bo me doc thay ma nha hai lan tren cung mot man hinh. Ten co
              so du lieu ("Neon Postgres") thi bo me khong dung vao viec gi —
              nhung khi dev tren may that no lai la thu can liec, nen giu lai o
              ban dien thoai chu khong xoa han. */}
          <section className="xl:hidden">
            <h2 className="text-p-label uppercase text-on-surface-variant mb-2">{T('Hệ thống')}</h2>
            <div className="bg-surface-container-lowest rounded-card card-shadow p-3 mb-4">
              <dl className="text-p-body-sm text-on-surface-variant flex flex-col gap-1">
                <div className="flex justify-between gap-3">
                  <dt>{T('Dữ liệu')}</dt>
                  <dd className="text-on-surface">{hasNeon ? 'Neon Postgres' : T('PGlite (máy này)')}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>{T('Mã nhà')}</dt>
                  <dd className="text-on-surface font-mono text-xs break-all">{family.slug}</dd>
                </div>
              </dl>
            </div>
          </section>

          {/* Don video cu (lib/donVideo.ts). Day la mot NHAT KY, khong phai bo
              theo doi suc khoe: no bao luot don gan nhat chay ngay nao, o che do
              nao, va keu len khi da lau khong co luot nao (`lauKhongDon`).
              Khong co gi o day hoi cron xem no con song hay khong — thu duy nhat
              biet duoc la "dong moi nhat cu den muc dang ngo". Hien o MOI co
              man, khac khoi "He thong" o tren.

              Nha demo khong hien khoi nay: hang rao 9 loai chung ra khoi viec
              don, nen moi cau o day deu la loi hua khong ap dung cho ho — ma nha
              demo lai chinh la nha nguoi ngoai duoc xem. */}
          {!laNhaDemo(familyId) && (
          <section className="mt-4 xl:mt-6">
            <h2 className="text-p-label uppercase text-on-surface-variant mb-2">{T('Dọn video cũ')}</h2>
            <div className="bg-surface-container-lowest rounded-card card-shadow p-3 xl:p-4">
              <p className="text-p-body-sm text-on-surface-variant mb-1">
                {T('Mỗi con luôn giữ {n} video mới nhất. Video cũ hơn thế và đã quá {d} ngày thì tự xoá để kho không bị đầy.', {
                  n: SO_VIDEO_MOI_NHAT_GIU_LAI, d: SO_NGAY_GIU_VIDEO,
                })}
              </p>
              {/* Lau khong chay cung to do nhu luot hong: chu thi that tha ma mau
                  lai binh thuong thi kenh de doc nhat noi rang moi thu van on. */}
              <p className={`text-p-body-sm ${hong(lanDon.moiNhat) || lauKhongChay ? 'text-error' : 'text-on-surface'}`}>
                {!lanDon.moiNhat
                  ? T('Chưa chạy lần nào.')
                  : lauKhongChay
                    ? T('Lâu rồi việc dọn chưa chạy lại — lần chạy gần nhất là ngày {date}.', { date: lanDon.moiNhat.ngay })
                    : dongTrangThai(lanDon.moiNhat)}
              </p>
              {/* Luot moi nhat chi la chay thu thi no KHONG tra loi duoc "lan
                  cuoi that su xoa la khi nao" — in them dong do. Hai cau hoi
                  khac nhau, khong don duoc vao mot dong (lib/store.ts). Nhung khi
                  da lau khong co luot nao thi chi MOT cau: cau canh bao o tren da
                  noi het, them dong nua chi lam hai ngay chong nhau. */}
              {!lauKhongChay && lanDon.moiNhat?.cheDo === 'thu' && lanDon.donThatGanNhat && (
                <p className={`text-p-body-sm ${hong(lanDon.donThatGanNhat) ? 'text-error' : 'text-on-surface-variant'}`}>
                  {dongTrangThai(lanDon.donThatGanNhat)}
                </p>
              )}
            </div>
          </section>
          )}
        </div>

        <div>
          <CaiDat
            family={family}
            soNhiemVu={chores.length}
            soSach={books.length}
            hasAI={Boolean(process.env.NOUS_API_KEY)}
            hasBlob={Boolean(process.env.BLOB_READ_WRITE_TOKEN)}
            coPin={coPin}
          />
        </div>
      </div>
    </main>
  );
}
