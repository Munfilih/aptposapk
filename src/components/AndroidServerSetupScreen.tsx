import React, { useState } from 'react';
import { CheckCircle2, Loader2, Server, Smartphone, Wifi } from 'lucide-react';
import {
  getOrCreatePwaSystemCode,
  getPwaTerminalName,
  getServerBaseUrl,
  normalizeServerBaseUrl,
  setPwaTerminalName,
  setServerBaseUrl,
} from '../utils/pwaClient';

interface AndroidServerSetupScreenProps {
  onConnected: (serverUrl: string) => void;
}

export const AndroidServerSetupScreen: React.FC<AndroidServerSetupScreenProps> = ({
  onConnected,
}) => {
  const [serverUrl, setServerUrl] = useState(() => getServerBaseUrl() || 'http://192.168.1.100:3000');
  const [terminalName, setTerminalName] = useState(() => getPwaTerminalName());
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusOk, setStatusOk] = useState<string | null>(null);
  const systemCode = getOrCreatePwaSystemCode();

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusOk(null);

    const normalized = normalizeServerBaseUrl(serverUrl);
    if (!normalized) {
      setError('Please enter your aptPOS server address (e.g. http://192.168.1.50:3000).');
      return;
    }

    setTesting(true);
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${normalized}/api/settings`, {
        method: 'GET',
        headers: {
          'X-Terminal-System-Code': systemCode,
          'X-Terminal-Name': terminalName.trim() || 'Android POS',
          'X-Terminal-Shell-Version': 'capacitor-android',
        },
        signal: controller.signal,
      });
      window.clearTimeout(timeout);

      // Even 401/403 means the aptPOS server is reachable (just needs login or terminal approval)
      if (!res.ok && res.status !== 401 && res.status !== 403) {
        throw new Error(`Server responded with HTTP ${res.status}`);
      }

      setServerBaseUrl(normalized);
      if (terminalName.trim()) {
        setPwaTerminalName(terminalName.trim());
      }
      setStatusOk('Connected to aptPOS server!');
      window.setTimeout(() => onConnected(normalized), 300);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Connection timed out. Check that your phone is on the same Wi-Fi and port 3000 is open.'
          : err instanceof Error
            ? err.message
            : 'Could not reach aptPOS server.';
      setError(msg);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg">
            <Smartphone className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-white">aptPOS Mobile</h1>
            <p className="text-xs text-slate-400">Connect to your Shop PC or Cloud Server</p>
          </div>
        </div>

        <form onSubmit={handleConnect} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Server URL (LAN Wi-Fi or Cloud)
            </label>
            <div className="relative">
              <Server className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="http://192.168.1.50:3000"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-sm text-white placeholder-slate-500 focus:ring-2 focus:ring-blue-500 outline-none"
                required
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1">
              <Wifi className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              Example: <code className="text-slate-200">http://192.168.1.50:3000</code> or{' '}
              <code className="text-slate-200">https://pos.yourdomain.com</code>
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Device Name
            </label>
            <input
              type="text"
              value={terminalName}
              onChange={(e) => setTerminalName(e.target.value)}
              placeholder="Android POS"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-sm text-white placeholder-slate-500 focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-400">Device Terminal Code</span>
            <span className="font-mono font-bold text-blue-300">{systemCode}</span>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-800 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          {statusOk && (
            <div className="rounded-xl border border-emerald-800 bg-emerald-950/50 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {statusOk}
            </div>
          )}

          <button
            type="submit"
            disabled={testing}
            className="w-full py-3 rounded-xl text-sm font-bold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {testing && <Loader2 className="w-4 h-4 animate-spin" />}
            {testing ? 'Testing Connection...' : 'Connect & Launch aptPOS'}
          </button>
        </form>
      </div>
    </div>
  );
};
