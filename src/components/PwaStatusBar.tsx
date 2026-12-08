import React from 'react';

/**
 * Standalone Android APK runs 100% natively offline with on-device SQLite.
 * Never render web PWA install prompts or "Offline — until store Wi-Fi reconnects" banners.
 */
export const PwaStatusBar: React.FC = () => null;
