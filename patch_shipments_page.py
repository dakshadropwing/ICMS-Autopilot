import re

with open('apps/admin/src/app/(portal)/page.tsx', 'r') as f:
    content = f.read()

# Remove the Primary Filters Bar from its current location
primary_filters_bar_pattern = r"      \{/\* Primary Filters Bar \*/\}.*?(?=      \{error && \()"
primary_filters_match = re.search(primary_filters_bar_pattern, content, re.DOTALL)

if primary_filters_match:
    primary_filters_code = primary_filters_match.group(0)
    # Remove it
    content = content.replace(primary_filters_code, "")
    
    # Clean up the code to fit inside table-card__toolbar
    new_toolbar = """
      <div className="table-card overflow-hidden scroll-mt-6">
        <div className="table-card__toolbar flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="relative">
              <input 
                type="text" 
                value={searchQ} 
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Global search (AWB, customer, city...)"
                className="w-72 pl-9 pr-3 py-1.5 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 placeholder:text-[var(--text-muted)] shadow-xs transition-shadow" 
              />
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            </div>
            
            <div className="relative">
              <select 
                value={statusFilter} 
                onChange={(e) => setStatusFilter(e.target.value)}
                className="input py-1.5 pl-3 pr-8 text-xs bg-[var(--bg-card)] border border-[var(--border-soft)] shadow-xs"
              >
                <option value="all">All Statuses</option>
                {STATUSES.map(s => (
                  <option key={s} value={s}>{formatLabel(s)}</option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowColFilterRow(!showColFilterRow)}
              className="btn-outline py-1.5 text-xs shadow-xs"
            >
              <Filter size={14} className={showColFilterRow ? 'text-[var(--brand-primary)]' : ''} /> 
              {showColFilterRow ? 'Hide Column Filters' : 'Column Filters'}
            </button>
            <button className="btn-outline py-1.5 text-xs shadow-xs">
              <Download size={14} /> Export
            </button>
            <button onClick={load} className="btn-outline py-1.5 text-xs shadow-xs">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        </div>
        """
        
    # Find the start of Main Table and replace it
    main_table_start = r"      \{/\* Main Table \*/\}\n      <div className=\"table-card overflow-hidden scroll-mt-6\">\n"
    content = re.sub(main_table_start, new_toolbar, content)

# Enhance the column filter inputs to use the new CRM input style
old_input = 'className="w-full px-2 py-1 border border-[var(--border-strong)] rounded-md text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)]"'
new_input = 'className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded-md text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] placeholder:text-[var(--text-muted)] transition-all"'
content = content.replace(old_input, new_input)

# Same for select
old_select = 'className="w-full px-2 py-1 border border-[var(--border-strong)] rounded-md text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)]"'
content = content.replace(old_select, new_input)

with open('apps/admin/src/app/(portal)/page.tsx', 'w') as f:
    f.write(content)

print("Enhanced shipments table UI")
