import { useQuery } from '@tanstack/react-query';

export const DEFAULT_APP_DISPLAY_NAME = 'تاردیس';
export const DEFAULT_APP_LOGO_SRC = '/logo.svg';

export interface Branding {
  displayName: string;
  logoSrc: string;
  hasCustomLogo: boolean;
}

export function useBranding() {
  const query = useQuery({
    queryKey: ['app-branding'],
    queryFn: async (): Promise<Branding> => {
      if (!window.electronAPI?.getBranding) {
        return {
          displayName: DEFAULT_APP_DISPLAY_NAME,
          logoSrc: DEFAULT_APP_LOGO_SRC,
          hasCustomLogo: false,
        };
      }
      const info = await window.electronAPI.getBranding();
      return {
        displayName: info.displayName || DEFAULT_APP_DISPLAY_NAME,
        logoSrc: info.logoDataUrl || DEFAULT_APP_LOGO_SRC,
        hasCustomLogo: info.hasCustomLogo,
      };
    },
    staleTime: 30_000,
  });

  return {
    displayName: query.data?.displayName ?? DEFAULT_APP_DISPLAY_NAME,
    logoSrc: query.data?.logoSrc ?? DEFAULT_APP_LOGO_SRC,
    hasCustomLogo: query.data?.hasCustomLogo ?? false,
    isLoading: query.isLoading,
    refetch: query.refetch,
  };
}
