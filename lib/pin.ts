/**
 * Do dai ma PIN — dung o ca client (ban phim so) lan server (kiem tra).
 *
 * Tach khoi lib/auth.ts vi auth.ts doc cookie va DB nen chi chay duoc o server;
 * import no vao component client se keo ca DB sang phia trinh duyet.
 */
export const PIN_LEN = 4;

/**
 * MA CUA NHA DUY NHAT dung app (captain 2026-12-08: "chi nha minh dung app nay,
 * bo passcode di, dung du lieu nha co ma 0308 tren production"; 2026-12-09:
 * "dung trong gia dinh thoi nen hardcode vao, khong can setup tren Vercel").
 *
 * Ma nay la ma PIN cua nha do (nhap PIN -> ra mot nha, xem lib/auth.ts). Khi co
 * ma va DB co nha mang ma do thi MOI duong doc/ghi deu dung nha do: khong man
 * nhap PIN, khong man chon nha, cookie bi bo qua (`nhaCoDinhId` trong lib/auth).
 *
 * GHI THANG VAO CODE theo y captain, du kho nay cong khai: app chi cho nha minh,
 * va bo passcode roi thi ma nay khong con khoa gi nua.
 *
 * Bien moi truong `BTVN_MA_NHA` van de lai de doi ma khi can:
 *   - khong dat           -> MA_NHA_MAC_DINH
 *   - dat mot ma 4 so     -> ghim vao nha co ma do
 *   - dat chuoi rong      -> tro lai che do NHIEU NHA, nhap PIN nhu cu
 *
 * Tach o day (khong o auth.ts) vi proxy.ts chay o Edge, khong import duoc DB.
 */
export const MA_NHA_MAC_DINH = '0308';

export function maNhaCoDinh(): string | null {
  const v = process.env.BTVN_MA_NHA;
  if (v === undefined) return MA_NHA_MAC_DINH;
  return v.trim() || null;
}
