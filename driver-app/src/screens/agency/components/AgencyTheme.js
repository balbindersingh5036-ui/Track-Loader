export const theme = {
  colors: {
    navy: '#0B192C',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    card: '#FFFFFF',
    cardHover: '#F1F5F9',
    border: '#E2E8F0',
    borderSubtle: '#F1F5F9',
    primary: '#0D47A1',
    primaryDark: '#0B3A84',
    skyBlue: '#0EA5E9',
    primaryGlow: '#EFF6FF',
    accent: '#0EA5E9',
    accentGlow: '#E0F2FE',
    teal: '#0284C7',
    tealGlow: '#E0F2FE',
    green: '#16A34A',
    greenGlow: '#F0FDF4',
    warning: '#D97706',
    warningGlow: '#FFFBEB',
    danger: '#DC2626',
    dangerGlow: '#FEF2F2',
    ink: '#0F172A',
    textSecondary: '#475569',
    muted: '#64748B',
    subtle: '#94A3B8',
    white: '#FFFFFF',
    black: '#000000'
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32
  },
  typography: {
    title: {
      color: '#0F172A',
      fontSize: 20,
      fontWeight: '800',
      letterSpacing: -0.3
    },
    subtitle: {
      color: '#64748B',
      fontSize: 13,
      fontWeight: '500'
    },
    sectionTitle: {
      color: '#0F172A',
      fontSize: 16,
      fontWeight: '700',
      letterSpacing: -0.2
    },
    body: {
      color: '#0F172A',
      fontSize: 14,
      fontWeight: '600'
    },
    caption: {
      color: '#64748B',
      fontSize: 12,
      fontWeight: '500'
    },
    tag: {
      fontSize: 11,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.5
    },
    sizes: {
      xs: 11,
      sm: 13,
      md: 15,
      lg: 18,
      xl: 22,
      xxl: 28
    },
    weights: {
      regular: '400',
      medium: '500',
      semibold: '600',
      bold: '700',
      extrabold: '800'
    }
  },
  borderRadius: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    full: 9999
  },
  radius: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    full: 9999
  },
  shadows: {
    card: {}
  }
};

export const statusConfig = (status) => {
  const norm = String(status || 'not_uploaded').toLowerCase();
  switch (norm) {
    case 'approved':
    case 'accepted':
    case 'active':
    case 'verified':
    case 'completed':
      return {
        bg: theme.colors.greenGlow,
        color: theme.colors.green,
        border: 'rgba(34, 197, 94, 0.3)',
        label: norm === 'completed' ? 'Completed' : norm === 'accepted' ? 'Accepted' : 'Verified'
      };
    case 'pending':
    case 'pending_acceptance':
    case 'pending_review':
    case 'in_transit':
    case 'loading':
    case 'unloading':
      return {
        bg: theme.colors.warningGlow,
        color: theme.colors.warning,
        border: 'rgba(245, 158, 11, 0.3)',
        label: norm.includes('acceptance') ? 'Awaiting Acceptance' : norm.includes('transit') ? 'In Transit' : 'Pending'
      };
    case 'rejected':
    case 'suspended':
    case 'cancelled':
    case 'inactive':
      return {
        bg: theme.colors.dangerGlow,
        color: theme.colors.danger,
        border: 'rgba(239, 68, 68, 0.3)',
        label: norm === 'inactive' ? 'Inactive' : norm === 'cancelled' ? 'Cancelled' : norm === 'suspended' ? 'Suspended' : 'Rejected'
      };
    case 'not_uploaded':
    case 'missing':
    case 'unassigned':
    default:
      return {
        bg: 'rgba(138, 152, 168, 0.12)',
        color: theme.colors.muted,
        border: 'rgba(138, 152, 168, 0.25)',
        label: norm === 'unassigned' ? 'Unassigned' : 'Not Uploaded'
      };
  }
};

export default theme;
