/**
 * The app only talks to our own backend. The model name, model server address and any
 * API key stay on the backend (see server/extraction.env.example), never in the app.
 */
export const EXTRACTION_API_URL = process.env.EXPO_PUBLIC_EXTRACTION_API_URL ?? '';
