import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { CustomerDisplay } from './components/CustomerDisplay';
import { AndroidServerSetupScreen } from './components/AndroidServerSetupScreen';
import './index.css';
import {
  getServerBaseUrl,
  installPwaTerminalFetchInterceptor,
  isRunningInCapacitor,
  registerPwaServiceWorker,
} from './utils/pwaClient';

installPwaTerminalFetchInterceptor();
registerPwaServiceWorker();

const RootGate: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const isCustomerDisplay = params.get('customerDisplay') === '1';
  const forceServerSetup = params.get('serverSetup') === '1';
  const [needsServerSetup, setNeedsServerSetup] = useState(
    () => forceServerSetup || (isRunningInCapacitor() && !getServerBaseUrl())
  );

  if (isCustomerDisplay) {
    return <CustomerDisplay />;
  }

  if (needsServerSetup) {
    return (
      <AndroidServerSetupScreen
        onConnected={() => {
          installPwaTerminalFetchInterceptor();
          setNeedsServerSetup(false);
        }}
      />
    );
  }

  return <App />;
};

const root = createRoot(document.getElementById('root')!);
root.render(<RootGate />);
