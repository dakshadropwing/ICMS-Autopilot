import os

MINIMALIST_CSS = """@import "tailwindcss";

@theme {
  --text-xs:   0.75rem;
  --text-sm:   0.875rem;
  --text-base: 1rem;
  --text-lg:   1.125rem;
  --text-xl:   1.25rem;
  --text-2xl:  1.5rem;
  --text-3xl:  1.875rem;
  --text-4xl:  2.25rem;
}

:root {
  /* Brand */
  --brand-primary:  #111111;
  --brand-hover:    #333333;
  --brand-light:    #F7F6F3;
  --brand-muted:    #EAEAEA;
  --brand-gradient: #111111;

  /* Accent - Wash out pastels */
  --accent-primary: #1F6C9F;
  --accent-light:   #E1F3FE;

  /* Surface */
  --bg-page:        #FBFBFA;
  --bg-card:        #FFFFFF;
  --bg-sidebar:     #FBFBFA;
  --bg-header:      #FFFFFF;

  /* High-Contrast Editorial Text Tokens */
  --text-primary-light:     #111111;
  --text-secondary-light:   #787774;
  --text-muted-light:       #999999;

  --text-primary:   var(--text-primary-light);
  --text-secondary: var(--text-secondary-light);
  --text-muted:     var(--text-muted-light);
  --text-sidebar:   var(--text-secondary-light);

  /* Border */
  --border-default: #EAEAEA;
  --border-strong:  #DDDDDD;

  /* Radius */
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;
  --radius-xl: 12px;

  /* Shadows (Removed or extremely diffuse) */
  --shadow-sm: none;
  --shadow-md: 0 2px 8px rgba(0,0,0,0.04);
  --shadow-lg: 0 4px 16px rgba(0,0,0,0.04);
  --shadow-xl: 0 8px 32px rgba(0,0,0,0.04);

  --t-fast: 150ms;
  --t-base: 200ms;
}

body {
  background-color: var(--bg-page);
  color: var(--text-primary);
  font-family: 'Geist Sans', 'SF Pro Display', -apple-system, sans-serif;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

h1, h2, h3, h4, h5, h6 {
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.mono {
  font-family: 'Geist Mono', 'JetBrains Mono', monospace;
}

/* ── Components ───────────────────────────────────────────────────────── */

.card {
  background: var(--bg-card);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  padding: 1.5rem;
  box-shadow: none;
  transition: box-shadow var(--t-fast);
}
.card:hover {
  box-shadow: var(--shadow-md);
}

.btn-primary, .btn-outline, .btn-ghost, .btn-danger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 500;
  border-radius: var(--radius-md);
  padding: 0.5rem 1rem;
  font-size: 0.875rem;
  transition: transform var(--t-fast), background var(--t-fast);
  cursor: pointer;
  border: 1px solid transparent;
}

.btn-primary {
  background: var(--brand-primary);
  color: #FFFFFF;
}
.btn-primary:hover {
  background: var(--brand-hover);
  transform: scale(0.98);
}

.btn-outline {
  background: transparent;
  color: var(--text-primary);
  border-color: var(--border-strong);
}
.btn-outline:hover {
  background: var(--bg-page);
}

.btn-ghost {
  background: transparent;
  color: var(--text-secondary);
}
.btn-ghost:hover {
  background: var(--brand-light);
  color: var(--text-primary);
}

.btn-danger {
  background: #FDEBEC;
  color: #9F2F2D;
}
.btn-danger:hover {
  background: #FAD1D3;
}

.input, textarea.input, select.input {
  width: 100%;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  padding: 0.625rem 0.875rem;
  font-size: 0.875rem;
  background: var(--bg-card);
  color: var(--text-primary);
  transition: border-color var(--t-fast);
}
.input:focus {
  outline: none;
  border-color: var(--brand-primary);
}
.input:disabled {
  background: var(--brand-light);
  color: var(--text-muted);
  cursor: not-allowed;
}

.badge {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.6rem;
  border-radius: var(--radius-sm);
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  background: var(--accent-light);
  color: var(--accent-primary);
}

.badge-auto {
  background: #EDF3EC;
  color: #346538;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
.data-table th {
  padding: 0.75rem 1rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-secondary);
  border-bottom: 1px solid var(--border-strong);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.data-table td {
  padding: 1rem;
  font-size: 0.875rem;
  border-bottom: 1px solid var(--border-default);
  color: var(--text-primary);
}
.data-table tr:hover td {
  background: var(--brand-light);
}

.form-label {
  display: block;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 0.375rem;
}
.form-hint {
  font-size: 0.75rem;
  color: var(--text-secondary);
  margin-top: 0.25rem;
}
.form-error {
  font-size: 0.75rem;
  color: #9F2F2D;
  margin-top: 0.25rem;
  font-weight: 500;
}

.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(255,255,255,0.8);
  backdrop-filter: blur(4px);
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
}
.modal {
  background: var(--bg-card);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-xl);
  width: 100%;
  max-width: 500px;
  box-shadow: var(--shadow-xl);
}
.modal-header {
  padding: 1.5rem;
  border-bottom: 1px solid var(--border-default);
}
.modal-title {
  font-size: 1.125rem;
  font-weight: 600;
  margin: 0;
}
.modal-footer {
  padding: 1.5rem;
  border-top: 1px solid var(--border-default);
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
}

.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.375rem 0.75rem;
  border-radius: var(--radius-sm);
  font-size: 0.75rem;
  font-weight: 600;
  border: 1px solid var(--border-default);
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 150ms ease;
  white-space: nowrap;
}
.filter-pill:hover {
  border-color: var(--border-strong);
}
.filter-pill--active {
  background: var(--brand-primary);
  color: #fff;
  border-color: var(--brand-primary);
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-default);
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 150ms ease;
}
.icon-btn:hover {
  background: var(--brand-light);
  color: var(--text-primary);
}

.premium-bezel {
  background-color: var(--bg-card);
  border: 1px solid var(--border-default) !important;
  border-radius: var(--radius-lg) !important;
  box-shadow: none !important;
  margin: 0.375rem;
  transition: transform var(--t-base);
}
.premium-bezel:hover {
  transform: translateY(-1px);
  box-shadow: var(--shadow-md) !important;
}

/* Base layouts */
.page-header {
  margin-bottom: 2rem;
}
.section-title {
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 1rem;
}
.divider {
  height: 1px;
  background: var(--border-default);
  margin: 1.5rem 0;
}
"""

for target in ["apps/admin/src/app/globals.css", "apps/super-admin/src/app/globals.css", "apps/unified-portal/src/app/globals.css"]:
    if os.path.exists(target):
        with open(target, "w") as f:
            f.write(MINIMALIST_CSS)

