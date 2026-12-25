import { authFetch } from './firebase.ts';

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
  };
  handler: (response: RazorpaySuccessResponse) => void | Promise<void>;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: 'payment.failed', handler: (response: RazorpayFailureResponse) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

export interface CheckoutParams {
  complaintId: number;
  complaintNumber: string;
  amountRupees: number;
  customerName?: string;
  customerEmail?: string;
  customerContact?: string;
  description?: string;
}

export interface CheckoutResult {
  status: 'verified' | 'dismissed' | 'failed';
  message: string;
  paymentId?: string;
  orderId?: string;
}

export async function launchRazorpayCheckout(params: CheckoutParams): Promise<CheckoutResult> {
  if (typeof window === 'undefined' || !window.Razorpay) {
    return {
      status: 'failed',
      message: 'Razorpay checkout script failed to load. Please refresh and try again.',
    };
  }

  const orderRes = await authFetch('/api/create-order', {
    method: 'POST',
    body: JSON.stringify({
      complaintId: params.complaintId,
      amount: Math.round(params.amountRupees * 100),
      currency: 'INR',
      receipt: params.complaintNumber,
    }),
  });

  const orderData = await orderRes.json().catch(() => ({}));
  if (!orderRes.ok || !orderData.order_id) {
    return {
      status: 'failed',
      message: orderData.error || 'Could not initialize Razorpay payment order.',
    };
  }

  const publicKey = (orderData.key_id as string | undefined) || (import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined);
  if (!publicKey) {
    return {
      status: 'failed',
      message: 'Razorpay public key is missing.',
    };
  }

  return new Promise<CheckoutResult>((resolve) => {
    let settled = false;
    const finish = (result: CheckoutResult) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const rzp = new window.Razorpay!({
      key: publicKey,
      amount: Number(orderData.amount),
      currency: String(orderData.currency || 'INR'),
      name: 'AeroCool',
      description: params.description || `Service Payment · ${params.complaintNumber}`,
      order_id: String(orderData.order_id),
      prefill: {
        name: params.customerName || '',
        email: params.customerEmail || '',
        contact: params.customerContact || '',
      },
      theme: {
        color: '#0f2544',
      },
      modal: {
        ondismiss: () => {
          finish({
            status: 'dismissed',
            message: 'Payment cancelled. You can complete payment anytime.',
          });
        },
      },
      handler: async (response) => {
        try {
          const verifyRes = await authFetch('/api/verify-payment', {
            method: 'POST',
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              complaintId: params.complaintId,
            }),
          });
          const verifyData = await verifyRes.json().catch(() => ({}));
          if (!verifyRes.ok || !verifyData.verified) {
            finish({
              status: 'failed',
              message: verifyData.error || 'Payment verification failed. Please contact support.',
            });
            return;
          }
          finish({
            status: 'verified',
            paymentId: response.razorpay_payment_id,
            orderId: response.razorpay_order_id,
            message: `Payment verified successfully (${response.razorpay_payment_id}).`,
          });
        } catch (err) {
          finish({
            status: 'failed',
            message: err instanceof Error ? err.message : 'Unable to verify payment.',
          });
        }
      },
    });

    rzp.on('payment.failed', (failure) => {
      finish({
        status: 'failed',
        message: failure.error?.description || 'Payment failed in Razorpay checkout.',
      });
    });

    rzp.open();
  });
}
