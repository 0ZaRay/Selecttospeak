from PIL import Image
import pytesseract

def extract_text(image_path: str) -> str:
    """
    Run Tesseract OCR on the given image file.
    Returns the extracted plaintext.
    """
    img = Image.open(image_path)
    # optional: img = img.convert('L')  # grayscale
    text = pytesseract.image_to_string(img)
    return text

if __name__ == '__main__':
    import sys
    if len(sys.argv) < 2:
        print("Usage: python ocr.py /path/to/image.png")
        sys.exit(1)
    print(extract_text(sys.argv[1]))
