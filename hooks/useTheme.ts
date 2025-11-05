import { useColorScheme } from 'react-native';

export interface Theme {
  background: string;
  card: string;
  text: string;
  textSecondary: string;
  border: string;
  primary: string;
  primaryText: string;
  success: string;
  warning: string;
  error: string;
}

const lightTheme: Theme = {
  background: '#ffffff',
  card: '#f8f9fa',
  text: '#1a1a1a',
  textSecondary: '#6b7280',
  border: '#e5e7eb',
  primary: '#3b82f6',
  primaryText: '#ffffff',
  success: '#10b981',
  warning: '#f59e0b',
  error: '#ef4444',
};

const darkTheme: Theme = {
  background: '#1a1a1a',
  card: '#2d2d2d',
  text: '#ffffff',
  textSecondary: '#9ca3af',
  border: '#374151',
  primary: '#3b82f6',
  primaryText: '#ffffff',
  success: '#10b981',
  warning: '#f59e0b',
  error: '#ef4444',
};

export function useTheme() {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? darkTheme : lightTheme;

  return {
    theme,
    isDark: colorScheme === 'dark',
  };
}
