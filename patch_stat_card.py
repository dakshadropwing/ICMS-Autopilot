import re

with open('apps/admin/src/app/globals.css', 'r') as f:
    content = f.read()

old_stat_card = re.search(r'/\* ── Stat card.*?(?=/\* ── Buttons)', content, re.DOTALL)

if not old_stat_card:
    print("Could not find stat-card CSS block!")
    exit(1)

new_stat_card = """/* ── Stat card (CRM Unified Theme) ─────────────────────────────────────── */
.stat-card {
  position: relative;
  background: var(--bg-card);
  border: 1px solid var(--border-soft);
  border-radius: 1rem;
  box-shadow: 0 1px 2px rgb(15 23 42 / 0.04);
  padding: 1.25rem 1.5rem;
  transition: all var(--t-base);
  animation: fade-in-up 600ms cubic-bezier(0.32,0.72,0,1) both;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.stat-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-elevated);
}

.stat-card--indigo { background: color-mix(in srgb, #6366f1 4%, var(--bg-card)); border-color: color-mix(in srgb, #6366f1 15%, transparent); }
.stat-card--emerald { background: color-mix(in srgb, #10b981 4%, var(--bg-card)); border-color: color-mix(in srgb, #10b981 15%, transparent); }
.stat-card--amber { background: color-mix(in srgb, #f59e0b 4%, var(--bg-card)); border-color: color-mix(in srgb, #f59e0b 15%, transparent); }
.stat-card--rose { background: color-mix(in srgb, #f43f5e 4%, var(--bg-card)); border-color: color-mix(in srgb, #f43f5e 15%, transparent); }
.stat-card--sky { background: color-mix(in srgb, #0ea5e9 4%, var(--bg-card)); border-color: color-mix(in srgb, #0ea5e9 15%, transparent); }

/* Increase tint intensity slightly in dark mode for better visibility */
[data-app-theme="dark"] .stat-card--indigo { background: color-mix(in srgb, #6366f1 10%, var(--bg-card)); border-color: color-mix(in srgb, #6366f1 20%, transparent); }
[data-app-theme="dark"] .stat-card--emerald { background: color-mix(in srgb, #10b981 10%, var(--bg-card)); border-color: color-mix(in srgb, #10b981 20%, transparent); }
[data-app-theme="dark"] .stat-card--amber { background: color-mix(in srgb, #f59e0b 10%, var(--bg-card)); border-color: color-mix(in srgb, #f59e0b 20%, transparent); }
[data-app-theme="dark"] .stat-card--rose { background: color-mix(in srgb, #f43f5e 10%, var(--bg-card)); border-color: color-mix(in srgb, #f43f5e 20%, transparent); }
[data-app-theme="dark"] .stat-card--sky { background: color-mix(in srgb, #0ea5e9 10%, var(--bg-card)); border-color: color-mix(in srgb, #0ea5e9 20%, transparent); }

/* Remove the old bottom gradients */
.stat-card--indigo::after, .stat-card--emerald::after, .stat-card--amber::after,
.stat-card--rose::after, .stat-card--sky::after {
  display: none;
}

"""

content = content.replace(old_stat_card.group(0), new_stat_card)

with open('apps/admin/src/app/globals.css', 'w') as f:
    f.write(content)

print("Updated stat-card css")
