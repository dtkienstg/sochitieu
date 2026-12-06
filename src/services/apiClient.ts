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
    throw new Error(data.error || `Yêu cầu nhận diện thất bại (${res.status})`);
  }
  return data;
}
