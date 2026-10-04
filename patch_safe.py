import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Wrap Sender Full Name Grid
c = re.sub(
    r'(<div className="grid grid-cols-1 sm:grid-cols-2 gap-2\.5">\s*<div>\s*<label className=\{LABEL\}>Sender Name)',
    r'{!senderAddressPending && (\n                        \1',
    c
)
c = re.sub(
    r'(<AlertCircle size=\{11\} /> \{fieldErrors\.sender_phone\}\n                              </p>\n                            \)\}\n                          </div>\n                        </div>)',
    r'\1\n                        )}',
    c
)

# 2. Wrap Email div only (not the whole grid since Pincode is in there)
c = re.sub(
    r'(<div>\s*<label className=\{LABEL\}>Email Address</label>\s*<input\s*type="email")',
    r'{!senderAddressPending ? <div></div> : (\n                          \1',
    c
)
c = re.sub(
    r'(<AlertCircle size=\{11\} /> \{fieldErrors\.sender_email\}\n                              </p>\n                            \)\}\n                          </div>)',
    r'\1\n                          )}',
    c
)

# 3. Wrap Line 1 & Line 2 grid
c = re.sub(
    r'(<div className="grid grid-cols-1 sm:grid-cols-2 gap-2\.5">\s*<div>\s*<div className="flex items-center justify-between mb-1">\s*<label className=\{LABEL\}>Pickup Address Line 1)',
    r'{!senderAddressPending && (\n                        \1',
    c
)
c = re.sub(
    r'(<input\s*value=\{sender\.address2\}\n                              onChange=\{e => setS\(\'address2\', e\.target\.value\)\}\n                              className=\{INPUT_VALID\}\n                              placeholder="Area, Landmark, Nearby Location"\n                            />\n                          </div>\n                        </div>)',
    r'\1\n                        )}',
    c
)

# 4. Wrap City & State grid
c = re.sub(
    r'(<div className="grid grid-cols-1 sm:grid-cols-2 gap-2\.5">\s*<div>\s*<div className="flex items-center justify-between mb-1">\s*<label className=\{LABEL\}>City \/ District)',
    r'{!senderAddressPending && (\n                        \1',
    c
)
c = re.sub(
    r'(<AlertCircle size=\{11\} /> \{fieldErrors\.sender_state\}\n                              </p>\n                            \)\}\n                          </div>\n                        </div>)',
    r'\1\n                        )}',
    c
)

# 5. Wrap Save Address Button
c = re.sub(
    r'(<div className="bg-\[\#F6FAF6\] border border-brand/20 rounded-xl p-2\.5 transition-all">)',
    r'{!senderAddressPending && (\n                        \1',
    c
)
c = re.sub(
    r'(Save this address to Address Book\n                          </button>\n                        </div>)',
    r'\1\n                        )}',
    c
)

# 6. Wrap Receiver grids
# Name & Phone grid
c = re.sub(
    r'(<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">\s*<div>\s*<label className=\{LABEL\}>)',
    r'{!receiverAddressPending && (\n                      \1',
    c
)
c = re.sub(
    r'(<AlertCircle size=\{11\} /> \{fieldErrors\.receiver_phone\}\n                              </p>\n                            \)\}\n                          </div>\n                        </div>)',
    r'\1\n                      )}',
    c
)

# Email & Address Line 1 grid
c = re.sub(
    r'(<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">\s*<div>\s*<label className=\{LABEL\}>Receiver Email)',
    r'{!receiverAddressPending && (\n                      \1',
    c
)
c = re.sub(
    r'(<AlertCircle size=\{11\} /> \{fieldErrors\.receiver_address\}\n                              </p>\n                            \)\}\n                          </div>\n                        </div>)',
    r'\1\n                      )}',
    c
)

# City & State grid
c = re.sub(
    r'(<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">\s*<div>\s*<label className=\{LABEL\}>Destination City)',
    r'{!receiverAddressPending && (\n                      \1',
    c
)
c = re.sub(
    r'(<AlertCircle size=\{11\} /> \{fieldErrors\.receiver_state\}\n                              </p>\n                            \)\}\n                          </div>\n                        </div>)',
    r'\1\n                      )}',
    c
)

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

