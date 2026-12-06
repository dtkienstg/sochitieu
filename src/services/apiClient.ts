import type { CurrencyCode, RecognizeItemsResponse } from '../types/ledger';

export async function recognizeItemsFromImage(
  token: string,
  payload: {
    imageBase64: string;
    mimeType: string;
    currency: CurrencyCode;
  }
): Promise<RecognizeItemsResponse> {
  const res = await fetch('/api/ai/recognize-items', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'X-Requested-With': 'SoThuChi',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & RecognizeItemsResponse;
  if (!res.ok) {
    if (!data.error && (res.status === 404 || res.status === 405)) {
      throw new Error(
        'Tính năng quét ảnh AI cần máy chủ backend (AI Studio hoặc Render), chưa hỗ trợ trên host tĩnh như GitHub Pages. Bạn vẫn có thể bấm “Thêm dòng” bên dưới để nhập chi tiêu thủ công.'
      );
    }
    throw new Error(data.error || `Yêu cầu nhận diện thất bại (${res.status})`);
  }
  return data;
}
