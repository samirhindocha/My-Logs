export const STORAGE_KEY = '@my_logs_glucose_data_v2';
export const MYSUGR_IMPORT_CUTOFF_KEY = '@my_logs_mysugr_import_cutoff_v1';
export const LAST_IMPORT_KEY = '@my_logs_last_csv_import_v1';

export const SLOTS = [
  { name: 'Fasting' },
  { name: 'Before Lunch' },
  { name: 'After Lunch 2hr' },
  { name: 'Before Dinner' },
  { name: 'After Dinner' },
  { name: '3 AM' },
  { name: 'Custom' },
];

export const INITIAL_DATA = [];

// "Clinical calm" design tokens, shared by every screen.
export const COLORS = {
  bg: '#F4F6F5',
  surface: '#FFFFFF',
  border: '#E3E7E5',
  ink: '#101828',
  muted: '#5B6472',
  placeholder: '#98A2B3',
  chip: '#F4F6F5',
  track: '#EEF1F0',
  accent: '#0B7A66',
  accentSoft: '#DFF1EC',
  onAccent: '#FFFFFF',
  hero: '#0F2E2A',
  heroMuted: '#B8D4CE',
  heroHighlight: '#5EE0C2',
  low: '#1D4ED8',
  lowSoft: '#E0E9FD',
  high: '#C2410C',
  highSoft: '#FDEBDD',
  danger: '#B42318',
  acc: '#0B7A66',
  free: '#B45309',
  scrim: 'rgba(16,24,40,0.55)',
};
