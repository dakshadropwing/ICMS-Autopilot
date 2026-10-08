import re

with open("apps/admin/src/app/(portal)/components/CreateBookingSection.tsx", "r") as f:
    content = f.read()

# Find the start of the return statement
match = re.search(r"  return \(\n    <div className=\"max-w-\[1600px\] mx-auto flex flex-col gap-6\">", content)
if not match:
    print("Could not find start of return block!")
    exit(1)

start_idx = match.start()

new_ui = """  return (
    <div className="min-h-screen bg-[#f4f6f8] text-[#333] font-sans pb-10">
      {/* Top Tabs */}
      <div className="flex items-center gap-1 px-4 py-2 bg-white border-b border-gray-200 shadow-sm sticky top-0 z-10">
        <button className="px-4 py-1.5 bg-[#1c2438] text-white rounded text-[11px] font-bold shadow">AWB</button>
        <button className="px-4 py-1.5 text-gray-600 hover:bg-gray-100 rounded text-[11px] font-bold">KYC</button>
        <div className="ml-auto flex items-center gap-3 text-[11px] font-semibold">
          <span className="text-emerald-600 bg-emerald-50 px-2 py-1 rounded">Limit: 50000</span>
          <span className="text-orange-600 bg-orange-50 px-2 py-1 rounded">Used: 130763</span>
          <span className="text-red-600 bg-red-50 px-2 py-1 rounded">Balance: 80763</span>
          <div className="flex items-center gap-1 border-l pl-3 ml-2 border-gray-300 text-gray-700">
             <User size={14} /> Welcome P0050 ▾
          </div>
        </div>
      </div>

      <div className="p-3 space-y-4">
        
        {/* Account Details */}
        <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm">
          <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Account Details</span>
          <div className="flex items-center gap-6">
            <div className="flex gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Book Date <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="04/10/2026" className="w-32 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <input type="text" defaultValue="2234" className="w-24 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-gray-50" />
              </div>
            </div>
            
            <div className="flex gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Client Name <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="UCL CHENNAI (MUJEEB)" className="w-64 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <input type="text" defaultValue="P0050" className="w-20 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none bg-gray-50" disabled />
              </div>
            </div>
          </div>
        </div>

        {/* 3-Column Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          
          {/* Shipper Details */}
          <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm flex flex-col gap-2">
            <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Shipper Details</span>
            
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Origin <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="MUMBAI" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <div className="flex gap-1">
                  <input type="text" defaultValue="BOM" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                  <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
                </div>
              </div>
            </div>
            
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Company Name <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" value={formData.sender_name} onChange={e => updateField('sender_name', e.target.value)} className="w-full border border-red-400 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Contact Name</label>
                <input type="text" value={formData.sender_name} onChange={e => updateField('sender_name', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Address 1</label>
                <input type="text" value={formData.sender_address} onChange={e => updateField('sender_address', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Address 2</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Pincode</label>
                <input type="text" value={formData.sender_pincode} onChange={e => updateField('sender_pincode', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">City</label>
                <input type="text" value={formData.sender_city} onChange={e => updateField('sender_city', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">State</label>
                <input type="text" value={formData.sender_state} onChange={e => updateField('sender_state', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Telephone</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Mobile No.</label>
                <input type="text" value={formData.sender_phone} onChange={e => updateField('sender_phone', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">E-Mail</label>
                <input type="text" value={formData.sender_email} onChange={e => updateField('sender_email', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Country</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>INDIA</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">IEC No.</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Document Type</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>Select</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Document No.</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>
            
          </div>

          {/* Consignee Details */}
          <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm flex flex-col gap-2">
            <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Consignee Details</span>
            
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Destination <span className="text-red-500">*</span></label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <div className="flex gap-1">
                  <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                  <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
                </div>
              </div>
            </div>
            
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Company Name <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" value={formData.receiver_name} onChange={e => updateField('receiver_name', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Contact Name</label>
                <input type="text" value={formData.receiver_name} onChange={e => updateField('receiver_name', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Address 1 <span className="text-red-500">*</span></label>
                <input type="text" value={formData.receiver_address} onChange={e => updateField('receiver_address', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Address 2</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Pincode *</label>
                <input type="text" value={formData.receiver_pincode} onChange={e => updateField('receiver_pincode', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">City *</label>
                <input type="text" value={formData.receiver_city} onChange={e => updateField('receiver_city', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">State *</label>
                <input type="text" value={formData.receiver_state} onChange={e => updateField('receiver_state', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Telephone *</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Mobile No.</label>
                <input type="text" value={formData.receiver_phone} onChange={e => updateField('receiver_phone', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">E-Mail</label>
                <input type="text" value={formData.receiver_email} onChange={e => updateField('receiver_email', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Country</label>
                <select value={formData.receiver_country} onChange={e => updateField('receiver_country', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>UNITED STATES</option>
                  <option>UNITED KINGDOM</option>
                  <option>AUSTRALIA</option>
                  <option>CANADA</option>
                  <option>UAE</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">IEC No.</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Document Type</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>Select</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Document No.</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
            </div>
          </div>

          {/* Service Details */}
          <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm flex flex-col gap-2">
            <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Services Details</span>
            
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Product <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" value={formData.category.toUpperCase()} readOnly className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Vendor <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" defaultValue="Pacific Express Corporation" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <input type="text" defaultValue="PC" className="w-16 border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none bg-gray-50 text-center" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Service <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" defaultValue="SELF" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Shipment Value</label>
                <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>INR</option>
                  <option>USD</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Pieces <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="1" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">&nbsp;</label>
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>DOX</option>
                  <option>SPX</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Actual Weight <span className="text-red-500">*</span></label>
                <input type="text" value={formData.actual_weight} onChange={e => updateField('actual_weight', e.target.value)} className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 text-right" />
              </div>
              <div className="flex items-end">
                <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                  <option>Kgs</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Volumetric Weight</label>
                <input type="text" defaultValue="0" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none bg-gray-50 text-right" readOnly />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Charge Weight <span className="text-red-500">*</span></label>
                <input type="text" defaultValue="0" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none bg-gray-50 text-right" readOnly />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-2">
              <div className="flex items-center gap-2">
                <input type="checkbox" id="commercial" className="rounded border-gray-300" />
                <label htmlFor="commercial" className="text-[11px] text-gray-700 font-medium">Commercial</label>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="oda" className="rounded border-gray-300" />
                <label htmlFor="oda" className="text-[11px] text-gray-700 font-medium">ODA</label>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="medical" className="rounded border-gray-300" />
                <label htmlFor="medical" className="text-[11px] text-gray-700 font-medium">Medical Charges</label>
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={() => calculateRates(false)} className="bg-[#1c2438] text-white px-3 py-1 rounded-full text-[10px] font-bold">Rate Compare</button>
              </div>
            </div>
            
          </div>
        </div>

        {/* Pieces Details Grid */}
        <div className="border border-gray-300 rounded bg-white shadow-sm overflow-hidden">
          <div className="bg-gray-200 px-3 py-1.5 border-b border-gray-300">
            <span className="text-[11px] font-bold text-gray-700">Click here to enter Pieces details</span>
          </div>
          <div className="p-2 overflow-x-auto">
            <table className="w-full text-[10px] text-left border-collapse">
              <thead>
                <tr className="bg-[#1c2438] text-white">
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Child AWB</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Actl Weight/PCS</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Pieces</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Length</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Breadth</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Height</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Volumetric Weight</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Charge Weight</th>
                  <th className="p-1.5 font-semibold text-center w-10">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" value={formData.actual_weight} onChange={e => updateField('actual_weight', e.target.value)} className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" defaultValue="1" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" value={formData.length} onChange={e => updateField('length', e.target.value)} className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" value={formData.width} onChange={e => updateField('width', e.target.value)} className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" value={formData.height} onChange={e => updateField('height', e.target.value)} className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" defaultValue="0" className="w-full outline-none text-[10px] p-0.5 bg-gray-50 text-right" readOnly /></td>
                  <td className="p-1 border border-gray-200"><input type="text" defaultValue="0" className="w-full outline-none text-[10px] p-0.5 bg-gray-50 text-right" readOnly /></td>
                  <td className="p-1 border border-gray-200 text-center"><button className="bg-[#1c2438] text-white px-2 py-0.5 rounded text-[10px]">+ Add</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Manifest GST Detail */}
        <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm">
          <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Manifest GST Detail</span>
          <div className="grid grid-cols-12 gap-3 items-center">
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">CSB_Type</label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>CSB 4</option>
                <option>CSB 5</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Invoice Date</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Term Of Invoice</label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>Select</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Department No</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
            <div className="col-span-2 flex items-center pt-3 gap-2">
              <span className="text-[10px] text-gray-600 font-medium">GST Invoice</span>
              <div className="flex rounded border border-gray-300 overflow-hidden">
                <button className="px-3 py-1 bg-gray-100 text-[10px] border-r border-gray-300 hover:bg-gray-200">Yes</button>
                <button className="px-3 py-1 bg-green-600 text-white text-[10px] font-bold">No</button>
              </div>
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Invoice No</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
          </div>
          
          <div className="grid grid-cols-12 gap-3 mt-3 items-center">
            <div className="col-span-4 col-start-5">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Export Reason</label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>UNSOLICITED GIFT - NOT FOR SALE</option>
              </select>
            </div>
            <div className="col-span-2 col-start-11">
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Format</label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>Select</option>
              </select>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-[10px] text-left border-collapse">
              <thead>
                <tr className="bg-[#1c2438] text-white">
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Box No</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Package</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Description</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">HS Code</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Quantity</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Weight</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Unit</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Rate</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">Amount</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">IGST %</th>
                  <th className="p-1.5 font-semibold border-r border-[#2d3a5a]">IGST Amount</th>
                  <th className="p-1.5 font-semibold text-center w-10">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200">
                    <select className="w-full outline-none text-[10px] p-0.5 bg-white">
                      <option>PCS</option>
                    </select>
                  </td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200"><input type="text" className="w-full outline-none text-[10px] p-0.5 text-right" /></td>
                  <td className="p-1 border border-gray-200 text-center"><button className="bg-[#1c2438] text-white px-2 py-0.5 rounded text-[10px]">+ Add</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Charge Details */}
        <div className="border border-gray-300 rounded bg-white shadow-sm overflow-hidden">
          <div className="bg-gray-200 px-3 py-1.5 border-b border-gray-300 flex justify-between items-center">
            <span className="text-[11px] font-bold text-gray-700">Click here to enter Charge details</span>
            <span className="text-gray-500">▼</span>
          </div>
          <div className="p-3">
            <div className="grid grid-cols-7 gap-3 mb-3">
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Contract Charges</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Other Charges</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Total</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right bg-gray-50" readOnly />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Surcharge</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">IGST</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">CGST / SGST</label>
                <div className="flex gap-1">
                  <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
                  <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right" />
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Total Amount</label>
                <input type="text" defaultValue="0.00" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none text-right bg-gray-50 font-bold text-blue-600" readOnly />
              </div>
            </div>
          </div>
        </div>

        {/* Shipment Details */}
        <div className="border border-gray-300 rounded bg-white relative pt-4 pb-3 px-3 shadow-sm">
          <span className="absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide">Shipment Details</span>
          <div className="grid grid-cols-4 gap-4">
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Payment Type <span className="text-red-500">*</span></label>
              <select className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 bg-white">
                <option>CASH (SOA)</option>
                <option>CREDIT</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Reference No.</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Content</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Instruction</label>
              <input type="text" className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
            </div>
          </div>
        </div>
        
        {/* Footer Actions */}
        <div className="flex justify-between items-center pt-2">
          <div className="flex gap-4 text-[10px] text-gray-500">
            <span>AWD UserID: P0050</span>
            <span>POD UserID:</span>
            <span>Manifest No: 0</span>
            <span>Invoice No:</span>
          </div>
          <div className="flex gap-2">
            <button onClick={handleCreateShipment} disabled={submitting} className="bg-[#48bb78] hover:bg-[#38a169] text-white px-6 py-1.5 rounded-full text-[12px] font-bold shadow transition-colors">
              {submitting ? 'Saving...' : 'Save'}
            </button>
            <button className="bg-[#e53e3e] hover:bg-[#c53030] text-white px-6 py-1.5 rounded-full text-[12px] font-bold shadow transition-colors">
              Cancel
            </button>
          </div>
        </div>

      </div>
    </div>
  );
"""

new_content = content[:start_idx] + new_ui + "\n}\n"

with open("apps/admin/src/app/(portal)/components/CreateBookingSection.tsx", "w") as f:
    f.write(new_content)
