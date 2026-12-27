declare const __ASSETS__: string;
/** Address of a file in public/. */
export const asset = (path: string): string => `${import.meta.env.BASE_URL}${path}?v=${__ASSETS__}`;
