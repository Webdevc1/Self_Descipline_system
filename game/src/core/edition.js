// Two setups from one codebase: 'personal' (yours) and 'family' (built with `vite build --mode family`).
export const EDITION = import.meta.env.MODE === 'family' ? 'family' : 'personal';
export const APP_NAME = EDITION === 'family' ? 'Abyssal System Family' : 'Abyssal System';
