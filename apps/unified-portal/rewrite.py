import os

with open('src/components/website/HomeClient.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Change export default function Home()
content = content.replace('export default function Home() {', 'export default function HomeClient({ cmsData }: { cmsData: any }) {')

# 2. Extract sections from cmsData
cms_logic = """
  // CMS Dynamic Data Extraction
  const getSection = (type: string) => cmsData?.sections?.find((s: any) => s.section_type === type)?.content_json;
  
  const heroData = getSection('hero');
  const dynamicServices = getSection('services')?.items || LOGISTICS_SERVICES;
  const dynamicCountries = getSection('countries')?.items || COUNTRIES;
  const dynamicFaq = getSection('faq')?.items || FAQ;
  const dynamicTestimonials = getSection('testimonials')?.items || REVIEWS;
  const dynamicTicker = getSection('ticker')?.items || TICKER_ITEMS;
"""

content = content.replace('export default function HomeClient({ cmsData }: { cmsData: any }) {', 'export default function HomeClient({ cmsData }: { cmsData: any }) {' + cms_logic)

# 3. Replace usage of LOGISTICS_SERVICES
content = content.replace('LOGISTICS_SERVICES.map', 'dynamicServices.map')
content = content.replace('LOGISTICS_SERVICES.length', 'dynamicServices.length')

# 4. Replace usage of FAQ
content = content.replace('FAQ.map', 'dynamicFaq.map')
content = content.replace('FAQ.length', 'dynamicFaq.length')

# 5. Replace usage of REVIEWS
content = content.replace('REVIEWS.map', 'dynamicTestimonials.map')
content = content.replace('REVIEWS.length', 'dynamicTestimonials.length')

# 6. Replace TICKER_ITEMS
content = content.replace('TICKER_ITEMS.map', 'dynamicTicker.map')
content = content.replace('TICKER_ITEMS.length', 'dynamicTicker.length')

# 7. Replace usage of COUNTRIES
content = content.replace('COUNTRIES.map', '(dynamicCountries.map((c: any) => c.name || c)).map')
content = content.replace('POPULAR_CHIPS.map', '(dynamicCountries.slice(0, 6).map((c: any) => c.name || c)).map')

# 8. Inject dynamic Hero Data
content = content.replace('Ship Internationally.<br />', '{heroData?.title?.split("\\n")[0] || "Ship Internationally."}<br />')
content = content.replace('Direct Verified Rates.', '{heroData?.title?.split("\\n")[1] || "Direct Verified Rates."}')

content = content.replace(
    'Compare live rates from <strong>DHL Express</strong>, <strong>FedEx South WH</strong>, <strong>UPS Saver</strong>, <strong>Aramex</strong>, and <strong>Atlantic Economy</strong>. Free doorstep pickup &amp; vacuum packaging included.',
    '{heroData?.subtitle || "Compare live rates from DHL Express, FedEx South WH, UPS Saver, Aramex, and Atlantic Economy. Free doorstep pickup & vacuum packaging included."}'
)

content = content.replace(
    'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=1600&q=85&auto=format&fit=crop',
    '{heroData?.image_url || "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=1600&q=85&auto=format&fit=crop"}'
)

with open('src/components/website/HomeClient.tsx', 'w', encoding='utf-8') as f:
    f.write(content)

print('HomeClient.tsx rewritten successfully.')
