"""Authoritative domain knowledge base documents for UniEx Express International Courier."""

KNOWLEDGE_DOCUMENTS = [
    {
        "id": "uniex-about-overview",
        "title": "UniEx Express Courier - Company Overview & Services",
        "category": "company_overview",
        "tags": [
            "about",
            "services",
            "uniex",
            "international",
            "domestic"
        ],
        "content": "UniEx Express (Universal Express International Courier & Logistics) is a premier cross-border logistics provider headquartered in Mumbai, India.\nUniEx specializes in express air freight, international courier shipping, import/export cargo consolidation, and domestic express courier services across India.\nWe partner with top global tier-1 logistics carriers including DHL Express, FedEx Express, UPS, Atlantic Courier, and Aramex to offer customers the highest reliability and lowest discounted contract rates.\n\nCore Service Offerings:\n1. International Priority Express: 2-4 business day delivery to USA, UK, UAE, Europe, Canada, and 220+ countries worldwide with real-time end-to-end GPS tracking.\n2. International Economy Express: Cost-effective international air shipping (5-8 business days) for budget-conscious cargo and personal shipments.\n3. Airport-to-Airport & Door-to-Airport Air Cargo: Heavy cargo and commercial air freight shipments exceeding 50 kg with full customs broker clearance.\n4. Domestic Express Courier: Next-day and 2-day delivery across 19,000+ Indian pincodes powered by BlueDart, DTDC, and Delhivery networks.\n5. Cold Chain & Temperature-Controlled Shipping: Pharma, biological samples, and specialized food parcels maintained between 2\u00b0C to 8\u00b0C or -20\u00b0C with dry ice.\n6. Free Doorstep Pickup & Packaging Service: Complimentary doorstep pickup across Mumbai, Delhi NCR, Bengaluru, Chennai, Hyderabad, Pune, and Ahmedabad."
    },
    {
        "id": "pricing-volumetric-rules",
        "title": "Volumetric Weight Calculation & Billing Rules",
        "category": "pricing_and_rates",
        "tags": [
            "volumetric",
            "dimensional_weight",
            "formula",
            "pricing",
            "calculation"
        ],
        "content": "In international air freight and express courier transportation, shipping charges are calculated based on the Chargeable Weight, which is defined as the higher value between:\n1. Actual Physical Gross Weight (measured on a certified digital scale in kilograms).\n2. Volumetric (Dimensional) Weight (calculated based on package volume).\n\nInternational Air Volumetric Weight Formula:\nVolumetric Weight (kg) = (Length in cm * Width in cm * Height in cm) / 5000\n\nExample 1:\n- Box dimensions: 40 cm (L) * 30 cm (W) * 50 cm (H)\n- Volume: 60,000 cubic centimeters\n- Volumetric Weight: 60,000 / 5000 = 12.0 kg\n- Actual Weight: 6.5 kg\n- Chargeable Weight: 12.0 kg (since 12.0 kg > 6.5 kg)\n\nExample 2:\n- Box dimensions: 20 cm * 20 cm * 15 cm = 6,000 cc\n- Volumetric Weight: 6,000 / 5000 = 1.2 kg\n- Actual Weight: 4.0 kg\n- Chargeable Weight: 4.0 kg (since actual weight is higher)\n\nBilling Weight Increments:\n- For shipments up to 30.0 kg, billing is rounded up to the nearest 0.5 kg increment (e.g., 2.1 kg is billed as 2.5 kg).\n- For heavy cargo above 30.0 kg, billing is calculated on the exact kilogram rounded up to the nearest 1.0 kg increment."
    },
    {
        "id": "pricing-surcharges-taxes",
        "title": "Surcharges, Fuel Index, Remote Area & GST Rules",
        "category": "pricing_and_rates",
        "tags": [
            "fuel_surcharge",
            "gst",
            "taxes",
            "surcharges",
            "remote_area"
        ],
        "content": "UniEx provides transparent all-in rate quotations. The final shipping invoice comprises:\n1. Base Freight Rate: Derived from carrier zone tariff matrix based on destination country and chargeable weight.\n2. Fuel Surcharge (FSC): Dynamic monthly index indexed against international jet fuel prices. DHL & FedEx Fuel Surcharge is typically 15% to 22% applied onto base freight rate. Atlantic / Economy lines frequently incorporate fuel surcharge into all-in freight.\n3. Emergency / Pandemic Surcharge: Temporary capacity surcharges applied by airlines for high-demand international lanes.\n4. Remote Area Surcharge (RAS) / Extended Area Delivery: Applied when delivery address is outside the carrier standard delivery network (Rs 2,450 or Rs 45/kg whichever is higher + GST).\n5. Goods and Services Tax (GST): Mandatory 18% GST (CGST 9% + SGST 9% or IGST 18%) applied on total sum of Freight + Fuel + Surcharges for all shipments booked in India.\n6. Customs Duties & Import Taxes: Standard shipment terms are DAP (Delivered at Place) / DDU, meaning customs duties and import VAT in destination country are paid by the receiver upon delivery. DDP (Delivered Duty Paid) is available for commercial corporate accounts."
    },
    {
        "id": "customs-prohibited-restricted-items",
        "title": "Prohibited, Dangerous Goods & Restricted Items Policy",
        "category": "customs_and_compliance",
        "tags": [
            "prohibited",
            "dangerous_goods",
            "batteries",
            "liquids",
            "medicines",
            "customs"
        ],
        "content": "To comply with IATA, ICAO, DGCA, and International Postal Customs regulations, the following items are strictly prohibited or conditionally restricted:\n\n1. STRICTLY PROHIBITED ITEMS (Cannot be shipped under any circumstances):\n- Flammable liquids, paints, varnishes, kerosene, and aerosols (perfumes with alcohol, body sprays).\n- Explosives, fireworks, flares, ammunition, and firearms / imitation toy weapons.\n- Loose lithium-ion / lithium-metal batteries or power banks (unless factory installed inside an electronic device with UN3481 certification).\n- Currency notes, coins, blank cheques, traveler cheques, and bearer securities.\n- Precious metals (gold bullion, raw silver bars) and loose precious gemstones/diamonds.\n- Narcotics, psychotropic substances, and contraband goods.\n- Animals, animal hides, ivory, endangered plant species, and human remains.\n- Flammable solids, matches, lighters, and oxidizers.\n\n2. RESTRICTED ITEMS (Permitted ONLY with Mandatory Documentation):\n- Medicines & Pharmaceuticals: Permitted for personal use (up to 90 days supply). Mandatory documents: Original Doctor Prescription with patient name and dosage, Original Commercial Purchase Bill/Invoice with batch numbers, Patient Photo ID (Aadhaar / Passport).\n- Food Items & Homemade Snacks: Non-perishable, commercially packaged or well-vacuum sealed dry food items, spices, sweets, pickles (in leak-proof plastic jars, no glass jars). Liquids exceeding 100ml require special packaging and carrier pre-clearance.\n- Electronics & Laptops: 1 unit per box with installed internal battery under UN3481 Section II. Battery must be below 100 Wh rating. Invoice with serial number required.\n- Branded Garments & Handicrafts: Allowed with standard commercial invoice declaration and KYC."
    },
    {
        "id": "customs-documentation-requirements",
        "title": "Mandatory Export Customs Documentation & KYC Guidelines",
        "category": "customs_and_compliance",
        "tags": [
            "customs",
            "kyc",
            "invoice",
            "documents",
            "iec",
            "aadhaar",
            "passport"
        ],
        "content": "Every international shipment leaving India must undergo mandatory export customs clearance by Indian Customs and import clearance at the destination port.\n\nRequired Documentation for Individual / Personal Shippers:\n1. Government Photo ID & Address Proof (KYC): Indian Citizens: Self-attested copy of Passport, Aadhaar Card, or Voter ID. Foreign Nationals: Passport copy + Valid Indian Visa.\n2. Commercial Invoice / Proforma Invoice (3 Original Signed Copies): Item-by-item description, quantity, unit value in INR/USD, HS Tariff Code, declared purpose (Gift / Sample / Personal Effects).\n3. Packing List: Box-wise weight and content breakdown for multi-box consignments.\n\nRequired Documentation for Commercial / Business Exporters:\n1. Importer Exporter Code (IEC) issued by DGFT.\n2. GST Registration Certificate & PAN Card.\n3. LUT (Letter of Undertaking) for zero-rated export without IGST payment.\n4. Commercial Tax Invoice with tax breakdown and authorized stamp.\n5. Packing List & Shipper Letter of Instruction (SLI).\n6. AD Code (Authorized Dealer Code) registered at export customs port."
    },
    {
        "id": "packaging-guidelines-standards",
        "title": "Packaging Standards, Box Specifications & Cushioning",
        "category": "operations",
        "tags": [
            "packaging",
            "boxes",
            "cushioning",
            "bubble_wrap",
            "fragile"
        ],
        "content": "Proper packaging prevents transit damage and protects goods throughout automated airport sorting conveyors and air turbulence.\n\nUniEx Packaging Standards:\n1. Corrugated Box Quality: Use new 5-ply (double-wall) or 7-ply (triple-wall) corrugated cardboard boxes. Avoid flimsy single-ply cartons or reused boxes with old barcodes.\n2. Internal Cushioning: Surround all items with a minimum of 2 inches (5 cm) of protective cushioning (bubble wrap, air pillows, or high-density foam). Items must not touch outer box walls.\n3. Sealing with H-Taping Method: Use heavy-duty 2-inch or 3-inch pressure-sensitive brown/clear packing tape. Tape down center seam and both edge seams of top and bottom flaps to form an H pattern. Never use masking tape or string ropes.\n4. Liquids & Creams: Must be double-bagged inside heavy gauge leak-proof zip bags with absorbent pads.\n5. Fragile Labeling: Affix bright neon FRAGILE - HANDLE WITH CARE and THIS SIDE UP arrows on at least two sides of carton."
    },
    {
        "id": "branch-network-locations",
        "title": "UniEx Branch Offices, Hubs, Operating Hours & Contact Details",
        "category": "locations_and_contact",
        "tags": [
            "branches",
            "locations",
            "hubs",
            "phone",
            "hours",
            "mumbai",
            "delhi",
            "bangalore"
        ],
        "content": "UniEx operates dedicated logistics hubs and customer service express centers in all major Indian metros:\n\n1. Mumbai Central Corporate HQ & International Hub: Unit 402, Trade Avenue Logistics Center, Sahar Cargo Road, Andheri East, Mumbai, Maharashtra 400069 | Phone: +91 22 2830 1122 / +91 98200 12345 | Email: mumbai.hub@uniex.in | Mon-Sat: 08:30 AM - 10:00 PM, Sun: 10:00 AM - 06:00 PM\n2. Bengaluru Express Operations Hub: #84, 100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru, Karnataka 560038 | Phone: +91 80 4123 8899 / +91 98450 98765 | Email: blr.ops@uniex.in | Mon-Sat: 09:00 AM - 09:00 PM\n3. Delhi NCR Air Cargo Terminal Center: Gate 4, Air Cargo Complex, IGI International Airport Terminal 2, New Delhi 110037 | Phone: +91 11 2565 4400 / +91 98110 55443 | Email: del.cargo@uniex.in | 24/7 Operations | Customer Desk: 08:00 AM - 10:00 PM\n4. Chennai Express Logistics Center: Plot 12, Guindy Industrial Estate, Ekkattuthangal, Chennai, Tamil Nadu 600032 | Phone: +91 44 2250 1100 | Mon-Sat: 09:00 AM - 08:30 PM\n5. Hyderabad Cyber Hub: Survey 64, Mindspace Junction, HITEC City, Madhapur, Hyderabad, Telangana 500081 | Phone: +91 40 6677 3322 | Mon-Sat: 09:00 AM - 08:00 PM\n6. Pune Tech Logistics Hub: Ground Floor, Star Chambers, Viman Nagar, Pune, Maharashtra 411014 | Phone: +91 20 2663 9900 | Mon-Sat: 09:00 AM - 08:00 PM\n\nCustomer Support Toll-Free: +91 1800 209 8899 | WhatsApp: +91 98200 99999 | Email: support@uniex.in"
    },
    {
        "id": "delivery-slas-transit-times",
        "title": "International Delivery SLAs, Transit Times & Carrier Comparison",
        "category": "shipping_and_transit",
        "tags": [
            "transit_time",
            "delivery_days",
            "slas",
            "dhl",
            "fedex",
            "ups",
            "atlantic"
        ],
        "content": "Estimated international transit times from India major international airports (BOM, DEL, BLR, MAA):\n1. North America (USA & Canada): DHL Express Worldwide: 2 to 4 business days (Fastest). FedEx International Priority: 3 to 5 business days. UPS Worldwide Saver: 3 to 5 business days. Atlantic Economy Line: 6 to 9 business days (Best rate for heavy parcels).\n2. United Kingdom & Western Europe (Germany, France, Netherlands, Italy): DHL / FedEx Express: 2 to 3 business days. UPS Express: 3 to 4 business days. Atlantic / Aramex Economy: 5 to 8 business days.\n3. Middle East & GCC (UAE, Saudi Arabia, Qatar, Oman, Kuwait, Bahrain): Aramex / DHL Express: 2 to 3 business days. FedEx Express: 2 to 4 business days. Gulf Cargo Saver: 4 to 6 business days.\n4. Asia-Pacific & Australia (Singapore, Malaysia, Australia, New Zealand, Japan): DHL Express: 2 to 4 business days (Singapore 2 days; Australia 3-4 days). FedEx Priority: 3 to 5 business days. Atlantic Economy: 7 to 10 business days.\n5. Rest of World (South America, Africa, Eastern Europe): Express: 4 to 7 business days. Standard: 8 to 12 business days."
    },
    {
        "id": "pickup-and-scheduling-policy",
        "title": "Doorstep Pickup Scheduling, Cutoff Times & Slots",
        "category": "pickup_and_delivery",
        "tags": [
            "pickup",
            "doorstep",
            "cutoff",
            "slots",
            "reschedule",
            "cancel"
        ],
        "content": "UniEx offers convenient, complimentary doorstep pickups across all serviceable metro areas:\n- Same-Day Pickup Cutoff: Orders booked before 02:00 PM IST are eligible for same-day doorstep pickup.\n- Next-Day Pickup: Bookings created after 02:00 PM are scheduled for next business day morning slot.\n- Available Time Slots: Slot 1 (Morning): 10:00 AM - 01:00 PM; Slot 2 (Afternoon): 02:00 PM - 05:00 PM; Slot 3 (Evening): 05:00 PM - 08:00 PM.\n- Pickup Protocol: Driver calls 30 minutes prior to arrival, brings portable scale and tape, provides digital pickup receipt with OTP confirmation.\n- Rescheduling & Cancellation: Free of charge up to 1 hour before scheduled time slot via website assistant or WhatsApp."
    },
    {
        "id": "claims-damages-insurance-refunds",
        "title": "Transit Insurance, Damage Claims, Lost Shipments & Refund Policy",
        "category": "claims_and_support",
        "tags": [
            "claims",
            "insurance",
            "damages",
            "lost_shipment",
            "refund",
            "compensation"
        ],
        "content": "UniEx claims and insurance guidelines:\n1. Transit Insurance Coverage: Every booking automatically includes basic transit liability protection up to Rs 50,000 (or $1,000 USD) against total loss or physical damage during transit. Enhanced insurance is available for 1.5% of declared invoice value up to Rs 10,00,000.\n2. Filing a Damage or Loss Claim: Claims for damaged goods or missing contents must be filed within 7 calendar days of delivery. Total loss claims must be filed within 30 days of dispatch. Required docs: Booking/AWB number, photos of damaged carton and goods, purchase bill, written description.\n3. Settlement: Claims reviewed within 3-5 business days; approved compensation disbursed within 7-10 business days.\n4. Cancellation Refund: 100% full refund if canceled before parcel pickup. Cancelled after pickup but before airport dispatch refunded minus Rs 350 handling fee."
    },
    {
        "id": "comprehensive-courier-faqs",
        "title": "Frequently Asked Questions (FAQ) - UniEx Express Courier",
        "category": "faqs",
        "tags": [
            "faq",
            "questions",
            "answers",
            "customs",
            "delivery",
            "tracking"
        ],
        "content": "Q: How do I calculate shipping costs?\nA: Use our instant Rate Calculator by entering destination country, weight in kg, and dimensions. It compares DHL, FedEx, UPS, and Atlantic with fuel surcharges and taxes included.\n\nQ: Can I send homemade food and sweets to USA or UK?\nA: Yes! Homemade dry sweets, snacks, and pickles are permitted in sealed airtight containers. Perishables requiring refrigeration are not allowed.\n\nQ: Can I send medicines abroad for a family member?\nA: Yes. You must provide a valid Doctor Prescription in patient name, original pharmacy bill matching prescribed quantities, and sender KYC ID.\n\nQ: How do I track my shipment?\nA: Enter your Booking ID (e.g., BK-10023) or Tracking / AWB number (e.g., UNX-9948271) on our website or directly in this AI chat.\n\nQ: Who pays destination customs duty and taxes?\nA: Under standard DAP terms, customs duty and local VAT in destination country are paid by the receiver upon delivery.\n\nQ: What happens if receiver is not home during delivery?\nA: Carriers make up to 3 delivery attempts. The receiver can also reschedule delivery or self-collect from nearest depot.\n\nQ: Can I change delivery address after shipping?\nA: Address corrections can be requested prior to dispatch or before customs clearance at destination port.\n\nQ: Are doorstep pickups free?\nA: Yes, doorstep pickup is completely free across all serviceable Indian cities.\n\nQ: How do I speak to a human representative?\nA: Type Escalate to human or Speak to agent in the chat, or call our toll-free customer helpline at +91 1800 209 8899."
    }
]
