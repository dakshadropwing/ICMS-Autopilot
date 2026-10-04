import re

with open("apps/unified-portal/src/components/website/HomeClient.tsx", "r") as f:
    content = f.read()

bad_badge = """{opt.integration_mode && opt.integration_mode !== 'LIVE' && (
                            <span className="bg-gray-100 text-gray-500 text-[9px] font-bold px-2 py-0.5 rounded border border-hairline uppercase">
                              {opt.integration_mode.replace(/_/g, ' ')}
                            </span>
                          )}"""

content = content.replace(bad_badge, "")

with open("apps/unified-portal/src/components/website/HomeClient.tsx", "w") as f:
    f.write(content)
