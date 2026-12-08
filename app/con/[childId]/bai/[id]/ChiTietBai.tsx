'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { trangThaiVideo, type Assignment, type DiemVuaCong, type Lang } from '@/lib/types';
import { linkDriveTu, linkNgoaiTu } from '@/lib/media';
import { GIONG_DOC, TEN_NGON_NGU, pickVoice, splitSpeech } from '@/lib/speech';
import { useNgonNgu, useT } from '@/lib/i18n/client';
import Confetti from '../../xong/Confetti';
import DongHoLamBai, { conThoiGian, docMocBatDau, noi, xoaDongHo } from './DongHoLamBai';
import QuayVideo from './QuayVideo';
import QuetQR from './QuetQR';

/**
 * Chi tiet mot bai — nen tu Stitch 07.
 *
 * Nut "Nghe de bai" la tinh nang BAT BUOC chu khong phai phu: be 4 tuoi chua doc
 * duoc chu nao nen day gan nhu la cach duy nhat de biet phai lam gi (PRD muc 3).
 */
export default function ChiTietBai({
  assignment,
  childId,
  celebrate,
  blobEnabled,
  coPin = true,
}: {
  assignment: Assignment;
  childId: string;
  celebrate: boolean;
  blobEnabled: boolean;
  /** false = app ghim vao mot nha: "Bố mẹ đặt lại giờ" khong hoi PIN (DatLaiGio). */
  coPin?: boolean;
}) {
  const T = useT();
  // Ngon ngu cua nha: doan de bai khong phai tieng Anh doc bang giong nay (nha
  // demo tieng Nhat thi de bai tieng Nhat), loi khen cung vay.
  const ngonNgu = useNgonNgu();
  const router = useRouter();
  const [done, setDone] = useState(assignment.status === 'done');
  const [videoUrl, setVideoUrl] = useState(assignment.submittedVideoUrl);
  // `videoUrl` la CAI TEP (co gi de phat lai khong), con day la TRANG THAI (con
  // da quay bai nay chua) — video da don khong con tep nhung van la da quay.
  const trangThaiVideoBai = trangThaiVideo({
    submittedVideoUrl: videoUrl,
    submittedVideoAt: assignment.submittedVideoAt,
  });
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  // Xong khi dong ho van con gio -> ban confetti + loi khen (an mung, khong bat buoc)
  const [xongSom, setXongSom] = useState(false);
  // Diem may chu VUA cong cho lan tick nay. Tam "Gioi qua!" chi bao +1 xong som
  // (cua rieng bai nay) va so du; +10 "xong het ngay" thuoc man /xong ngay sau
  // do — mot lan bao thoi, khong nhay hai lan trong hai giay. null = chua co /
  // may chu khong tra ve.
  const [diemVuaCong, setDiemVuaCong] = useState<DiemVuaCong | null>(null);
  const [voiceWarning, setVoiceWarning] = useState('');
  /**
   * Hang rao 50% (issue #72): con phai lam it nhat nua thoi luong cua bai roi
   * moi bam "Da lam xong" duoc. So giay con phai cho do CHINH <DongHoLamBai>
   * bao xuong (no da co san nhip 500ms va giu moc bat dau) — khong them bo dem
   * thu hai o day. 0 = mo nut.
   */
  const [giayPhaiCho, setGiayPhaiCho] = useState(0);
  // Bai phai quay video duoc MIEN: ban quay tu no la bang chung da lam, va viec
  // nay khong dung den luong quay/nop video. May chu mien cung dieu kien nay.
  const khoaXong = !assignment.requiresVideo && giayPhaiCho > 0;

  /* De hay tron hai thu tieng ("Viết các từ: apple, banana") -> tach thanh doan
     vi/en, moi doan doc bang dung giong; tu tieng Anh phat am chuan cho be hoc theo. */
  const segments = useMemo(
    () => splitSpeech(assignment.content, assignment.lang === 'en' ? 'en' : 'vi'),
    [assignment.content, assignment.lang]
  );
  const neededLangs = useMemo(
    () => [...new Set(segments.map((s) => s.lang))] as Lang[],
    [segments]
  );

  /* Safari tra danh sach giong rong o lan goi dau -> nghe them su kien voiceschanged */
  useEffect(() => {
    if (!('speechSynthesis' in window)) {
      setVoiceWarning(T('Thiết bị này không đọc được đề bài thành tiếng.'));
      return;
    }
    const check = () => {
      const voices = speechSynthesis.getVoices();
      // 'vi' trong segments nghia la "khong phai tieng Anh" -> giong cua nha
      const missing = neededLangs
        .map((lang) => (lang === 'en' ? 'en' : ngonNgu))
        .filter((lang) => !voices.some((v) => v.lang.toLowerCase().startsWith(lang)));
      setVoiceWarning(
        missing.length === 0
          ? ''
          : T('Máy chưa có giọng {giong}. Bố mẹ vào Cài đặt → Trợ năng → Nội dung đọc để tải thêm giọng.', {
              giong: [...new Set(missing)].map((lang) => T(TEN_NGON_NGU[lang])).join(', '),
            })
      );
    };
    check();
    speechSynthesis.addEventListener('voiceschanged', check);
    return () => speechSynthesis.removeEventListener('voiceschanged', check);
  }, [neededLangs, ngonNgu, T]);

  // Dung doc khi roi man, khong thi giong con vang theo sang trang khac
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function speak() {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();             // tre hay bam lien tuc -> chan doc chong nhau
    const voices = speechSynthesis.getVoices();
    for (const seg of segments) {
      const u = new SpeechSynthesisUtterance(seg.text);
      const lang = seg.lang === 'en' ? 'en' : ngonNgu;
      u.lang = GIONG_DOC[lang];
      u.rate = 0.85;                      // cham lai cho tre nghe kip
      const v = pickVoice(voices, lang);
      if (v) u.voice = v;
      speechSynthesis.speak(u);           // hang doi tu dong doc noi tiep nhau
    }
  }

  /**
   * Moc "Bat dau lam" gui kem luc tick xong de may chu xet "xong som" va cong
   * +1 diem (lib/diem.ts). Moc nay chi co trong localStorage cua may nay nen
   * KHONG the tinh o may chu neu khong gui — con khong bam dong ho thi khong gui
   * gi (undefined bi JSON.stringify bo qua). Doc TRUOC khi goi API vi sau do
   * xoaDongHo xoa moc.
   */
  function mocBatDau(): number | undefined {
    return docMocBatDau(assignment.id) ?? undefined;
  }

  async function setStatus(nextDone: boolean) {
    setSaving(true);
    try {
      const res = await fetch(`/api/assignments/${assignment.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          nextDone ? { status: 'done', startedAt: mocBatDau() } : { status: 'todo' }
        ),
      });
      const data = await res.json().catch(() => ({}));
      // Nut da khoa san khi chua du 50% nen loi nay hiem — nhung neu may chu tu
      // choi (dong ho hai may lech nhau) thi noi dung cau CUA MAY CHU, khong
      // nuot thanh "Chua luu duoc" chung chung.
      if (!res.ok) throw new Error(data.error ?? '');
      setDone(nextDone);
      if (nextDone) {
        setDiemVuaCong(data.diem ?? null);
        // Con gio tren dong ho -> an mung xong som. Xoa moc o may nay duoc:
        // setStatus da luu moc vao assignments.started_at trong cung cau UPDATE
        // danh dau xong, nen day khong con la ban duy nhat. Xoa vo dieu kien de
        // con bo tick sau nay thay lai nut "Bat dau lam", khong phai dong ho
        // dang chay tiep tu moc cu.
        const som = conThoiGian(assignment.id, assignment.durationMinutes);
        xoaDongHo(assignment.id);
        setXongSom(som);
        if (som) {
          window.speechSynthesis?.cancel();   // cat cau nhac dang doc do, uu tien loi khen
          noi(T('Giỏi quá! Con làm xong sớm luôn!'), ngonNgu);
        }
        setShowSuccess(true);
      } else router.push(`/con/${childId}`);
    } catch (e) {
      alert((e instanceof Error && e.message) || T('Chưa lưu được. Con thử lại nhé!'));
    } finally {
      setSaving(false);
    }
  }

  /**
   * Con gui video nop bai: luu URL va danh dau xong LUON trong mot lan goi —
   * voi bai phai quay video thi gui video chinh la "lam xong", khong bat con
   * tick them mot nut nua. Nem loi ra cho QuayVideo hien, khong alert o day.
   */
  async function nopVideo(url: string) {
    const res = await fetch(`/api/assignments/${assignment.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoUrl: url, status: 'done', startedAt: mocBatDau() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error ?? T('Chưa gửi được video. Con thử lại nhé!'));
    }
    setVideoUrl(url);
    setDone(true);
    setDiemVuaCong(data.diem ?? null);
    // Gui video la lam xong bai -> dong ho cung phai dung, y nhu duong tick
    // (submitVideo cung da luu moc vao started_at trong cung cau UPDATE).
    const som = conThoiGian(assignment.id, assignment.durationMinutes);
    xoaDongHo(assignment.id);
    setXongSom(som);
    if (som) {
      window.speechSynthesis?.cancel();
      noi(T('Giỏi quá! Con làm xong sớm luôn!'), ngonNgu);
    }
    setShowSuccess(true);
  }

  function afterSuccess() {
    setShowSuccess(false);
    // Xong bai cuoi cung cua hom nay -> man chuc mung, con lai thi ve danh sach
    router.push(celebrate ? `/con/${childId}/xong` : `/con/${childId}`);
    router.refresh();
  }

  // Man may tinh xep hai cot (bo Macbook 03/04): cot phai chi co ly khi that su
  // co gi de dat vao do. Khong co tep dinh kem va khong phai quay video thi giu
  // nguyen mot cot can giua — de trong nua man ben phai thi te hon la khong chia.
  // Mot cot VAN noi rong o co may tinh (xem max-w duoi day), chi la khong chia doi.
  const coCotPhai = assignment.media.length > 0 || assignment.requiresVideo;

  // h-dvh chu KHONG h-screen (100vh): tren Safari iOS, 100vh la chieu cao khi
  // thanh cong cu DA THU LAI, luon cao hon phan dang nhin thay. Ghep voi
  // overflow-hidden o day (trang khong cuon duoc, chi phan ruot moi cuon) thi
  // day khoi 100vh — cho dat nut "Da lam xong" — nam vinh vien duoi thanh cong
  // cu cua Safari, con ngoi xoay ngang xoay doc cung khong thay. dvh do dung
  // phan dang nhin thay va tu co gian theo.
  return (
    <main className="kid-scope h-dvh flex flex-col p-k-edge overflow-hidden">
      <div className="mb-k-stack shrink-0">
        {/* Vung bam phai du 64px CA HAI CHIEU (chuan cham cua man con): truoc day
            chi co dem ben phai nen nua trai mui ten khong an duoc — ngon tay tre
            cham lech sang trai la truot ra ngoai the <a>. */}
        <Link
          href={`/con/${childId}`}
          className="inline-flex items-center gap-2 text-on-surface-variant hover:bg-surface-container
                     rounded-full px-4 py-2 min-h-k-tap min-w-k-tap"
        >
          <span className="material-symbols-outlined text-4xl icon-fill">arrow_back_ios_new</span>
          <span className="text-k-headline">{T('Quay lại')}</span>
        </Link>
      </div>

      {/* Khong con anh de bai: anh minh hoa khong giup con hieu them nen chi choan cho */}
      {/* Be rong o co may tinh: 1280px cho hai cot (dung khung cua bo Macbook 03),
          1080px cho mot cot. 1280px cho MOT cot chu thi dong qua dai, doc met — nhat
          la de bai dang xl:text-k-hero; con giu 768px nhu duoi 1280px thi hai ben
          trong hon 330px moi ben tren man 1440px. 1080px la muc do bang mat: le con
          180px moi ben va de bai dai nhat trong du lieu mau van gon mot dong. */}
      <section
        className={`flex-1 w-full mx-auto flex flex-col justify-between min-h-0 overflow-y-auto
                    ${coCotPhai ? 'max-w-3xl xl:max-w-[1280px]' : 'max-w-3xl xl:max-w-[1080px]'}`}
      >
        {/* Duoi 1280px: mot cot doc, dung thu tu cu (de bai -> nghe -> QR -> dong ho
            -> tep co gui -> khung quay). Tu 1280px: trai 7/12 la de bai va viec con
            phai lam, phai 5/12 la tep co gui kem / khung quay video. Grid mot cot
            khong khac gi flex-col nen man iPad giu y nguyen. */}
        <div
          className={`grid grid-cols-1 gap-k-stack ${coCotPhai ? 'xl:grid-cols-12 xl:gap-k-gutter xl:items-start' : ''}`}
        >
          <div className={`flex flex-col gap-k-stack ${coCotPhai ? 'xl:col-span-7' : ''}`}>
            <div className="self-start px-6 py-3 bg-tertiary-fixed rounded-full soft-shadow">
              <span className="text-k-headline text-on-tertiary-fixed">
                {assignment.icon} {assignment.subject}
              </span>
            </div>

            {/* 32px tren iPad, 56px tren man may tinh (bo Macbook 03 dung display-lg):
                cot trai rong ~700px o do nen de bai to len van xuong dong dep. */}
            <h1 className="text-k-headline xl:text-k-hero text-on-background">{assignment.content}</h1>
            {assignment.note && (
              <p className="flex items-center gap-2 text-k-body-sm text-on-surface-variant">
                <span className="material-symbols-outlined text-2xl shrink-0">menu_book</span>
                {assignment.note}
              </p>
            )}

            <button
              onClick={speak}
              className="btn-3d-primary bg-primary text-on-primary rounded-3xl flex items-center
                         justify-center gap-4 px-6 h-20 w-full mt-2"
            >
              <span className="material-symbols-outlined text-4xl">volume_up</span>
              <span className="text-k-headline">{T('Nghe đề bài')}</span>
            </button>
            {voiceWarning && <p className="text-k-body-sm text-error">{voiceWarning}</p>}

            {/* To bai tap giay hay in ma QR (bai nghe cua nha xuat ban...). Quet
                ngay tai day de con khong phai muon dien thoai bo me giua buoi hoc. */}
            <QuetQR />

            {/* Dong ho lam bai: nut "Bat dau lam" -> dem nguoc + nhac giong noi.
                Bai da xong thi thoi, khong can gio giac gi nua. */}
            {!done && (
              <DongHoLamBai
                assignmentId={assignment.id}
                minutes={assignment.durationMinutes}
                onConPhaiCho={setGiayPhaiCho}
                coPin={coPin}
              />
            )}
          </div>

          {coCotPhai && (
            <div className="flex flex-col gap-k-stack xl:col-span-5">
              {/* Tep bo me dinh kem — video luyen phat am, ghi am co doc mau, anh bang
                  chu cai... Nut play cua trinh duyet du to cho tre, chi can khung ro
                  rang va nhan de hieu; anh thi hien thang ra, khong bat bam gi ca. */}
              {assignment.media.length > 0 && (
                <div className="flex flex-col gap-4 mt-2">
                  <p className="flex items-center gap-3 text-k-headline text-on-background">
                    <span className="material-symbols-outlined text-4xl text-tertiary icon-fill">
                      attach_file
                    </span>
                    {T('Cô gửi kèm bài này')}
                  </p>
                  {assignment.media.map((m) => {
                    if (m.kind === 'image') {
                      return (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={m.url}
                          src={m.url}
                          alt=""
                          className="w-full max-h-[60vh] object-contain rounded-3xl soft-shadow
                                     bg-surface-container"
                        />
                      );
                    }
                    if (m.kind === 'audio') {
                      return (
                        <div
                          key={m.url}
                          className="bg-surface-container rounded-3xl soft-shadow p-5 flex items-center gap-4"
                        >
                          <span className="material-symbols-outlined text-5xl text-tertiary icon-fill shrink-0">
                            music_note
                          </span>
                          <audio src={m.url} controls preload="metadata" className="w-full" />
                        </div>
                      );
                    }
                    // Video co the la tep tai len hoac link dan tay (issue #28) — Drive
                    // hay bat ky trang nao khac (YouTube...), tu 2026-10-22.
                    // Link Drive KHONG phat trong app nua (issue #60): con bam la mo
                    // sang Google Drive va xem ben do, nen o day la mot the bam duoc
                    // chu khong phai trinh phat — nhan + icon mui ten noi ro la se mo
                    // sang cho khac, de con khong doi no chay tai cho.
                    const driveUrl = linkNgoaiTu(m.url);
                    return driveUrl ? (
                      <a
                        key={m.url}
                        href={driveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-surface-container rounded-3xl soft-shadow p-5 min-h-k-tap
                                   flex items-center gap-4 text-on-surface"
                      >
                        <span className="material-symbols-outlined text-5xl text-tertiary icon-fill shrink-0">
                          smart_display
                        </span>
                        <span className="flex-1 text-k-body">
                          {linkDriveTu(driveUrl) ? T('Mở Google Drive để xem') : T('Mở link để xem')}
                        </span>
                        <span className="material-symbols-outlined text-4xl text-tertiary shrink-0">
                          open_in_new
                        </span>
                      </a>
                    ) : (
                      <video
                        key={m.url}
                        src={m.url}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full max-h-[50vh] rounded-3xl soft-shadow bg-black"
                      />
                    );
                  })}
                </div>
              )}

              {/* Bai phai quay video: khung quay/nop nam ngay trong noi dung bai.
                  Gui video xong la bai tu chuyen sang "da lam xong" (nopVideo). */}
              {assignment.requiresVideo && (
                <QuayVideo existingUrl={videoUrl} blobEnabled={blobEnabled} onSubmit={nopVideo} />
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-4 mt-6 shrink-0">
          {!done && assignment.requiresVideo && trangThaiVideoBai === 'chua-quay' ? (
            // Chua co video thi khong co nut tick: quay video chinh la cach
            // hoan thanh bai nay (server cung chan tick suong).
            <p className="flex items-center gap-2 text-k-body-sm text-on-surface-variant text-center">
              <span className="material-symbols-outlined text-2xl">videocam</span>
              {T('Quay video xong là hoàn thành bài này')}
            </p>
          ) : !done ? (
            <>
              <button
                onClick={() => setStatus(true)}
                disabled={saving || khoaXong}
                className={`btn-3d-success text-white rounded-[32px] flex items-center justify-center
                           gap-4 px-8 h-24 w-full xl:w-[560px] disabled:opacity-60
                           ${khoaXong ? 'grayscale' : ''}`}
              >
                <span className="material-symbols-outlined text-5xl icon-fill">
                  {khoaXong ? 'lock' : 'check_circle'}
                </span>
                <span className="text-k-headline whitespace-nowrap">{T('Đã làm xong')}</span>
              </button>
              {/* Vi sao nut xam: chu ngan, mot dong, dem nguoc theo chinh dong ho
                  o tren. Duoi mot phut thi doc theo giay cho khoi mai mai "Con 1
                  phut". */}
              {khoaXong && (
                <p className="text-k-body text-on-surface-variant text-center">
                  {giayPhaiCho >= 60
                    ? T('Còn {n} phút nữa mới bấm xong được nhé!', { n: Math.ceil(giayPhaiCho / 60) })
                    : T('Còn {n} giây nữa mới bấm xong được nhé!', { n: giayPhaiCho })}
                </p>
              )}
            </>
          ) : (
            // Tick nham phai bo duoc (PRD 4.3)
            <button
              onClick={() => setStatus(false)}
              disabled={saving}
              className="text-k-body text-outline hover:text-on-surface-variant p-4 min-h-k-tap disabled:opacity-60"
            >
              {T('Chưa làm xong')}
            </button>
          )}
        </div>
      </section>

      {showSuccess && (
        <div className="fixed inset-0 bg-white/80 backdrop-blur-md z-50 flex flex-col items-center justify-center overlay-edge">
          {/* Xong truoc khi het gio -> mua confetti sau tam chuc mung.
              Tam phai co position de confetti (canvas fixed) roi PHIA SAU chu. */}
          {xongSom && <Confetti />}
          <div className="relative bg-white rounded-[40px] p-12 flex flex-col items-center gap-8 soft-shadow">
            <span className="material-symbols-outlined text-[120px] text-success icon-fill animate-bounce">
              star
            </span>
            <h2 className="text-k-hero text-on-background">{T('Giỏi quá!')}</h2>

            {/* +1 "xong som" cua CHINH bai vua lam. Khong xong som thi tam nay y
                nhu cu; +10 cua ca ngay do man /xong bao (mot lan thoi). Chu ngan
                + emoji vi con chua doc thao; so diem la thu con nhan ra. */}
            {diemVuaCong && diemVuaCong.xongSom > 0 && (
              <div className="flex flex-col items-center gap-3">
                <span className="text-k-headline bg-tertiary-fixed text-on-tertiary-fixed px-8 py-3 rounded-full">
                  {T('⭐ +{n} điểm xong sớm!', { n: diemVuaCong.xongSom })}
                </span>
                {diemVuaCong.tong !== undefined && (
                  <span className="text-k-body text-on-surface-variant">
                    {T('Con đang có {n} ⭐', { n: diemVuaCong.tong })}
                  </span>
                )}
              </div>
            )}

            <button
              onClick={afterSuccess}
              className="btn-3d-primary bg-primary text-on-primary rounded-3xl px-12 h-20 text-k-headline"
            >
              {T('Tiếp tục')}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
