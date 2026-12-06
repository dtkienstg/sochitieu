import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  ScanLine,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type CurrencyCode,
  type RecognizedExpenseItem,
  type TransactionInput,
} from '../types/ledger';
import { recognizeItemsFromImage } from '../services/apiClient';
import { formatCurrency, getTodayISO } from '../utils/format';

interface PhotoExpenseScannerProps {
  currency: CurrencyCode;
  getAuthToken: () => Promise<string | null>;
  onSaveEntries: (entries: TransactionInput[]) => Promise<void>;
  onGoToLedger: () => void;
}

function makeRowId(): string {
  return `row_${Math.random().toString(36).slice(2, 10)}`;
}

async function compressImageDataUrl(
  source: HTMLVideoElement | HTMLImageElement,
  naturalW: number,
  naturalH: number
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  const maxDim = 1280;
  let targetW = naturalW;
  let targetH = naturalH;
  if (naturalW > maxDim || naturalH > maxDim) {
    if (naturalW >= naturalH) {
      targetW = maxDim;
      targetH = Math.round((naturalH / naturalW) * maxDim);
    } else {
      targetH = maxDim;
      targetW = Math.round((naturalW / naturalH) * maxDim);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Không thể xử lý khung hình ảnh.');
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  const base64 = dataUrl.split(',')[1] || '';
  return { dataUrl, base64, mimeType: 'image/jpeg' };
}

export function PhotoExpenseScanner({
  currency,
  getAuthToken,
  onSaveEntries,
  onGoToLedger,
}: PhotoExpenseScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [imagePayload, setImagePayload] = useState<{ base64: string; mimeType: string } | null>(
    null
  );

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);

  const [rows, setRows] = useState<RecognizedExpenseItem[]>([]);
  const [entryDate, setEntryDate] = useState<string>(getTodayISO);
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [saveMode, setSaveMode] = useState<'itemized' | 'merged'>('itemized');

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const runRecognition = useCallback(
    async (base64: string, mimeType: string) => {
      setIsAnalyzing(true);
      setAnalyzeError(null);
      setSavedCount(null);
      try {
        const token = await getAuthToken();
        if (!token) {
          throw new Error('Phiên đăng nhập chưa sẵn sàng. Vui lòng đăng nhập lại.');
        }
        const result = await recognizeItemsFromImage(token, {
          imageBase64: base64,
          mimeType,
          currency,
        });
        setAiSummary(result.summary);
        const mapped: RecognizedExpenseItem[] = result.items.map((item) => ({
          id: makeRowId(),
          selected: true,
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice > 0 ? item.totalPrice : item.unitPrice * item.quantity,
          category: item.category,
          isEstimatedPrice: item.isEstimatedPrice,
        }));
        setRows(mapped);
        if (mapped.length === 0) {
          setAnalyzeError(
            'Không nhận diện được món hàng rõ ràng trong ảnh. Bạn có thể chụp lại hoặc thêm dòng thủ công ở bảng bên dưới.'
          );
        }
      } catch (err) {
        setAnalyzeError(
          err instanceof Error ? err.message : 'Không thể nhận diện món hàng từ ảnh.'
        );
      } finally {
        setIsAnalyzing(false);
      }
    },
    [currency, getAuthToken]
  );

  const startCamera = async () => {
    setCameraError(null);
    setSavedCount(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Trình duyệt không hỗ trợ mở camera trực tiếp. Vui lòng dùng nút “Chọn hoặc chụp ảnh từ thiết bị”.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setCameraError(
        'Không thể truy cập camera (có thể trình duyệt chưa cấp quyền). Bạn vẫn có thể tải ảnh hoặc chụp trực tiếp bằng nút “Chọn ảnh từ thiết bị”.'
      );
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    try {
      const { dataUrl, base64, mimeType } = await compressImageDataUrl(
        video,
        video.videoWidth,
        video.videoHeight
      );
      stopCamera();
      setPreviewDataUrl(dataUrl);
      setImagePayload({ base64, mimeType });
      await runRecognition(base64, mimeType);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Không thể chụp ảnh từ camera.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCameraError(null);
    setAnalyzeError(null);
    setSavedCount(null);
    stopCamera();

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Không thể đọc tệp hình ảnh đã chọn.'));
        img.src = objectUrl;
      });
      const { dataUrl, base64, mimeType } = await compressImageDataUrl(
        img,
        img.naturalWidth,
        img.naturalHeight
      );
      setPreviewDataUrl(dataUrl);
      setImagePayload({ base64, mimeType });
      await runRecognition(base64, mimeType);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Lỗi xử lý tệp ảnh.');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleRowChange = <K extends keyof RecognizedExpenseItem>(
    id: string,
    field: K,
    value: RecognizedExpenseItem[K]
  ) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, [field]: value };
        if (field === 'quantity' || field === 'unitPrice') {
          const qty = Math.max(1, Number(next.quantity) || 1);
          const unit = Math.max(0, Number(next.unitPrice) || 0);
          next.totalPrice = Math.round(qty * unit * 100) / 100;
          if (field === 'unitPrice') {
            next.isEstimatedPrice = false;
          }
        }
        if (field === 'totalPrice') {
          next.isEstimatedPrice = false;
        }
        return next;
      })
    );
  };

  const handleAddEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: makeRowId(),
        selected: true,
        name: '',
        quantity: 1,
        unitPrice: 0,
        totalPrice: 0,
        category: EXPENSE_CATEGORIES[0],
        isEstimatedPrice: false,
      },
    ]);
  };

  const handleRemoveRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const selectedRows = useMemo(
    () => rows.filter((r) => r.selected && r.name.trim().length > 0 && r.totalPrice > 0),
    [rows]
  );

  const selectedTotal = useMemo(
    () => selectedRows.reduce((acc, r) => acc + r.totalPrice, 0),
    [selectedRows]
  );

  const handleSaveTable = async () => {
    setSaveError(null);
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(entryDate)) {
      setSaveError('Ngày chi tiêu không hợp lệ.');
      return;
    }
    if (selectedRows.length === 0) {
      setSaveError('Vui lòng chọn ít nhất 1 dòng có tên món hàng và thành tiền lớn hơn 0.');
      return;
    }

    let entries: TransactionInput[];
    if (saveMode === 'merged') {
      const mergedNote = selectedRows
        .map((r) => (r.quantity > 1 ? `${r.name} x${r.quantity}` : r.name))
        .join(', ')
        .slice(0, BLUEPRINT_LIMITS.NOTE_MAX_LENGTH);

      entries = [
        {
          type: 'expense',
          amount: Math.round(selectedTotal * 100) / 100,
          category: selectedRows[0].category,
          paymentMethod,
          date: entryDate,
          note: mergedNote,
        },
      ];
    } else {
      entries = selectedRows.map((r) => {
        const noteText =
          r.quantity > 1
            ? `${r.name.trim()} (SL: ${r.quantity})`
            : r.name.trim();
        return {
          type: 'expense',
          amount: Math.round(r.totalPrice * 100) / 100,
          category: r.category,
          paymentMethod,
          date: entryDate,
          note: noteText.slice(0, BLUEPRINT_LIMITS.NOTE_MAX_LENGTH),
        };
      });
    }

    setIsSaving(true);
    try {
      await onSaveEntries(entries);
      setSavedCount(entries.length);
      setRows((prev) => prev.filter((r) => !r.selected));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Không thể lưu chi tiêu.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Capture & Preview Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Chụp ảnh hoặc tải ảnh món hàng
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Chụp món ăn, đồ dùng, hoặc hóa đơn mua sắm để hệ thống nhận diện tự động và điền sẵn vào bảng chi tiêu.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-950 aspect-4/3 flex items-center justify-center">
            {cameraActive ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-3 inset-x-3 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleCaptureFrame}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white text-sm font-semibold rounded-full hover:bg-emerald-500 transition-colors shadow-lg cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Chụp ảnh</span>
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    aria-label="Đóng camera"
                    className="p-2.5 bg-slate-900/85 text-white rounded-full hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : previewDataUrl ? (
              <>
                <img
                  src={previewDataUrl}
                  alt="Ảnh món hàng đã chụp"
                  className="w-full h-full object-contain bg-slate-900"
                />
                {isAnalyzing && (
                  <div className="absolute inset-0 bg-slate-950/65 flex flex-col items-center justify-center gap-2 text-white px-4 text-center">
                    <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
                    <p className="text-sm font-medium">Đang nhận diện món hàng...</p>
                  </div>
                )}
              </>
            ) : (
              <div className="p-6 text-center space-y-3 text-slate-400">
                <ScanLine className="w-10 h-10 mx-auto text-emerald-500/80" />
                <p className="text-xs leading-relaxed max-w-xs mx-auto">
                  Mở camera trực tiếp hoặc chọn ảnh hóa đơn / sản phẩm từ máy để bắt đầu nhận diện.
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <div role="alert" className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              {cameraError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={startCamera}
              disabled={isAnalyzing}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4" />
              <span>{cameraActive ? 'Camera đang bật' : 'Mở Camera'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Chọn ảnh</span>
            </button>
            {imagePayload && !cameraActive && (
              <button
                type="button"
                onClick={() => runRecognition(imagePayload.base64, imagePayload.mimeType)}
                disabled={isAnalyzing}
                title="Phân tích lại ảnh này"
                aria-label="Phân tích lại ảnh này"
                className="p-2.5 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isAnalyzing ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        {/* Summary & Quick Instructions Card */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Kết quả nhận diện & Thiết lập ghi sổ
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {aiSummary
                    ? aiSummary
                    : 'Sau khi chụp hoặc tải ảnh, các món hàng sẽ xuất hiện ở bảng nhập liệu bên dưới.'}
                </p>
              </div>
              {rows.length > 0 && (
                <span className="text-xs font-mono tabular-nums font-medium text-emerald-700">
                  {rows.length} món hàng
                </span>
              )}
            </div>

            {analyzeError && (
              <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {analyzeError}
              </div>
            )}

            {savedCount !== null && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Đã lưu {savedCount} khoản chi tiêu vào sổ quỹ!</span>
                </div>
                <button
                  type="button"
                  onClick={onGoToLedger}
                  className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
                >
                  Xem nhật ký thu chi
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="space-y-1.5">
                <label htmlFor="scan-date" className="text-xs font-medium text-slate-700 block">
                  Ngày chi tiêu
                </label>
                <input
                  id="scan-date"
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="scan-payment" className="text-xs font-medium text-slate-700 block">
                  Nguồn tiền
                </label>
                <select
                  id="scan-payment"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="scan-mode" className="text-xs font-medium text-slate-700 block">
                  Cách lưu vào sổ
                </label>
                <select
                  id="scan-mode"
                  value={saveMode}
                  onChange={(e) =>
                    setSaveMode(e.target.value === 'merged' ? 'merged' : 'itemized')
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="itemized">Từng dòng riêng</option>
                  <option value="merged">Gộp 1 khoản chi</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">Tổng tiền các dòng đang chọn</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-rose-600 mt-0.5">
                {formatCurrency(selectedTotal, currency)}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleAddEmptyRow}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm dòng</span>
              </button>
              <button
                type="button"
                onClick={handleSaveTable}
                disabled={isSaving || selectedRows.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <span>{isSaving ? 'Đang lưu...' : `Lưu chi tiêu (${selectedRows.length})`}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Editable Recognized Items Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Bảng nhập liệu chi tiêu từ ảnh
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Kiểm tra và chỉnh sửa trực tiếp tên món hàng, danh mục, số lượng hoặc giá tiền trước khi lưu.
            </p>
          </div>
          {rows.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setRows((prev) => {
                  const allSelected = prev.every((r) => r.selected);
                  return prev.map((r) => ({ ...r, selected: !allSelected }));
                })
              }
              className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
            >
              {rows.every((r) => r.selected) ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
            </button>
          )}
        </div>

        {saveError && (
          <div role="alert" className="mx-6 mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {saveError}
          </div>
        )}

        {rows.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm text-slate-500">
              Bảng nhập liệu chưa có món hàng nào. Hãy chụp/tải ảnh ở trên hoặc thêm dòng thủ công.
            </p>
            <button
              type="button"
              onClick={handleAddEmptyRow}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm dòng thủ công</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-2 w-10">Chọn</th>
                  <th className="py-3 px-3">Tên món hàng / Mô tả</th>
                  <th className="py-3 px-3 w-44">Danh mục</th>
                  <th className="py-3 px-3 w-24 text-right">SL</th>
                  <th className="py-3 px-3 w-36 text-right">Đơn giá ({currency})</th>
                  <th className="py-3 px-3 w-40 text-right">Thành tiền ({currency})</th>
                  <th className="py-3 pl-2 pr-6 w-14 text-right">Xóa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      row.selected ? 'bg-white' : 'bg-slate-50/70 opacity-65'
                    }`}
                  >
                    <td className="py-2.5 pl-6 pr-2">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => handleRowChange(row.id, 'selected', e.target.checked)}
                        aria-label={`Chọn ${row.name || 'dòng chi tiêu'}`}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        maxLength={150}
                        value={row.name}
                        onChange={(e) => handleRowChange(row.id, 'name', e.target.value)}
                        placeholder="Nhập tên món hàng..."
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={row.category}
                        onChange={(e) => handleRowChange(row.id, 'category', e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      >
                        {EXPENSE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min="1"
                        max="999"
                        value={row.quantity}
                        onChange={(e) =>
                          handleRowChange(row.id, 'quantity', Math.max(1, Number(e.target.value) || 1))
                        }
                        className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums text-right border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min="0"
                        step={currency === 'USD' ? '0.01' : '1000'}
                        value={row.unitPrice}
                        onChange={(e) =>
                          handleRowChange(row.id, 'unitPrice', Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums text-right border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="space-y-0.5">
                        <input
                          type="number"
                          min="0"
                          step={currency === 'USD' ? '0.01' : '1000'}
                          value={row.totalPrice}
                          onChange={(e) =>
                            handleRowChange(
                              row.id,
                              'totalPrice',
                              Math.max(0, Number(e.target.value) || 0)
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums font-semibold text-right border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                        {row.isEstimatedPrice && (
                          <p className="text-[11px] text-amber-600 text-right">Giá ước tính</p>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pl-2 pr-6 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.id)}
                        aria-label={`Xóa dòng ${row.name}`}
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
