import { apiOrigin } from './validateEnvironment';

export const API_URL = apiOrigin(
  process.env.EXPO_PUBLIC_ALBERDI_ENV,
  process.env.EXPO_PUBLIC_ALBERDI_API_URL,
  process.env.EXPO_PUBLIC_ALBERDI_ALLOW_PRODUCTION,
  __DEV__
);
export const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
