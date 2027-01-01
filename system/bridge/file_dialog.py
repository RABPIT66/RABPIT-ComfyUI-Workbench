"""Run the native chooser on a short-lived process's main thread."""
import json
from pathlib import Path
import sys
import tkinter as tk
from tkinter import filedialog


def main():
    request = json.loads(sys.argv[1])
    window = tk.Tk()
    try:
        window.withdraw()
        try:
            window.attributes('-topmost', True)
        except tk.TclError:
            pass
        options = {'parent': window, 'title': request['title']}
        initial = request.get('initial')
        if initial:
            directory = Path(initial).expanduser()
            if directory.is_dir():
                options['initialdir'] = str(directory)
        if request['kind'] == 'folder':
            selected = filedialog.askdirectory(**options)
        else:
            selected = filedialog.askopenfilename(
                **options, filetypes=[('이미지', '*.png *.jpg *.jpeg *.webp *.bmp *.gif'), ('모든 파일', '*.*')])
        print(json.dumps(selected or ''))
    finally:
        window.destroy()


if __name__ == '__main__':
    main()
