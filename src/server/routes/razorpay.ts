import crypto from 'crypto';
import { Router } from 'express';
import Razorpay from 'razorpay';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { complaints, complaintStatusHistory, payments } from '../../db/schema.ts';
import { requireAuth, hasPermission, type AuthRequest } from '../../middleware/auth.ts';
import {
  createNotification,
  generateSequenceCode,
  logAudit,
  postWalletTransaction,
} from '../../lib/business.ts';

const router = Router();

function getRazorpayCredentials(): { keyId: string; keySecret: string } | null {
  const keyId = process.env['RAZORPAY_KEY_ID']?.trim();
  const keySecret = process.env['RAZORPAY_KEY_SECRET']?.trim();
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}

function getRazorpayErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const code = Number((err as { statusCode: unknown }).statusCode);
    if (code === 401) return 401;
  }
  return 500;
}

function getRazorpayErrorMessage(err: unknown, fallback: string): string {
  if (typeof err === 'object' && err !== null) {
    const e = err as { error?: { description?: string }; message?: string };
    if (typeof e.error?.description === 'string' && e.error.description.trim()) {
      return e.error.description.trim();
    }
    if (typeof e.message === 'string' && e.message.trim()) {
      return e.message.trim();
    }
  }
  return fallback;
}

function verifyRazorpaySignature(orderId: string, paymentId: string, signature: string, keySecret: string): boolean {
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

// POST /api/create-order
router.post('/create-order', requireAuth, async (req: AuthRequest, res) => {
  const creds = getRazorpayCredentials();
  if (!creds) {
    res.status(500).json({ error: 'Razorpay credentials are not configured on the server.' });
    return;
  }

  const schema = z.object({
    amount: z.number().finite().positive().optional(),
    currency: z.string().trim().min(3).max(6).default('INR'),
    receipt: z.string().trim().min(1).max(40).optional(),
    complaintId: z.number().int().positive().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order creation request.' });
    return;
  }

  const { currency, complaintId } = parsed.data;
  const normalizedCurrency = currency.toUpperCase();
  let amountPaise = Math.round(parsed.data.amount ?? 0);
  let receipt = parsed.data.receipt || `rcpt_${Date.now()}`;
  let complaintRow: typeof complaints.$inferSelect | null = null;

  if (complaintId) {
    const [cmp] = await db.select().from(complaints).where(eq(complaints.id, complaintId)).limit(1);
    if (!cmp) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const isAdmin = hasPermission(req.appUser!, 'PAYMENTS', 'ADD') || req.appUser!.roleCode === 'SUPER_ADMIN';
    const isOwner = req.appUser!.customerId !== null && cmp.customerId === req.appUser!.customerId;
    const isAssignedTech = req.appUser!.technicianId !== null && cmp.assignedTechnicianId === req.appUser!.technicianId;
    if (!isAdmin && !isOwner && !isAssignedTech) {
      res.status(403).json({ error: 'Forbidden: Not authorized to pay for this complaint.' });
      return;
    }
    if (['CANCELLED', 'REJECTED'].includes(cmp.status)) {
      res.status(400).json({ error: 'Cannot create payment order for a cancelled or rejected complaint.' });
      return;
    }
    if (['PAID', 'VERIFIED'].includes(cmp.paymentStatus)) {
      res.status(409).json({ error: 'Payment has already been completed for this complaint.' });
      return;
    }

    // Derive payable amount strictly from the server-side complaint record
    amountPaise = Math.round(Number(cmp.totalAmount) * 100);
    receipt = cmp.complaintNumber.slice(0, 40);
    complaintRow = cmp;
  }

  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    res.status(400).json({ error: 'Order amount must be at least 100 paise (₹1.00).' });
    return;
  }

  try {
    const razorpay = new Razorpay({
      key_id: creds.keyId,
      key_secret: creds.keySecret,
    });

    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: normalizedCurrency,
      receipt,
      notes: complaintRow
        ? { complaintId: String(complaintRow.id), complaintNumber: complaintRow.complaintNumber }
        : { userId: String(req.appUser!.id) },
    });

    if (complaintRow) {
      const payNum = await generateSequenceCode('PAY', 5);
      await db.insert(payments).values({
        paymentNumber: payNum,
        complaintId: complaintRow.id,
        customerId: complaintRow.customerId,
        technicianId: complaintRow.assignedTechnicianId,
        amount: (amountPaise / 100).toFixed(2),
        paymentMode: 'ONLINE',
        gatewayOrderId: order.id,
        transactionRef: order.id,
        idempotencyKey: `RZP-ORD-${order.id}`,
        status: 'PENDING',
        remarks: 'Razorpay order created; awaiting checkout completion',
      });
    }

    res.json({
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: creds.keyId,
    });
  } catch (err) {
    const status = getRazorpayErrorStatus(err);
    const msg = getRazorpayErrorMessage(
      err,
      status === 401 ? 'Razorpay authentication failed. Check server API credentials.' : 'Unable to create Razorpay order.'
    );
    console.error('Razorpay create-order error:', status, msg);
    res.status(status).json({ error: msg });
  }
});

// POST /api/verify-payment
router.post('/verify-payment', requireAuth, async (req: AuthRequest, res) => {
  const creds = getRazorpayCredentials();
  if (!creds) {
    res.status(500).json({ error: 'Razorpay credentials are not configured on the server.' });
    return;
  }

  const schema = z.object({
    razorpay_order_id: z.string().trim().min(1),
    razorpay_payment_id: z.string().trim().min(1),
    razorpay_signature: z.string().trim().min(1),
    complaintId: z.number().int().positive().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      verified: false,
      error: 'Missing required fields: razorpay_order_id, razorpay_payment_id, and razorpay_signature.',
    });
    return;
  }

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;
  const isValid = verifyRazorpaySignature(
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    creds.keySecret
  );

  if (!isValid) {
    res.status(400).json({
      success: false,
      verified: false,
      error: 'Payment signature verification failed. Payment was not marked as paid.',
    });
    return;
  }

  try {
    const [pay] = await db
      .select()
      .from(payments)
      .where(eq(payments.gatewayOrderId, razorpay_order_id))
      .limit(1);

    if (pay) {
      const isAdmin = hasPermission(req.appUser!, 'PAYMENTS', 'APPROVE') || req.appUser!.roleCode === 'SUPER_ADMIN';
      const isOwner = req.appUser!.customerId !== null && pay.customerId === req.appUser!.customerId;
      const isAssignedTech = req.appUser!.technicianId !== null && pay.technicianId === req.appUser!.technicianId;
      if (!isAdmin && !isOwner && !isAssignedTech) {
        res.status(403).json({ success: false, verified: false, error: 'Forbidden: Not authorized for this payment record.' });
        return;
      }

      if (pay.status !== 'VERIFIED') {
        const [cmp] = await db
          .select()
          .from(complaints)
          .where(eq(complaints.id, pay.complaintId))
          .limit(1);

        await db.transaction(async (tx) => {
          await tx
            .update(payments)
            .set({
              status: 'VERIFIED',
              transactionRef: razorpay_payment_id,
              paidAt: pay.paidAt ?? new Date(),
              verifiedAt: new Date(),
              verifiedByUserId: req.appUser!.id,
              remarks: `Verified via Razorpay checkout (${razorpay_payment_id})`,
            })
            .where(eq(payments.id, pay.id));

          if (cmp) {
            const canComplete = ['WORK_COMPLETED', 'PAYMENT_PENDING'].includes(cmp.status);
            await tx
              .update(complaints)
              .set({
                paymentStatus: 'VERIFIED',
                status: canComplete ? 'COMPLETED' : cmp.status,
                completedAt: canComplete ? (cmp.completedAt ?? new Date()) : cmp.completedAt,
                updatedAt: new Date(),
              })
              .where(eq(complaints.id, cmp.id));

            await tx.insert(complaintStatusHistory).values({
              complaintId: cmp.id,
              fromStatus: cmp.status,
              toStatus: canComplete ? 'COMPLETED' : cmp.status,
              changedByUserId: req.appUser!.id,
              changedByName: req.appUser!.fullName,
              notes: `Razorpay payment verified (${razorpay_payment_id}, ₹${pay.amount}).`,
            });

            if (cmp.assignedTechnicianId && !cmp.commissionSettled) {
              await postWalletTransaction(tx, {
                technicianId: cmp.assignedTechnicianId,
                complaintId: cmp.id,
                transactionType: 'COMMISSION',
                creditAmount: Number(cmp.technicianAmount),
                debitAmount: 0,
                onlineCollectedDelta: Number(pay.amount),
                referenceNumber: pay.paymentNumber,
                idempotencyKey: `COMM-${cmp.complaintNumber}`,
                remarks: `Commission credited after Razorpay payment for ${cmp.complaintNumber}`,
                createdByUserId: req.appUser!.id,
                createdByName: 'Razorpay Verification',
              });
              await tx.update(complaints).set({ commissionSettled: true }).where(eq(complaints.id, cmp.id));
            }
          }
        });

        if (cmp) {
          await createNotification({
            recipientRole: 'CUSTOMER',
            recipientCustomerId: cmp.customerId,
            eventType: 'PAYMENT_CONFIRMATION',
            title: `Payment Confirmed — ${cmp.complaintNumber}`,
            message: `Your Razorpay payment of ₹${pay.amount} (${razorpay_payment_id}) is verified.`,
            complaintId: cmp.id,
          });
          await createNotification({
            recipientRole: 'ADMIN',
            eventType: 'PAYMENT_RECEIVED',
            title: `Razorpay Payment Verified — ${cmp.complaintNumber}`,
            message: `₹${pay.amount} verified (${razorpay_payment_id}).`,
            complaintId: cmp.id,
          });
        }

        await logAudit({
          userId: req.appUser!.id,
          username: req.appUser!.fullName,
          action: 'RAZORPAY_PAYMENT_VERIFIED',
          module: 'PAYMENTS',
          recordId: pay.paymentNumber,
          newValue: { orderId: razorpay_order_id, paymentId: razorpay_payment_id, amount: pay.amount },
        });
      }
    }

    res.json({
      success: true,
      verified: true,
      order_id: razorpay_order_id,
      payment_id: razorpay_payment_id,
    });
  } catch (err) {
    console.error('Razorpay verify-payment error:', err);
    res.status(500).json({ success: false, verified: false, error: 'Unable to finalize verified payment.' });
  }
});

export default router;
