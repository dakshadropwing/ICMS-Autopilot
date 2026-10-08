import re

file_path = 'apps/admin/src/app/(portal)/components/SettingsSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# Extract the two use effects
effects = """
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

# Remove them from where they are
content = content.replace(effects, "")

# Insert them after sessions state
insert_after = """      isCurrent: false,
    }
  ]);"""

content = content.replace(insert_after, insert_after + "\n" + effects)

with open(file_path, 'w') as f:
    f.write(content)

print("Fixed useEffect position")
