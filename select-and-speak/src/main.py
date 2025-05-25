import argparse
from ocr import extract_text
from selector import TextSelector
from tts import speak

def get_text_from_source(path: str, use_ocr: bool) -> str:
    if use_ocr:
        return extract_text(path)
    else:
        with open(path, 'r', encoding='utf-8') as f:
            return f.read()

def slice_text(text: str, start, end):
    lines = text.splitlines(keepends=True)
    (sy, sx), (ey, ex) = start, end
    # extract across lines
    if sy == ey:
        return lines[sy][sx:ex]
    parts = [lines[sy][sx:]]
    for i in range(sy+1, ey):
        parts.append(lines[i])
    parts.append(lines[ey][:ex])
    return ''.join(parts)

def main():
    p = argparse.ArgumentParser(description="Select & Speak in Termux")
    p.add_argument('path', help="Path to text file or image")
    p.add_argument('--ocr', action='store_true', help="Run OCR on image")
    args = p.parse_args()

    text = get_text_from_source(args.path, args.ocr)
    selector = TextSelector(text)
    start, end = selector.run()
    selected = slice_text(text, start, end)
    print("
You selected:
" + selected + "
")
    speak(selected)

if __name__ == '__main__':
    main()
