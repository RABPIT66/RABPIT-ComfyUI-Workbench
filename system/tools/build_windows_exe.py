"""Build the Windows bridge EXE. Install PyInstaller and Pillow in the build Python first."""
import argparse
import ast
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[2]


def application_version():
    tree = ast.parse((ROOT / 'system/bridge/tagger_bridge.py').read_text(encoding='utf-8'))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'APP_VERSION' for t in node.targets):
            version = ast.literal_eval(node.value)
            if len(version.split('.')) != 3 or not all(part.isdigit() for part in version.split('.')):
                raise ValueError('APP_VERSION must be major.minor.patch')
            return version
    raise ValueError('APP_VERSION is missing')


def version_resource(version):
    numbers = tuple(int(part) for part in version.split('.')) + (0,)
    return f'''VSVersionInfo(
  ffi=FixedFileInfo(filevers={numbers!r}, prodvers={numbers!r}, mask=0x3f,
    flags=0, OS=0x40004, fileType=1, subtype=0, date=(0, 0)),
  kids=[StringFileInfo([StringTable('040904B0', [
    StringStruct('CompanyName', 'RABPIT'),
    StringStruct('FileDescription', 'RABPIT ComfyUI Workbench {version}'),
    StringStruct('FileVersion', '{version}'),
    StringStruct('InternalName', 'Tagger'),
    StringStruct('OriginalFilename', 'Tagger.exe'),
    StringStruct('ProductName', 'RABPIT ComfyUI Workbench'),
    StringStruct('ProductVersion', '{version}')
  ])]), VarFileInfo([VarStruct('Translation', [1033, 1200])])])
'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'build/windows-exe/output')
    parser.add_argument('--pyinstaller-path', type=Path)
    parser.add_argument('--install-dev', action='store_true', help='Install Tagger.exe and runtime/ beside the development index.html')
    args = parser.parse_args()
    version = application_version()
    if f'RABPIT ComfyUI Workbench {version}' not in (ROOT / 'index.html').read_text(encoding='utf-8'):
        raise ValueError('index.html title does not match APP_VERSION')
    if args.pyinstaller_path:
        sys.path.insert(0, str(args.pyinstaller_path.resolve()))
    import PyInstaller.__main__
    work = ROOT / 'build/windows-exe' / version / 'work'
    spec = ROOT / 'build/windows-exe' / version / 'spec'
    spec.mkdir(parents=True, exist_ok=True)
    version_file = spec / 'version-info.txt'
    version_file.write_text(version_resource(version), encoding='utf-8')
    options = [str(ROOT / 'system/bridge/frozen_launcher.py'), '--name', 'Tagger',
        '--onedir', '--console', '--contents-directory', 'runtime', '--noconfirm',
        '--distpath', str(args.output.resolve()), '--workpath', str(work), '--specpath', str(spec),
        '--icon', str(ROOT / 'favicon.ico'), '--version-file', str(version_file),
        '--paths', str(ROOT / 'system/bridge'),
        '--hidden-import', 'sqlite3', '--hidden-import', 'PIL.Image', '--hidden-import', 'PIL.ImageOps',
        '--exclude-module', 'numpy', '--exclude-module', 'matplotlib', '--exclude-module', 'pytest',
        '--exclude-module', 'IPython', '--exclude-module', 'scipy', '--exclude-module', 'pandas']
    for name in ['asset_pak.py', 'card_store.py', 'library_database.py']:
        options += ['--add-data', str(ROOT / 'system/bridge' / name) + ';.']
    # Some Python distributions load an extra CA file whenever SSLContext is created.
    # ssl.__file__ maps to the bundle root after freezing, so preserve that sibling file.
    import ssl
    extra_ca = Path(ssl.__file__).with_name('codex-rejected-cas.pem')
    if extra_ca.is_file():
        options += ['--add-data', str(extra_ca) + ';.']
    PyInstaller.__main__.run(options)
    if args.install_dev:
        built = args.output.resolve() / 'Tagger'
        shutil.copytree(built / 'runtime', ROOT / 'runtime', dirs_exist_ok=True)
        shutil.copy2(built / 'Tagger.exe', ROOT / 'Tagger.exe')
        print(f'Development EXE installed: {ROOT / "Tagger.exe"} ({version})', flush=True)


if __name__ == '__main__':
    main()
