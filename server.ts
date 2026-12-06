import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_AMOUNT = 100_000_000_000;

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseProjectId = '';
try {
  const rawCfg = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
    projectId?: string;
  };
  firebaseProjectId = rawCfg.projectId || '';
} catch {
  firebaseProjectId = '';
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && Date.now() < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Không thể tải chứng chỉ xác thực Google.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  cachedGoogleCerts = {
    certs,
    expiresAt: Date.now() + maxAgeSec * 1000,
  };
  return certs;
}

interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  if (!firebaseProjectId) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      email?: string;
      email_verified?: boolean;
      exp?: number;
      iat?: number;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (!payload.iat || payload.iat > nowSec + 300) return null;

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64, 'base64url');
    const valid = verifier.verify(cert, sigBuf);
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: payload.email,
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}

interface FirebaseAuthedRequest extends Request {
  firebaseUser?: VerifiedFirebaseUser;
}

async function requireFirebaseAuth(
  req: FirebaseAuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để sử dụng tính năng nhận diện ảnh.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    return;
  }
  if (!verified.emailVerified) {
    res.status(403).json({ error: 'Vui lòng xác minh email trước khi sử dụng tính năng này.' });
    return;
  }

  req.firebaseUser = verified;
  next();
}

const EXPENSE_CATEGORY_LIST = [
  'Ăn uống',
  'Di chuyển',
  'Mua sắm',
  'Hóa đơn & Nhà ở',
  'Giải trí',
  'Sức khỏe',
  'Giáo dục',
  'Gia đình',
  'Khác',
];

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const app = express();

// Dedicated 6MB JSON parser for image recognition
app.post(
  '/api/ai/recognize-items',
  express.json({ limit: '6mb' }),
  requireFirebaseAuth,
  async (req: FirebaseAuthedRequest, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra Settings > Secrets.',
      });
      return;
    }

    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
    const imageBase64 =
      typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const currency = req.body?.currency === 'USD' ? 'USD' : 'VND';

    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      res.status(400).json({ error: 'Định dạng ảnh không được hỗ trợ (chỉ nhận JPEG, PNG, WebP).' });
      return;
    }
    if (!imageBase64 || imageBase64.length > 5_600_000) {
      res.status(400).json({ error: 'Kích thước ảnh quá lớn hoặc dữ liệu ảnh trống (tối đa 4MB).' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            {
              text:
                `Hãy phân tích bức ảnh này để phục vụ ghi chép chi tiêu hằng ngày bằng tiếng Việt.\n` +
                `- Nếu là ảnh hóa đơn/phiếu tính tiền: trích xuất từng món hàng/dịch vụ, số lượng, đơn giá, thành tiền theo đơn vị ${currency} (đặt isEstimatedPrice = false nếu giá đọc trực tiếp từ ảnh).\n` +
                `- Nếu là ảnh đồ vật, món ăn, thức uống, hàng hóa không ghi giá: nhận diện chính xác tên từng món hàng nhìn thấy, số lượng thực tế và ước lượng giá tham khảo hợp lý tại Việt Nam bằng ${currency} (đặt isEstimatedPrice = true).\n` +
                `- Phân loại mỗi món vào ĐÚNG một danh mục trong danh sách sau: ${EXPENSE_CATEGORY_LIST.join(', ')}.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Mô tả ngắn gọn nội dung bức ảnh bằng tiếng Việt.',
              },
              items: {
                type: Type.ARRAY,
                description: 'Danh sách các món hàng hoặc dòng chi tiêu nhận diện được.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: {
                      type: Type.STRING,
                      description: 'Tên món hàng hoặc khoản chi bằng tiếng Việt.',
                    },
                    quantity: {
                      type: Type.NUMBER,
                      description: 'Số lượng (mặc định 1).',
                    },
                    unitPrice: {
                      type: Type.NUMBER,
                      description: `Đơn giá theo ${currency}.`,
                    },
                    totalPrice: {
                      type: Type.NUMBER,
                      description: `Thành tiền theo ${currency}.`,
                    },
                    category: {
                      type: Type.STRING,
                      description: 'Danh mục chi tiêu phù hợp nhất.',
                    },
                    isEstimatedPrice: {
                      type: Type.BOOLEAN,
                      description: 'true nếu giá được ước lượng, false nếu đọc từ hóa đơn/nhãn giá.',
                    },
                  },
                  required: [
                    'name',
                    'quantity',
                    'unitPrice',
                    'totalPrice',
                    'category',
                    'isEstimatedPrice',
                  ],
                },
              },
            },
            required: ['summary', 'items'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        summary?: string;
        items?: Array<{
          name?: string;
          quantity?: number;
          unitPrice?: number;
          totalPrice?: number;
          category?: string;
          isEstimatedPrice?: boolean;
        }>;
      };

      const sanitizedItems = (Array.isArray(parsed.items) ? parsed.items : [])
        .slice(0, 30)
        .map((item) => {
          const qty = Math.max(1, Math.min(999, Math.round(Number(item.quantity) || 1)));
          const unit = Math.max(0, Math.min(MAX_AMOUNT, Number(item.unitPrice) || 0));
          const total = Math.max(
            0,
            Math.min(MAX_AMOUNT, Number(item.totalPrice) || unit * qty)
          );
          const category = EXPENSE_CATEGORY_LIST.includes(String(item.category || ''))
            ? String(item.category)
            : 'Khác';

          return {
            name: String(item.name || 'Món hàng').trim().slice(0, 120) || 'Món hàng',
            quantity: qty,
            unitPrice: Math.round(unit * 100) / 100,
            totalPrice: Math.round(total * 100) / 100,
            category,
            isEstimatedPrice: Boolean(item.isEstimatedPrice),
          };
        });

      res.json({
        summary: String(parsed.summary || 'Đã phân tích hình ảnh').slice(0, 200),
        items: sanitizedItems,
      });
    } catch (error) {
      console.error('Gemini Vision recognition failed:', error);
      const message = error instanceof Error ? error.message : 'Lỗi không xác định khi gọi AI.';
      res.status(502).json({
        error: `Không thể nhận diện hình ảnh lúc này: ${message}`,
      });
    }
  }
);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
