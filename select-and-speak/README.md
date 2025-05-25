# Select & Speak

This project is a Termux-friendly application that allows you to select text from a file or an image (using OCR) and have it spoken out loud using the Termux-API TTS.

## Setup

1.  **Install Termux and Dependencies:**
    Make sure you have Termux installed. Then, install the necessary packages:
    ```bash
    pkg update && pkg upgrade
    pkg install python tesseract termux-api git
    pip install pillow pytesseract
    ```

2.  **Grant Storage Access:**
    This allows the scripts to read images or text files from your device storage.
    ```bash
    termux-setup-storage
    ```
    This command creates a `~/storage/` symlink.

3.  **Verify Tesseract Installation:**
    ```bash
    tesseract --version
    ```

4.  **Clone the Repository:**
    (Assuming this project will be hosted on a git repository)
    ```bash
    # git clone https://your.repo/select-and-speak.git
    # cd select-and-speak
    ```
    For now, you can just navigate to the directory where you've created these files.

5.  **Install Python Dependencies:**
    Navigate to the project directory (`select-and-speak`) and install the Python requirements:
    ```bash
    pip install -r requirements.txt
    ```

## Usage

### Test on a Text File

To select and speak text from a plain text file:

```bash
python src/main.py data/sample.txt
```

-   Use arrow keys (or `h`/`j`/`k`/`l`) to move the cursor.
-   Press `SPACE` to mark the start of your selection.
-   Move the cursor and press `SPACE` again to mark the end of your selection.
-   Press `ENTER` to confirm. The selected text will be printed and spoken.

### Test with OCR on an Image

To extract text from an image using OCR, select a portion, and have it spoken:

```bash
python src/main.py ~/storage/DCIM/photo.jpg --ocr
```
(Replace `~/storage/DCIM/photo.jpg` with the actual path to your image file.)

The selection process is the same as with text files.

## Project Structure

```
select-and-speak/
├── README.md
├── requirements.txt
├── src/
│   ├── main.py          # Orchestrates OCR, selection UI, TTS
│   ├── ocr.py           # Image to text using Tesseract
│   ├── selector.py      # Curses-based text selection UI
│   └── tts.py           # Calls termux-tts-speak
└── data/
    └── sample.txt       # Example text for testing
```

## Optional Extensions (Future Work)

-   **Voice settings:** Wrap `termux-tts-speak` arguments to choose pitch/rate.
-   **Config file:** Use a YAML/JSON file (e.g., `~/.config/select-and-speak/config.yml`) for default settings.
-   **Batch mode:** Allow passing multiple selection ranges or automatically splitting text into paragraphs for speaking.
-   **Export:** Save selected text to the clipboard (using `termux-clipboard-set`) before speaking.
