"""Windows distribution entry point; mutable data stays beside the EXE."""
from pathlib import Path
import sys


def main():
    if len(sys.argv) > 1 and sys.argv[1] == '--file-dialog':
        # A native chooser must run on its own process's main thread.
        import file_dialog
        sys.argv = [sys.argv[0], *sys.argv[2:]]
        file_dialog.main()
        return 0
    import tagger_bridge
    root = Path(sys.executable).resolve().parent if getattr(sys, 'frozen', False) else Path(__file__).resolve().parents[2]
    sys.argv = [sys.argv[0], '--root', str(root), '--html', 'index.html', *sys.argv[1:]]
    return tagger_bridge.main()


if __name__ == '__main__':
    raise SystemExit(main())
