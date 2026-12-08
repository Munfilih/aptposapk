import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { CustomerDisplay } from './components/CustomerDisplay';
import './index.css';
import { installStandaloneLocalApiInterceptor } from './standalone/localApiInterceptor';
import { hydrateVirtualFs } from './standalone/vfsStore';

installStandaloneLocalApiInterceptor();

const root = createRoot(document.getElementById('root')!);
const isCustomerDisplay = new URLSearchParams(window.location.search).get('customerDisplay') === '1';

void hydrateVirtualFs().finally(() => {
  root.render(isCustomerDisplay ? <CustomerDisplay /> : <App />);
});
