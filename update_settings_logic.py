import re

file_path = 'apps/admin/src/app/(portal)/components/SettingsSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# Replace static initial states with localStorage initialization and useEffects
old_state = """
  // Security preferences
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [sessionTimeout, setSessionTimeout] = useState(true);
  const [suspiciousAlerts, setSuspiciousAlerts] = useState(true);
  const [strictIpCheck, setStrictIpCheck] = useState(false);
  const [securityPrefsBusy, setSecurityPrefsBusy] = useState(false);
  const [securityPrefsMsg, setSecurityPrefsMsg] = useState<Feedback>(null);
"""

new_state = """
  // Security preferences
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [sessionTimeout, setSessionTimeout] = useState(true);
  const [suspiciousAlerts, setSuspiciousAlerts] = useState(true);
  const [strictIpCheck, setStrictIpCheck] = useState(false);
  const [securityPrefsBusy, setSecurityPrefsBusy] = useState(false);
  const [securityPrefsMsg, setSecurityPrefsMsg] = useState<Feedback>(null);

  // Load persisted mock state on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('uniex_admin_security_prefs');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (typeof parsed.twoFactorEnabled === 'boolean') setTwoFactorEnabled(parsed.twoFactorEnabled);
        if (typeof parsed.sessionTimeout === 'boolean') setSessionTimeout(parsed.sessionTimeout);
        if (typeof parsed.suspiciousAlerts === 'boolean') setSuspiciousAlerts(parsed.suspiciousAlerts);
        if (typeof parsed.strictIpCheck === 'boolean') setStrictIpCheck(parsed.strictIpCheck);
      }
      
      const storedSessions = localStorage.getItem('uniex_admin_mock_sessions');
      if (storedSessions) {
        setSessions(JSON.parse(storedSessions));
      }
    } catch (e) {
      console.error("Could not parse stored preferences", e);
    }
  }, []);

  // Sync session changes to localStorage automatically
  useEffect(() => {
    localStorage.setItem('uniex_admin_mock_sessions', JSON.stringify(sessions));
  }, [sessions]);
"""

content = content.replace(old_state, new_state)

old_handle_save = """
  const handleSaveSecurityPrefs = async () => {
    setSecurityPrefsBusy(true);
    setSecurityPrefsMsg(null);
    setTimeout(() => {
      setSecurityPrefsBusy(false);
      setSecurityPrefsMsg({ tone: 'ok', message: 'Security policies and access rules updated.' });
    }, 500);
  };
"""

new_handle_save = """
  const handleSaveSecurityPrefs = async () => {
    setSecurityPrefsBusy(true);
    setSecurityPrefsMsg(null);
    setTimeout(() => {
      localStorage.setItem('uniex_admin_security_prefs', JSON.stringify({
        twoFactorEnabled, sessionTimeout, suspiciousAlerts, strictIpCheck
      }));
      setSecurityPrefsBusy(false);
      setSecurityPrefsMsg({ tone: 'ok', message: 'Security policies and access rules successfully saved.' });
    }, 500);
  };
"""

content = content.replace(old_handle_save, new_handle_save)

# Also update the 2FA confirmation
old_confirm = """onClick={() => setShow2FAModal(false)}
                className="flex-1 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] text-white rounded-xl text-xs font-bold shadow-md cursor-pointer"
              >
                Confirm 2FA
"""

new_confirm = """onClick={() => {
                  setTwoFactorEnabled(true);
                  setShow2FAModal(false);
                  localStorage.setItem('uniex_admin_security_prefs', JSON.stringify({
                    twoFactorEnabled: true, sessionTimeout, suspiciousAlerts, strictIpCheck
                  }));
                }}
                className="flex-1 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] text-white rounded-xl text-xs font-bold shadow-md cursor-pointer"
              >
                Confirm 2FA
"""

content = content.replace(old_confirm, new_confirm)

# Fix API tab which is currently incomplete (only one alert box)
old_api = """
          {activeTab === 'api' && (
            <div className="premium-bezel p-8 space-y-6">
              <h3 className="text-xl font-bold text-[var(--text-primary)] border-b pb-4">
                API & Developer Integrations
              </h3>
              <div className="flex items-start gap-3 px-5 py-4 bg-[var(--brand-light)] border border-[var(--brand-hover)] rounded-xl">
                <AlertCircle size={18} className="text-[var(--brand-hover)] mt-0.5 flex-shrink-0" />
                <div className="text-sm">
                  <div className="font-bold text-[var(--brand-hover)]">JWT Authentication Active</div>
                  <p className="text-[var(--brand-hover)] text-xs mt-1 font-medium">
                    UniEx enterprise endpoints authenticate administrative requests using short-lived signed JSON Web Tokens (JWT) with automatic renewal. Custom client webhook keys can be provisioned under Enterprise Billing.
                  </p>
                </div>
              </div>
            </div>
          )}
"""

new_api = """
          {activeTab === 'api' && (
            <div className="premium-bezel p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-4">
                <div>
                  <h3 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Key size={18} className="text-[var(--brand-hover)]" />
                    API & Developer Integrations
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Manage your API keys and webhook configurations for external integrations.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 px-5 py-4 bg-[var(--brand-light)] border border-[var(--brand-hover)] rounded-xl">
                <AlertCircle size={18} className="text-[var(--brand-hover)] mt-0.5 flex-shrink-0" />
                <div className="text-sm">
                  <div className="font-bold text-[var(--brand-hover)]">JWT Authentication Active</div>
                  <p className="text-[var(--brand-hover)] text-xs mt-1 font-medium opacity-90">
                    UniEx enterprise endpoints authenticate administrative requests using short-lived signed JSON Web Tokens (JWT) with automatic renewal. Custom client webhook keys can be provisioned under Enterprise Billing.
                  </p>
                </div>
              </div>
              
              <div className="mt-6">
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">Your API Key (Sandbox environment)</label>
                <div className="flex gap-2">
                  <input type="text" readOnly value="sk_test_51Nx...v8P2z" className="flex-1 px-4 py-2.5 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl text-xs font-mono text-[var(--text-primary)] outline-none" />
                  <button type="button" onClick={() => { navigator.clipboard.writeText('sk_test_51Nx...v8P2z'); alert('API Key copied to clipboard!'); }} className="px-4 py-2.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] rounded-xl text-xs font-bold text-[var(--text-primary)] transition-colors flex items-center gap-1.5 cursor-pointer">
                    <Copy size={14} /> Copy
                  </button>
                </div>
              </div>
            </div>
          )}
"""
content = content.replace(old_api, new_api)

with open(file_path, 'w') as f:
    f.write(content)

print("Updated Settings functionality")
