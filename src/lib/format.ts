export function formatINR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function humanStatus(status: string | null | undefined): string {
  if (!status) return '—';
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function statusTextColor(status: string): string {
  switch (status) {
    case 'COMPLETED':
    case 'VERIFIED':
    case 'APPROVED':
    case 'AVAILABLE':
    case 'PAID':
    case 'SUCCESS':
      return 'text-emerald-700';
    case 'PENDING':
    case 'PENDING_ASSIGNMENT':
    case 'PAYMENT_PENDING':
    case 'NEW':
    case 'TECHNICIAN_ASSIGNED':
    case 'BUSY':
      return 'text-amber-700';
    case 'CANCELLED':
    case 'REJECTED':
    case 'FAILED':
    case 'SUSPENDED':
    case 'REVERSED':
      return 'text-rose-700';
    default:
      return 'text-navy-700';
  }
}

export const LIFECYCLE_STEPS = [
  { key: 'NEW', label: 'Created' },
  { key: 'TECHNICIAN_ASSIGNED', label: 'Assigned' },
  { key: 'TECHNICIAN_ACCEPTED', label: 'Accepted' },
  { key: 'TECHNICIAN_ON_THE_WAY', label: 'On The Way' },
  { key: 'TECHNICIAN_ARRIVED', label: 'Arrived' },
  { key: 'WORK_STARTED', label: 'In Progress' },
  { key: 'WORK_COMPLETED', label: 'Work Done' },
  { key: 'COMPLETED', label: 'Completed' },
];
