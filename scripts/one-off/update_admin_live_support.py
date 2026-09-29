import re

with open('/home/ashwin/Beyawned/Uniex/apps/admin/src/app/(portal)/live-support/page.tsx', 'r') as f:
    content = f.read()

# Replace API imports
content = content.replace(
    'liveSupportApi,\n  supportWsUrl,',
    'tenantLiveSupportApi as liveSupportApi,\n  tenantSupportWsUrl as supportWsUrl,'
)

# Remove UI imports
content = re.sub(
    r"import \{ PageHeader, ErrorState, EmptyState \} from '@\/components\/ui';\n",
    '',
    content
)

# Replace PageHeader
page_header_pattern = r"<PageHeader\n\s*title=\"([^\"]+)\"\n\s*subtitle=\"([^\"]+)\"\n\s*actions=\{\s*([\s\S]*?)\s*\}\n\s*\/>"
def replace_header(m):
    title = m.group(1)
    subtitle = m.group(2)
    actions = m.group(3)
    return f"""<div style={{{{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}}}>
        <div>
          <h1 style={{{{ fontSize: 24, fontWeight: 700, color: 'var(--text-1)' }}}}>{title}</h1>
          <p style={{{{ fontSize: 14, color: 'var(--text-3)', marginTop: 4 }}}}>{subtitle}</p>
        </div>
        <div style={{{{ display: 'flex', gap: 8, alignItems: 'center' }}}}>
          {actions}
        </div>
      </div>"""

content = re.sub(page_header_pattern, replace_header, content)

# Replace ErrorState
error_state_pattern = r"<ErrorState compact message=\{error\} onRetry=\{loadList\} \/>"
content = content.replace(error_state_pattern, 
    """<div style={{ padding: 16, background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 8, color: 'var(--danger-text)', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{error}</span>
        <button onClick={loadList} className="btn btn-sm btn-secondary">Retry</button>
      </div>""")

# Replace EmptyState
empty_state_pattern = r"<EmptyState icon=\{([^}]+)\} title=\"([^\"]+)\" description=\{([^}]+)\} \/>"
def replace_empty(m):
    return f"""<div style={{{{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center', color: 'var(--text-4)' }}}}>
                <Headphones size={{32}} style={{{{ marginBottom: 16, opacity: 0.5 }}}} />
                <div style={{{{ fontSize: 14, fontWeight: 600, color: 'var(--text-2)' }}}}>{m.group(2)}</div>
                <div style={{{{ fontSize: 12, marginTop: 4 }}}}>{{{m.group(3)}}}</div>
              </div>"""

content = re.sub(empty_state_pattern, replace_empty, content)

empty_state_pattern_2 = r"<EmptyState icon=\{([^}]+)\} title=\"([^\"]+)\" description=\"([^\"]+)\" \/>"
def replace_empty_2(m):
    return f"""<div style={{{{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center', color: 'var(--text-4)' }}}}>
                <Headphones size={{32}} style={{{{ marginBottom: 16, opacity: 0.5 }}}} />
                <div style={{{{ fontSize: 14, fontWeight: 600, color: 'var(--text-2)' }}}}>{m.group(2)}</div>
                <div style={{{{ fontSize: 12, marginTop: 4 }}}}>{m.group(3)}</div>
              </div>"""
content = re.sub(empty_state_pattern_2, replace_empty_2, content)


with open('/home/ashwin/Beyawned/Uniex/apps/admin/src/app/(portal)/live-support/page.tsx', 'w') as f:
    f.write(content)

print("Updated successfully")
