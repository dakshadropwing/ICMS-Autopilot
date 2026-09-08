import os
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPLOADS_DIR = os.path.join(ROOT_DIR, "uploads")
os.makedirs(UPLOADS_DIR, exist_ok=True)

def generate_pdf(path, title, user_id, doc_type="Government ID / KYC"):
    c = canvas.Canvas(path, pagesize=letter)
    width, height = letter
    
    # Header bar
    c.setFillColorRGB(0.17, 0.43, 0.21) # Brand green
    c.rect(0, height - 80, width, 80, stroke=0, fill=1)
    
    c.setFillColorRGB(1, 1, 1)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(50, height - 50, "UNIEX LOGISTICS — KYC VERIFICATION DOCUMENT")
    
    # Content
    c.setFillColorRGB(0.1, 0.1, 0.1)
    c.setFont("Helvetica-Bold", 14)
    c.drawString(50, height - 120, f"Document: {title}")
    
    c.setFont("Helvetica", 11)
    c.drawString(50, height - 150, f"Customer ID: {user_id}")
    c.drawString(50, height - 170, f"Document Type: {doc_type}")
    c.drawString(50, height - 190, f"Status: Verified & Validated on File")
    c.drawString(50, height - 210, f"Verification Code: KYC-2026-VAL-{user_id:04d}")
    
    # Decorative box
    c.setStrokeColorRGB(0.8, 0.8, 0.8)
    c.setLineWidth(1)
    c.rect(50, height - 380, width - 100, 150)
    
    c.setFont("Helvetica-Oblique", 10)
    c.drawString(70, height - 260, "This is an official verification document for UniEx International Courier Services.")
    c.drawString(70, height - 280, "Customer identity and export clearance eligibility have been processed.")
    c.drawString(70, height - 300, "Compliant with international shipping and customs security regulations.")
    
    # Footer
    c.setFont("Helvetica", 9)
    c.setFillColorRGB(0.5, 0.5, 0.5)
    c.drawString(50, 40, "Confidential — UniEx Express International Courier Management System")
    
    c.save()

def main():
    print(f"Generating sample KYC documents in {UPLOADS_DIR}...")
    for uid in range(1, 51):
        doc_type = "Aadhaar Card" if uid % 2 == 0 else "Passport Copy"
        filename = f"kyc_{uid}.pdf"
        target_path = os.path.join(UPLOADS_DIR, filename)
        generate_pdf(target_path, f"KYC Document for User #{uid}", uid, doc_type)
        
        # Also create in subfolder kyc/{uid} if needed
        sub_dir = os.path.join(UPLOADS_DIR, f"kyc_{uid}")
        os.makedirs(sub_dir, exist_ok=True)
        generate_pdf(os.path.join(sub_dir, "document.pdf"), f"KYC Document for User #{uid}", uid, doc_type)

    print("Successfully created sample KYC documents!")

if __name__ == "__main__":
    main()
