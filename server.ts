import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import fs from 'fs';
import { GoogleGenAI, GenerateContentResponse, ThinkingLevel, Type } from '@google/genai';
import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, '.data');
const PURCHASES_FILE = path.join(DATA_DIR, 'purchases.json');

interface AppConfigFile {
  appName?: string;
  premiumName?: string;
  supportSenderName?: string;
  adminEmail?: string;
  pricing?: {
    monthlyBdt?: string;
    monthlyUsdt?: string;
    yearlyBdt?: string;
    yearlyUsdt?: string;
  };
}

function loadAppConfig(): AppConfigFile {
  try {
    const configPath = path.resolve(__dirname, 'app.config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8')) as AppConfigFile;
    }
  } catch {
    // Fallback to defaults
  }
  return {};
}

const APP_CONFIG = loadAppConfig();
const PREMIUM_NAME = (APP_CONFIG.premiumName || 'Notes Premium').trim();
const SUPPORT_SENDER_NAME = (APP_CONFIG.supportSenderName || 'Notes Support').trim();
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || APP_CONFIG.adminEmail || '').trim().toLowerCase();

function getFirebaseWebApiKey(): string {
  if (process.env.FIREBASE_WEB_API_KEY) {
    return process.env.FIREBASE_WEB_API_KEY.trim();
  }
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { apiKey?: string };
      return String(parsed.apiKey || '').trim();
    }
  } catch {
    // Ignore read error
  }
  return '';
}

async function verifyAdminFirebaseToken(idToken: string): Promise<boolean> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey || !idToken) return false;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    return Boolean(
      user &&
        user.emailVerified === true &&
        String(user.email || '').trim().toLowerCase() === ADMIN_EMAIL
    );
  } catch {
    return false;
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type BillingPlan = 'monthly' | 'yearly';
type PaymentProvider = 'sslcommerz' | 'binance_pay';

interface PurchaseRecord {
  tranId: string;
  provider: PaymentProvider;
  plan: BillingPlan;
  amount: string;
  currency: 'BDT' | 'USDT';
  email: string;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
  valId?: string;
  prepayId?: string;
  receiptToken?: string;
  createdAt: string;
  verifiedAt?: string;
  expiresAt?: string;
}

const PLAN_PRICING: Record<
  BillingPlan,
  { label: string; bdtAmount: string; usdtAmount: string; durationDays: number }
> = {
  monthly: {
    label: `${PREMIUM_NAME} (Monthly)`,
    bdtAmount: APP_CONFIG.pricing?.monthlyBdt || '590.00',
    usdtAmount: APP_CONFIG.pricing?.monthlyUsdt || '4.99',
    durationDays: 31,
  },
  yearly: {
    label: `${PREMIUM_NAME} (Yearly)`,
    bdtAmount: APP_CONFIG.pricing?.yearlyBdt || '4790.00',
    usdtAmount: APP_CONFIG.pricing?.yearlyUsdt || '39.99',
    durationDays: 366,
  },
};

function getSigningSecret(): string {
  return (
    process.env.BILLING_SIGNING_SECRET ||
    process.env.SSLCOMMERZ_STORE_PASSWD ||
    process.env.BINANCE_PAY_SECRET_KEY ||
    'notes-local-ephemeral-signing-secret'
  );
}

function createReceiptToken(record: PurchaseRecord): string {
  const payload = JSON.stringify({
    tranId: record.tranId,
    provider: record.provider,
    plan: record.plan,
    email: record.email,
    expiresAt: record.expiresAt,
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function loadPurchases(): PurchaseRecord[] {
  try {
    if (!fs.existsSync(PURCHASES_FILE)) return [];
    const raw = fs.readFileSync(PURCHASES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PurchaseRecord[]) : [];
  } catch {
    return [];
  }
}

function savePurchases(records: PurchaseRecord[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(PURCHASES_FILE, JSON.stringify(records, null, 2));
  } catch {
    // Ignore filesystem errors in read-only runtimes
  }
}

function upsertPurchase(record: PurchaseRecord): void {
  const records = loadPurchases();
  const idx = records.findIndex((r) => r.tranId === record.tranId);
  if (idx >= 0) {
    records[idx] = record;
  } else {
    records.unshift(record);
  }
  savePurchases(records.slice(0, 500));
}

function findPurchase(tranId: string): PurchaseRecord | undefined {
  return loadPurchases().find((r) => r.tranId === tranId);
}

function getBaseUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function getSslCommerzBaseUrl(): string {
  return process.env.SSLCOMMERZ_IS_LIVE === 'true'
    ? 'https://securepay.sslcommerz.com'
    : 'https://sandbox.sslcommerz.com';
}

function isSslCommerzConfigured(): boolean {
  const id = process.env.SSLCOMMERZ_STORE_ID || '';
  const pw = process.env.SSLCOMMERZ_STORE_PASSWD || '';
  return Boolean(id && pw && !id.startsWith('MY_') && !pw.startsWith('MY_'));
}

function isBinancePayConfigured(): boolean {
  const key = process.env.BINANCE_PAY_API_KEY || '';
  const secret = process.env.BINANCE_PAY_SECRET_KEY || '';
  return Boolean(key && secret && !key.startsWith('MY_') && !secret.startsWith('MY_'));
}

async function validateSslCommerzTransaction(
  valId: string,
  expectedAmount: string
): Promise<boolean> {
  const storeId = process.env.SSLCOMMERZ_STORE_ID || '';
  const storePass = process.env.SSLCOMMERZ_STORE_PASSWD || '';
  if (!storeId || !storePass || !valId) return false;

  const url = `${getSslCommerzBaseUrl()}/validator/api/validationserverAPI.php?val_id=${encodeURIComponent(
    valId
  )}&store_id=${encodeURIComponent(storeId)}&store_passwd=${encodeURIComponent(
    storePass
  )}&format=json`;

  const response = await fetch(url);
  if (!response.ok) return false;
  const data = (await response.json()) as {
    status?: string;
    amount?: string;
    currency_type?: string;
  };

  const validStatus = data.status === 'VALID' || data.status === 'VALIDATED';
  const amountMatches =
    Math.abs(Number(data.amount || 0) - Number(expectedAmount)) < 1;

  return validStatus && amountMatches;
}

function signBinancePayPayload(
  timestamp: string,
  nonce: string,
  bodyString: string,
  secretKey: string
): string {
  const payload = `${timestamp}\n${nonce}\n${bodyString}\n`;
  return crypto
    .createHmac('sha512', secretKey)
    .update(payload)
    .digest('hex')
    .toUpperCase();
}

async function queryBinancePayOrder(merchantTradeNo: string): Promise<{
  paid: boolean;
  status: string;
}> {
  const apiKey = process.env.BINANCE_PAY_API_KEY || '';
  const secretKey = process.env.BINANCE_PAY_SECRET_KEY || '';
  if (!apiKey || !secretKey) {
    return { paid: false, status: 'UNCONFIGURED' };
  }

  const timestamp = String(Date.now());
  const nonce = crypto.randomBytes(16).toString('hex');
  const bodyObj = { merchantTradeNo };
  const bodyString = JSON.stringify(bodyObj);
  const signature = signBinancePayPayload(timestamp, nonce, bodyString, secretKey);

  const response = await fetch('https://bpay.binanceapi.com/binancepay/openapi/v2/order/query', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'BinancePay-Timestamp': timestamp,
      'BinancePay-Nonce': nonce,
      'BinancePay-Certificate-SN': apiKey,
      'BinancePay-Signature': signature,
    },
    body: bodyString,
  });

  if (!response.ok) {
    return { paid: false, status: 'ERROR' };
  }

  const json = (await response.json()) as {
    status?: string;
    data?: { status?: string };
  };
  const orderStatus = json.data?.status || '';
  return {
    paid: json.status === 'SUCCESS' && orderStatus === 'PAID',
    status: orderStatus || json.status || 'UNKNOWN',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // Allow mobile Capacitor origin & web origins to call billing API cleanly
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/billing/config', (_req: Request, res: Response) => {
    res.json({
      sslcommerzEnabled: isSslCommerzConfigured(),
      sslcommerzMode: process.env.SSLCOMMERZ_IS_LIVE === 'true' ? 'live' : 'sandbox',
      binancePayEnabled: isBinancePayConfigured(),
      plans: {
        monthly: {
          bdt: PLAN_PRICING.monthly.bdtAmount,
          usdt: PLAN_PRICING.monthly.usdtAmount,
        },
        yearly: {
          bdt: PLAN_PRICING.yearly.bdtAmount,
          usdt: PLAN_PRICING.yearly.usdtAmount,
        },
      },
    });
  });

  app.post('/api/billing/sslcommerz/init', async (req: Request, res: Response) => {
    try {
      if (!isSslCommerzConfigured()) {
        res.status(503).json({
          error:
            'SSLCommerz merchant credentials (SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWD) are not configured on the server.',
        });
        return;
      }

      const plan: BillingPlan = req.body?.plan === 'monthly' ? 'monthly' : 'yearly';
      const email = String(req.body?.email || '').trim().toLowerCase();
      const customerName = String(req.body?.name || 'Notes User').trim() || 'Notes User';
      const returnOrigin = String(req.body?.returnOrigin || '').trim();

      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'Please sign in with Google or provide a valid email first.' });
        return;
      }

      const pricing = PLAN_PRICING[plan];
      const tranId = `NOTES_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const baseUrl = getBaseUrl(req);
      const clientOrigin =
        returnOrigin && returnOrigin.startsWith('http') ? returnOrigin.replace(/\/+$/, '') : baseUrl;

      const callbackBase = `${baseUrl}/api/billing/sslcommerz/callback?returnOrigin=${encodeURIComponent(
        clientOrigin
      )}`;

      const form = new URLSearchParams({
        store_id: process.env.SSLCOMMERZ_STORE_ID || '',
        store_passwd: process.env.SSLCOMMERZ_STORE_PASSWD || '',
        total_amount: pricing.bdtAmount,
        currency: 'BDT',
        tran_id: tranId,
        success_url: `${callbackBase}&outcome=success`,
        fail_url: `${callbackBase}&outcome=failed`,
        cancel_url: `${callbackBase}&outcome=cancelled`,
        ipn_url: `${baseUrl}/api/billing/sslcommerz/ipn`,
        shipping_method: 'NO',
        product_name: pricing.label,
        product_category: 'Digital Subscription',
        product_profile: 'non-physical-goods',
        cus_name: customerName,
        cus_email: email,
        cus_add1: 'Dhaka',
        cus_city: 'Dhaka',
        cus_country: 'Bangladesh',
        cus_phone: '01700000000',
        value_a: email,
        value_b: plan,
      });

      const sslRes = await fetch(`${getSslCommerzBaseUrl()}/gwprocess/v4/api.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });

      const sslJson = (await sslRes.json()) as {
        status?: string;
        GatewayPageURL?: string;
        failedreason?: string;
      };

      if (sslJson.status !== 'SUCCESS' || !sslJson.GatewayPageURL) {
        res.status(502).json({
          error: sslJson.failedreason || 'SSLCommerz checkout initialization failed.',
        });
        return;
      }

      upsertPurchase({
        tranId,
        provider: 'sslcommerz',
        plan,
        amount: pricing.bdtAmount,
        currency: 'BDT',
        email,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
      });

      res.json({
        tranId,
        checkoutUrl: sslJson.GatewayPageURL,
      });
    } catch {
      res.status(500).json({ error: 'Unable to connect to SSLCommerz gateway.' });
    }
  });

  app.post('/api/billing/sslcommerz/callback', async (req: Request, res: Response) => {
    const outcome = String(req.query.outcome || 'failed');
    const returnOrigin = String(req.query.returnOrigin || getBaseUrl(req)).replace(/\/+$/, '');
    const tranId = String(req.body?.tran_id || '');
    const valId = String(req.body?.val_id || '');

    const record = tranId ? findPurchase(tranId) : undefined;

    if (outcome === 'success' && record && valId) {
      const verified = await validateSslCommerzTransaction(valId, record.amount).catch(() => false);
      if (verified) {
        const expiresAt = new Date(
          Date.now() + PLAN_PRICING[record.plan].durationDays * 24 * 60 * 60 * 1000
        ).toISOString();
        const updated: PurchaseRecord = {
          ...record,
          status: 'PAID',
          valId,
          verifiedAt: new Date().toISOString(),
          expiresAt,
        };
        updated.receiptToken = createReceiptToken(updated);
        upsertPurchase(updated);
        res.redirect(
          302,
          `${returnOrigin}/?billing_status=success&provider=sslcommerz&tran_id=${encodeURIComponent(
            tranId
          )}`
        );
        return;
      }
    }

    if (record) {
      upsertPurchase({
        ...record,
        status: outcome === 'cancelled' ? 'CANCELLED' : 'FAILED',
      });
    }

    res.redirect(
      302,
      `${returnOrigin}/?billing_status=${encodeURIComponent(
        outcome === 'cancelled' ? 'cancelled' : 'failed'
      )}&provider=sslcommerz&tran_id=${encodeURIComponent(tranId)}`
    );
  });

  app.post('/api/billing/sslcommerz/ipn', async (req: Request, res: Response) => {
    const tranId = String(req.body?.tran_id || '');
    const valId = String(req.body?.val_id || '');
    const record = tranId ? findPurchase(tranId) : undefined;

    if (record && valId && record.status !== 'PAID') {
      const verified = await validateSslCommerzTransaction(valId, record.amount).catch(() => false);
      if (verified) {
        const expiresAt = new Date(
          Date.now() + PLAN_PRICING[record.plan].durationDays * 24 * 60 * 60 * 1000
        ).toISOString();
        const updated: PurchaseRecord = {
          ...record,
          status: 'PAID',
          valId,
          verifiedAt: new Date().toISOString(),
          expiresAt,
        };
        updated.receiptToken = createReceiptToken(updated);
        upsertPurchase(updated);
      }
    }
    res.status(200).json({ received: true });
  });

  app.post('/api/billing/binance/create', async (req: Request, res: Response) => {
    try {
      if (!isBinancePayConfigured()) {
        res.status(503).json({
          error:
            'Binance Pay API credentials (BINANCE_PAY_API_KEY, BINANCE_PAY_SECRET_KEY) are not configured on the server.',
        });
        return;
      }

      const plan: BillingPlan = req.body?.plan === 'monthly' ? 'monthly' : 'yearly';
      const email = String(req.body?.email || '').trim().toLowerCase();
      const returnOrigin = String(req.body?.returnOrigin || '').trim();

      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'Please sign in with Google or provide a valid email first.' });
        return;
      }

      const pricing = PLAN_PRICING[plan];
      const merchantTradeNo = `NOTES${Date.now()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const baseUrl = getBaseUrl(req);
      const clientOrigin =
        returnOrigin && returnOrigin.startsWith('http') ? returnOrigin.replace(/\/+$/, '') : baseUrl;

      const bodyObj = {
        env: { terminalType: 'WEB' },
        merchantTradeNo,
        orderAmount: Number(pricing.usdtAmount),
        currency: 'USDT',
        goods: {
          goodsType: '02',
          goodsCategory: '6000',
          referenceGoodsId: `notes_premium_${plan}`,
          goodsName: pricing.label,
        },
        returnUrl: `${clientOrigin}/?billing_status=verify_binance&provider=binance_pay&tran_id=${encodeURIComponent(
          merchantTradeNo
        )}`,
        cancelUrl: `${clientOrigin}/?billing_status=cancelled&provider=binance_pay&tran_id=${encodeURIComponent(
          merchantTradeNo
        )}`,
      };

      const bodyString = JSON.stringify(bodyObj);
      const timestamp = String(Date.now());
      const nonce = crypto.randomBytes(16).toString('hex');
      const signature = signBinancePayPayload(
        timestamp,
        nonce,
        bodyString,
        process.env.BINANCE_PAY_SECRET_KEY || ''
      );

      const bpRes = await fetch('https://bpay.binanceapi.com/binancepay/openapi/v3/order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'BinancePay-Timestamp': timestamp,
          'BinancePay-Nonce': nonce,
          'BinancePay-Certificate-SN': process.env.BINANCE_PAY_API_KEY || '',
          'BinancePay-Signature': signature,
        },
        body: bodyString,
      });

      const bpJson = (await bpRes.json()) as {
        status?: string;
        errorMessage?: string;
        data?: { prepayId?: string; checkoutUrl?: string; universalUrl?: string };
      };

      if (bpJson.status !== 'SUCCESS' || !bpJson.data?.checkoutUrl) {
        res.status(502).json({
          error: bpJson.errorMessage || 'Binance Pay order creation failed.',
        });
        return;
      }

      upsertPurchase({
        tranId: merchantTradeNo,
        provider: 'binance_pay',
        plan,
        amount: pricing.usdtAmount,
        currency: 'USDT',
        email,
        status: 'PENDING',
        prepayId: bpJson.data.prepayId,
        createdAt: new Date().toISOString(),
      });

      res.json({
        tranId: merchantTradeNo,
        checkoutUrl: bpJson.data.checkoutUrl,
      });
    } catch {
      res.status(500).json({ error: 'Unable to connect to Binance Pay.' });
    }
  });

  app.get('/api/billing/verify', async (req: Request, res: Response) => {
    const tranId = String(req.query.tran_id || '').trim();
    if (!tranId) {
      res.status(400).json({ verified: false, error: 'Missing transaction ID' });
      return;
    }

    const record = findPurchase(tranId);
    if (!record) {
      res.status(404).json({ verified: false, error: 'Transaction not found' });
      return;
    }

    if (record.provider === 'binance_pay' && record.status !== 'PAID') {
      const bpCheck = await queryBinancePayOrder(tranId);
      if (bpCheck.paid) {
        const expiresAt = new Date(
          Date.now() + PLAN_PRICING[record.plan].durationDays * 24 * 60 * 60 * 1000
        ).toISOString();
        const updated: PurchaseRecord = {
          ...record,
          status: 'PAID',
          verifiedAt: new Date().toISOString(),
          expiresAt,
        };
        updated.receiptToken = createReceiptToken(updated);
        upsertPurchase(updated);
        res.json({ verified: true, purchase: updated });
        return;
      }
    }

    if (record.status === 'PAID') {
      res.json({ verified: true, purchase: record });
      return;
    }

    res.json({ verified: false, status: record.status });
  });

  app.post('/api/billing/restore', async (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const transactionId = String(req.body?.transactionId || '').trim();

    if (!email && !transactionId) {
      res.status(400).json({
        restored: false,
        error: 'Sign in with Google or enter a verified Transaction ID to restore.',
      });
      return;
    }

    const records = loadPurchases();
    const now = Date.now();

    let match = records.find(
      (r) =>
        r.status === 'PAID' &&
        (!r.expiresAt || new Date(r.expiresAt).getTime() > now) &&
        ((transactionId && r.tranId === transactionId) || (email && r.email === email))
    );

    // If user provided a Binance Pay pending trade ID, re-query Binance Pay directly
    if (!match && transactionId) {
      const pending = records.find((r) => r.tranId === transactionId);
      if (pending && pending.provider === 'binance_pay') {
        const bpCheck = await queryBinancePayOrder(transactionId);
        if (bpCheck.paid) {
          const expiresAt = new Date(
            Date.now() + PLAN_PRICING[pending.plan].durationDays * 24 * 60 * 60 * 1000
          ).toISOString();
          match = {
            ...pending,
            status: 'PAID',
            verifiedAt: new Date().toISOString(),
            expiresAt,
          };
          match.receiptToken = createReceiptToken(match);
          upsertPurchase(match);
        }
      }
    }

    if (!match) {
      res.json({
        restored: false,
        message: 'No active verified purchase found for this account or transaction ID.',
      });
      return;
    }

    res.json({
      restored: true,
      purchase: match,
    });
  });

  app.post('/api/support/reply', async (req: Request, res: Response) => {
    try {
      const authHeader = String(req.headers.authorization || '');
      const bearerToken = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const idToken = bearerToken || String(req.body?.idToken || '').trim();

      const isAdmin = await verifyAdminFirebaseToken(idToken);
      if (!isAdmin) {
        res.status(403).json({
          sent: false,
          error: 'Verified admin authentication required.',
        });
        return;
      }

      const toEmail = String(req.body?.toEmail || '').trim();
      const userName = String(req.body?.userName || 'User').trim() || 'User';
      const subject = String(req.body?.subject || 'Support Request').trim();
      const originalMessage = String(req.body?.originalMessage || '').trim();
      const replyText = String(req.body?.replyText || '').trim();

      if (!toEmail || !toEmail.includes('@') || !replyText) {
        res.status(400).json({
          sent: false,
          error: 'Recipient email and reply message are required.',
        });
        return;
      }

      const smtpUser = (process.env.SMTP_USER || '').trim();
      const smtpPass = (process.env.SMTP_PASS || '').trim();
      const smtpHost = (process.env.SMTP_HOST || '').trim() || 'smtp.gmail.com';
      const smtpPort = Number(process.env.SMTP_PORT) || 465;

      if (!smtpUser || !smtpPass) {
        res.status(503).json({
          sent: false,
          configured: false,
          error: 'SMTP credentials (SMTP_USER, SMTP_PASS) are not configured on the server.',
        });
        return;
      }

      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      const emailSubject = subject.toLowerCase().startsWith('re:') ? subject : `Re: ${subject}`;
      const fromAddress = (process.env.SMTP_FROM || '').trim() || `${SUPPORT_SENDER_NAME} <${smtpUser}>`;

      const textBody = [
        `Hi ${userName},`,
        '',
        replyText,
        '',
        '---',
        `Your message (${subject}):`,
        originalMessage,
        '',
        'Best regards,',
        SUPPORT_SENDER_NAME,
      ].join('\n');

      const htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1f2937; max-width: 560px; line-height: 1.6;">
          <p>Hi ${escapeHtml(userName)},</p>
          <div style="white-space: pre-wrap; margin: 16px 0;">${escapeHtml(replyText)}</div>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
          <p style="font-size: 12px; color: #6b7280; margin-bottom: 6px;">Your message (${escapeHtml(subject)}):</p>
          <blockquote style="margin: 0; padding-left: 12px; border-left: 3px solid #d1d5db; color: #4b5563; font-size: 13px; white-space: pre-wrap;">${escapeHtml(originalMessage)}</blockquote>
          <p style="font-size: 13px; color: #6b7280; margin-top: 24px;">Best regards,<br />${escapeHtml(SUPPORT_SENDER_NAME)}</p>
        </div>
      `;

      await transporter.sendMail({
        from: fromAddress,
        replyTo: ADMIN_EMAIL,
        to: toEmail,
        subject: emailSubject,
        text: textBody,
        html: htmlBody,
      });

      res.json({ sent: true, configured: true });
    } catch (err) {
      res.status(500).json({
        sent: false,
        configured: true,
        error: err instanceof Error ? err.message : 'Failed to send reply email.',
      });
    }
  });

  app.post('/api/ocr', async (req: Request, res: Response) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey || apiKey.startsWith('MY_')) {
        res.status(503).json({
          error: 'AI OCR is unavailable because GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }

      const rawBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
      const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
      const allowedMimes = new Set([
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'image/gif',
        'image/heic',
        'image/heif',
      ]);

      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      if (!allowedMimes.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported image format for text scan.' });
        return;
      }

      if (!rawBase64 || rawBase64.length > 12_000_000) {
        res.status(400).json({ error: 'Invalid or oversized image payload.' });
        return;
      }

      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
      if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
        res.status(400).json({ error: 'Invalid base64 image encoding.' });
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

      const imagePart = {
        inlineData: {
          mimeType,
          data: cleanBase64,
        },
      };
      const textPart = {
        text:
          'Extract all readable text from this image accurately. Preserve original languages (such as Bengali, English, or mixed text), numbers, punctuation, line breaks, paragraphs, and list structure. Do not translate, summarize, explain, or wrap in markdown code fences. Return only the extracted text. If there is no readable text in the image, return an empty string.',
      };

      let response: GenerateContentResponse | undefined;
      let lastOcrErr: unknown;
      for (let i = 0; i < 2; i += 1) {
        try {
          response = await ai.models.generateContent({
            model: i === 0 ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite',
            contents: { parts: [imagePart, textPart] },
          });
          break;
        } catch (err) {
          lastOcrErr = err;
          const msg = err instanceof Error ? err.message : String(err || '');
          const isTransient =
            msg.includes('503') ||
            msg.includes('UNAVAILABLE') ||
            msg.includes('high demand') ||
            msg.includes('429');
          if (!isTransient || i === 1) throw err;
          await new Promise((r) => setTimeout(r, 500));
        }
      }
      if (!response) throw lastOcrErr;

      const extractedText = (response.text ?? '').trim();
      res.json({ text: extractedText });
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Could not scan text from image.';
      try {
        const inner = JSON.parse(msg) as { error?: { message?: string } };
        if (inner?.error?.message) msg = inner.error.message;
      } catch {
        // Keep raw msg
      }
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/enhance', async (req: Request, res: Response) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey || apiKey.startsWith('MY_')) {
        res.status(503).json({
          error: 'AI Enhance is unavailable because GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }

      const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 500) : '';
      const rawContent =
        typeof req.body?.contentText === 'string' ? req.body.contentText.trim() : '';

      if (!rawContent) {
        res.status(400).json({ error: 'Note content is empty. Write some notes first.' });
        return;
      }

      if (rawContent.length > 60_000) {
        res.status(400).json({ error: 'Note is too long to enhance in a single pass.' });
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

      const systemInstruction = [
        'You are the AI Enhance assistant inside Smart Note Pro.',
        'Your job is to scan the user’s raw note (which may be a long messy story, essay, journal, or a messy calculation / expense / market / debt / hisab list) and organize it beautifully IN THE USER’S OWN VOICE, STYLE, AND EXACT LANGUAGE(S).',
        '',
        'CORE RULES:',
        '1. LANGUAGE & VOICE FIDELITY: Preserve the exact language (Bengali, English, Banglish, or mixed) the user used. NEVER translate into another language. Keep the user’s personal tone, emotion, facts, and meaning intact. Do NOT invent new story events, facts, or numbers.',
        '2. STORIES / LONG WRITINGS (detectedType = "story"):',
        '   - Fix spelling, typos, spacing, and punctuation cleanly.',
        '   - Break long walls of text into pleasant, well-paced <p> paragraphs.',
        '   - Only add concise <h2> section headings if the writing naturally has distinct parts/chapters; otherwise let the story flow naturally.',
        '   - Use <blockquote> only if there is an actual quote or dialogue highlight.',
        '3. CALCULATIONS / EXPENSES / HISAB (detectedType = "calculation"):',
        '   - Carefully read every item, quantity, unit, date/person, and number (supporting Bengali digits ০-৯, English digits 0-9, and words like হাজার, শত, টাকা, tk, ৳, বাকি, জমা, খরচ, মোট, দেনা, পাওনা).',
        '   - Verify and compute every arithmetic step accurately (totals, subtotals, paid vs due/remaining balance).',
        '   - Organize messy numbers into a crystal-clear table using <div class="note-table-wrap"><table class="note-table"><thead><tr>...</tr></thead><tbody>...</tbody></table></div> with concise column headers in the user’s language and a clear final total/balance row in <strong>...</strong>. If there are separate groups or notes, add brief <h2> headings or a short summary <ul>/<p>.',
        '   - If the user wrote Bengali digits, prefer clear Bengali or matching digits consistently.',
        '4. MIXED / GENERAL NOTES (detectedType = "mixed" or "general"):',
        '   - Separate sections cleanly with <h2>, <p>, <ul>/<ol>, and <div class="note-table-wrap"><table class="note-table">...</table></div> where structured numbers appear.',
        '5. IMAGE PLACEHOLDERS: If tokens like [IMAGE_0], [IMAGE_1] appear in the input, keep each exact [IMAGE_n] token on its own <p>[IMAGE_n]</p> line in its natural place.',
        '6. SAFE HTML ONLY: Use ONLY <h2>, <p>, <br>, <strong>, <em>, <u>, <ul>, <ol>, <li>, <blockquote>, <hr>, <div class="note-table-wrap">, <table class="note-table">, <thead>, <tbody>, <tr>, <th>, <td>. Never include <html>, <body>, <script>, <style>, <img>, inline style attributes, or markdown code fences.',
        '7. OUTPUT FIELDS:',
        '   - detectedType: one of "story", "calculation", "mixed", "general".',
        '   - suggestedTitle: concise fitting title in the note’s language (refine rawTitle if provided, or generate one if blank).',
        '   - summary: 1 short, warm sentence in the note’s language describing how the note was organized (e.g., for Bengali notes, reply in Bengali).',
        '   - formattedHtml: the complete organized HTML ready for the editor.',
      ].join('\n');

      const prompt = [
        rawTitle ? `Note Title:\n${rawTitle}` : 'Note Title: (Untitled)',
        '',
        'Note Content:',
        rawContent,
      ].join('\n');

      const generateEnhanceWithRetry = async () => {
        const attempts: Array<{ model: string; useMediumThinking: boolean }> = [
          { model: 'gemini-4-hydrogen', useMediumThinking: true },
          { model: 'gemini-4-hydrogen', useMediumThinking: true },
          { model: 'gemini-3.1-flash-lite', useMediumThinking: false },
        ];
        let lastErr: unknown;
        for (let i = 0; i < attempts.length; i += 1) {
          const { model, useMediumThinking } = attempts[i];
          try {
            return await ai.models.generateContent({
              model,
              contents: prompt,
              config: {
                systemInstruction,
                ...(useMediumThinking
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } }
                  : {}),
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    detectedType: {
                      type: Type.STRING,
                      description: 'One of: story, calculation, mixed, general',
                    },
                    suggestedTitle: {
                      type: Type.STRING,
                      description: 'Short fitting title in the note language',
                    },
                    summary: {
                      type: Type.STRING,
                      description: 'One short sentence in the note language summarizing the enhancement',
                    },
                    formattedHtml: {
                      type: Type.STRING,
                      description: 'Clean organized HTML for the note editor',
                    },
                  },
                  required: ['detectedType', 'suggestedTitle', 'summary', 'formattedHtml'],
                },
              },
            });
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message : String(err || '');
            const isTransient =
              msg.includes('503') ||
              msg.includes('UNAVAILABLE') ||
              msg.includes('high demand') ||
              msg.includes('429');
            if (!isTransient || i === attempts.length - 1) {
              throw err;
            }
            await new Promise((r) => setTimeout(r, 500 * (i + 1)));
          }
        }
        throw lastErr;
      };

      const response: GenerateContentResponse = await generateEnhanceWithRetry();

      const rawText = (response.text ?? '').trim();
      const jsonText = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      if (!jsonText) {
        res.status(502).json({ error: 'AI returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(jsonText) as {
        detectedType?: string;
        suggestedTitle?: string;
        summary?: string;
        formattedHtml?: string;
      };

      res.json({
        detectedType: parsed.detectedType || 'general',
        suggestedTitle: parsed.suggestedTitle || rawTitle,
        summary: parsed.summary || '',
        formattedHtml: parsed.formattedHtml || '',
      });
    } catch (err) {
      let rawMsg = err instanceof Error ? err.message : 'Could not enhance note.';
      try {
        const inner = JSON.parse(rawMsg) as { error?: { message?: string } };
        if (inner?.error?.message) {
          rawMsg = inner.error.message;
        }
      } catch {
        // Keep rawMsg as-is
      }
      const status =
        rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')
          ? 429
          : rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')
          ? 403
          : 502;
      res.status(status).json({ error: rawMsg });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`${APP_CONFIG.appName || 'Smart Note Pro'} server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
