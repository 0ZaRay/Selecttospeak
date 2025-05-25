import subprocess

def speak(text: str):
    """
    Use Termux API to speak the given text.
    """
    # remember to have termux-tts installed
    subprocess.run(['termux-tts-speak', text])

if __name__ == '__main__':
    import sys
    if len(sys.argv) < 2:
        print("Usage: python tts.py "Text to speak"")
        sys.exit(1)
    speak(sys.argv[1])
