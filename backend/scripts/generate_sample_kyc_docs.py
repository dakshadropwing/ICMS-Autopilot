import os
import sys
from reportlab.lib.pagesizes import letter, A4
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from reportlab.graphics.barcode import code128

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPLOADS_DIR = os.path.join(ROOT_DIR, "uploads")
os.makedirs(UPLOADS_DIR, exist_ok=True)

def generate_aadhaar_pdf(path, user_id, user_name="Account Holder"):
    c = canvas.Canvas(path, pagesize=letter)
    width, height = letter
    
    # Saffron & Green UIDAI header bars
    c.setFillColor(colors.HexColor("#FF9933"))
    c.rect(0, height - 25, width, 25, stroke=0, fill=1)
    c.setFillColor(colors.HexColor("#128807"))
    c.rect(0, height - 35, width, 10, stroke=0, fill=1)
    
    # Header text
    c.setFillColorRGB(0.1, 0.1, 0.1)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, height - 65, "UNIQUE IDENTIFICATION AUTHORITY OF INDIA")
    c.setFont("Helvetica", 11)
    c.drawString(50, height - 82, "Government of India — Aadhaar Verification Record")
    
    # Box card
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.roundRect(50, height - 320, width - 100, 210, 8, stroke=1, fill=1)
    
    # Photo placeholder
    c.setFillColor(colors.HexColor("#E2E8F0"))
    c.rect(70, height - 240, 90, 110, stroke=1, fill=1)
    c.setFillColor(colors.HexColor("#64748B"))
    c.setFont("Helvetica-Bold", 9)
    c.drawCentredString(115, height - 190, "[ PHOTO ]")
    
    # Details
    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont("Helvetica-Bold", 13)
    c.drawString(180, height - 150, f"Name: {user_name}")
    c.setFont("Helvetica", 11)
    c.drawString(180, height - 175, "DOB / Year of Birth: 15/06/1994")
    c.drawString(180, height - 198, "Gender / लिंग: Male")
    c.drawString(180, height - 220, f"Address: Verified Residential Address, City #{user_id}, India")
    
    # Aadhaar Number
    aadhaar_num = f"{3400 + user_id:04d} {5600 + user_id:04d} {7800 + user_id:04d}"
    c.setFillColor(colors.HexColor("#B91C1C"))
    c.setFont("Helvetica-Bold", 17)
    c.drawString(180, height - 270, f"VID: {aadhaar_num}")
    
    # Motto
    c.setFillColor(colors.HexColor("#1E3A8A"))
    c.setFont("Helvetica-Bold", 12)
    c.drawCentredString(width / 2, height - 305, "मेरा आधार, मेरी पहचान (Aadhaar — Identity Proof)")
    
    # Barcode
    try:
        clean_code = f"AADHAAR{user_id:04d}{3400+user_id}"
        bc = code128.Code128(clean_code, barWidth=1.1, barHeight=24)
        bc.drawOn(c, 70, height - 380)
    except Exception:
        pass
        
    c.setFont("Helvetica", 9)
    c.setFillColor(colors.HexColor("#64748B"))
    c.drawString(50, 40, "Digitally Verified & Validated on UniEx Logistics KYC Compliance Records")
    c.save()

def generate_pan_pdf(path, user_id, user_name="Account Holder"):
    c = canvas.Canvas(path, pagesize=letter)
    width, height = letter
    
    # Header bar
    c.setFillColor(colors.HexColor("#1E3A8A"))
    c.rect(0, height - 60, width, 60, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, height - 40, "INCOME TAX DEPARTMENT — GOVT. OF INDIA")
    
    # PAN Card Rectangle
    c.setStrokeColor(colors.HexColor("#93C5FD"))
    c.setFillColor(colors.HexColor("#EFF6FF"))
    c.roundRect(50, height - 300, width - 100, 210, 10, stroke=1, fill=1)
    
    # Title
    c.setFillColor(colors.HexColor("#1E3A8A"))
    c.setFont("Helvetica-Bold", 14)
    c.drawString(75, height - 125, "Permanent Account Number Card (PAN)")
    
    pan_str = f"ABCDE{user_id:04d}F"
    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont("Helvetica-Bold", 13)
    c.drawString(75, height - 165, f"Name: {user_name}")
    c.drawString(75, height - 190, f"Father's Name: S. {user_name.split()[0] if ' ' in user_name else 'Guardian'}")
    c.drawString(75, height - 215, "Date of Birth: 12/08/1993")
    
    c.setFillColor(colors.HexColor("#DC2626"))
    c.setFont("Helvetica-Bold", 18)
    c.drawString(75, height - 265, f"PAN: {pan_str}")
    
    c.save()

def generate_passport_pdf(path, user_id, user_name="Account Holder"):
    c = canvas.Canvas(path, pagesize=letter)
    width, height = letter
    
    # Header bar
    c.setFillColor(colors.HexColor("#0F172A"))
    c.rect(0, height - 65, width, 65, stroke=0, fill=1)
    c.setFillColor(colors.HexColor("#FBBF24"))
    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, height - 42, "REPUBLIC OF INDIA — PASSPORT")
    
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.roundRect(50, height - 320, width - 100, 230, 8, stroke=1, fill=1)
    
    pass_num = f"Z{user_id:04d}{user_id*7:03d}"
    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont("Helvetica-Bold", 13)
    c.drawString(75, height - 125, f"Passport No.: {pass_num}")
    c.setFont("Helvetica", 11)
    c.drawString(75, height - 155, f"Given Names / Name: {user_name}")
    c.drawString(75, height - 180, "Nationality: INDIAN")
    c.drawString(75, height - 205, "Place of Issue: CHENNAI, INDIA")
    c.drawString(75, height - 230, "Date of Issue: 10/01/2021   |   Date of Expiry: 09/01/2031")
    
    c.save()

def main():
    print(f"Generating authentic sample KYC documents in {UPLOADS_DIR}...")
    names = {
        1: "Super Admin",
        2: "Operations Manager",
        3: "Abilash Kumar",
        9: "Jebakumar",
    }
    for uid in range(1, 51):
        uname = names.get(uid, f"Customer #{uid}")
        # Aadhaar
        generate_aadhaar_pdf(os.path.join(UPLOADS_DIR, f"kyc_{uid}.pdf"), uid, uname)
        generate_aadhaar_pdf(os.path.join(UPLOADS_DIR, f"aadhaar_{uid}.pdf"), uid, uname)
        # PAN
        generate_pan_pdf(os.path.join(UPLOADS_DIR, f"pan_{uid}.pdf"), uid, uname)
        # Passport
        generate_passport_pdf(os.path.join(UPLOADS_DIR, f"passport_{uid}.pdf"), uid, uname)
        
        # Subfolder
        sub_dir = os.path.join(UPLOADS_DIR, f"kyc_{uid}")
        if os.path.exists(sub_dir):
            for fname in os.listdir(sub_dir):
                target = os.path.join(sub_dir, fname)
                if fname.endswith(".pdf"):
                    generate_aadhaar_pdf(target, uid, uname)

    print("Successfully generated authentic sample KYC documents!")

if __name__ == "__main__":
    main()

