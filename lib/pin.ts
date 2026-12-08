/**
 * Do dai ma PIN — dung o ca client (ban phim so) lan server (kiem tra).
 *
 * Tach khoi lib/auth.ts vi auth.ts doc cookie va DB nen chi chay duoc o server;
 * import no vao component client se keo ca DB sang phia trinh duyet.
 */
export const PIN_LEN = 4;

/**
 * MA CUA NHA DUY NHAT dung app (captain 2026-12-08: "chi nha minh dung app nay,
 * bo passcode di, dung du lieu cua nha minh tren production").
 *
 * Ma nay la ma PIN cua nha do (nhap PIN -> ra mot nha, xem lib/auth.ts). Khi co
 * ma va DB co nha mang ma do thi MOI duong doc/ghi deu dung nha do: khong man
 * nhap PIN, khong man chon nha, cookie bi bo qua (`nhaCoDinhId` trong lib/auth).
 *
 * Dat bang bien moi truong `BTVN_MA_NHA` (Vercel > Settings > Environment
 * Variables, roi Redeploy):
 *   - dat mot ma 4 so    -> ghim vao nha co ma do, khong con passcode
 *   - khong dat / rong   -> che do NHIEU NHA, nhap PIN nhu cu
 *
 * CO Y khong ghi ma nao vao code: kho nay CONG KHAI, ma ghi trong code la ai cung
 * doc duoc — trong luc chua deploy ban ghim, ma do van la PIN mo phan bo me tren
 * production.
 *
 * Tach o day (khong o auth.ts) vi proxy.ts chay o Edge, khong import duoc DB.
 */
export function maNhaCoDinh(): string | null {
  return process.env.BTVN_MA_NHA?.trim() || null;
}
