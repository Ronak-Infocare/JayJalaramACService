export type PortalRole = 'customer' | 'technician' | 'admin';

const ADMIN_ROLE_CODES = ['SUPER_ADMIN', 'ADMIN', 'COMPLAINT_MANAGER', 'ACCOUNTS_USER', 'SERVICE_MANAGER'];

export const PUBLIC_APP_URL =
  (import.meta.env.VITE_APP_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
  'https://jay-jalaram-ac-services.vercel.app';

export function isAdminRole(roleCode?: string | null): boolean {
  return Boolean(roleCode && ADMIN_ROLE_CODES.includes(roleCode));
}

export function isCustomDomain(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (!h || h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0') return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return false;
  if (
    h.endsWith('.run.app') ||
    h.endsWith('.web.app') ||
    h.endsWith('.firebaseapp.com') ||
    h.endsWith('.vercel.app') ||
    h.endsWith('.netlify.app') ||
    h.endsWith('.onrender.com') ||
    h.endsWith('.railway.app') ||
    h.endsWith('.pages.dev') ||
    h.endsWith('.local')
  ) {
    return false;
  }
  return h.split('.').length >= 2;
}

export function getRootDomain(hostname: string): string {
  const parts = hostname.toLowerCase().split('.');
  if (parts.length <= 2) return hostname.toLowerCase();
  const knownPrefixes = ['www', 'admin', 'customer', 'app', 'technician', 'partner', 'tech'];
  if (knownPrefixes.includes(parts[0])) {
    return parts.slice(1).join('.');
  }
  return parts.join('.');
}

export function detectPortalFromLocation(): PortalRole {
  if (typeof window === 'undefined') return 'customer';

  const hostname = window.location.hostname.toLowerCase();
  const sub = hostname.split('.')[0];
  if (sub === 'admin') return 'admin';
  if (sub === 'technician' || sub === 'partner' || sub === 'tech') return 'technician';
  if (sub === 'customer' || sub === 'app') return 'customer';

  const path = window.location.pathname.toLowerCase();
  if (path === '/admin' || path.startsWith('/admin/')) return 'admin';
  if (
    path === '/technician' ||
    path.startsWith('/technician/') ||
    path === '/partner' ||
    path.startsWith('/partner/')
  ) {
    return 'technician';
  }
  return 'customer';
}

export function getPortalPath(portal: PortalRole): string {
  if (portal === 'admin') return '/admin';
  if (portal === 'technician') return '/technician';
  return '/customer';
}

export function getPortalUrl(portal: PortalRole): string {
  if (typeof window === 'undefined') return `${PUBLIC_APP_URL}${getPortalPath(portal)}`;
  const { protocol, hostname } = window.location;
  if (isCustomDomain(hostname)) {
    const root = getRootDomain(hostname);
    return `${protocol}//${portal}.${root}`;
  }
  // Use path-based URLs on Vercel / Cloud Run / localhost (never broken admin.*.vercel.app subdomains).
  return `${PUBLIC_APP_URL}${getPortalPath(portal)}`;
}

export function navigateToPortal(portal: PortalRole): void {
  if (typeof window === 'undefined') return;
  const { hostname } = window.location;
  if (isCustomDomain(hostname)) {
    window.location.assign(getPortalUrl(portal));
    return;
  }
  const target = getPortalPath(portal);
  if (window.location.pathname !== target) {
    window.history.pushState({ portal }, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

export function getPortalMeta(portal: PortalRole): { title: string; brand: string; subtitle: string } {
  switch (portal) {
    case 'admin':
      return {
        title: 'AeroCool Admin — Operations Console',
        brand: 'AeroCool',
        subtitle: 'Admin Console',
      };
    case 'technician':
      return {
        title: 'AeroCool Partner — Technician App',
        brand: 'AeroCool Partner',
        subtitle: 'Service Partner',
      };
    default:
      return {
        title: 'AeroCool — AC Service & Repair at Home',
        brand: 'AeroCool',
        subtitle: 'AC Care',
      };
  }
}
