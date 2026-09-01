import os
import re

with open('src/app/page.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

# Define boundaries safely using regex or find
def extract_between(text, start_str, end_str):
    start = text.find(start_str)
    if start == -1: return ""
    end = text.find(end_str, start)
    if end == -1: return ""
    return text[start:end]

hero_content = extract_between(content, '<section className="relative min-h-[620px]', '      {/* Ticker Tape */}')
ticker_content = extract_between(content, '{/* Ticker Tape */}', '      {/* Trust & Accreditations Bar */}')
trust_content = extract_between(content, '{/* Trust & Accreditations Bar */}', '      {/* Rate Calculator Section */}')
rate_calc_content = extract_between(content, '{/* Rate Calculator Section */}', '      {/* Services Grid (3x3 style) */}')
services_content = extract_between(content, '{/* Services Grid (3x3 style) */}', '      {/* How It Works Carousel */}')
how_it_works_content = extract_between(content, '{/* How It Works Carousel */}', '      {/* Global Countries Section */}')
countries_content = extract_between(content, '{/* Global Countries Section */}', '      {/* Testimonials */}')
testimonials_content = extract_between(content, '{/* Testimonials */}', '      {/* FAQ Section */}')
faq_content = extract_between(content, '{/* FAQ Section */}', '      {/* Bottom CTA */}')
cta_content = extract_between(content, '{/* Bottom CTA */}', '      <Footer />')

print("Hero length:", len(hero_content))
print("RateCalc length:", len(rate_calc_content))

# I am just printing the lengths to verify my extraction logic works before writing files.
