"""Indexed asset packs. Header masking is reversible, not encryption."""
import hashlib
import io
import json
import struct
import zlib
from functools import lru_cache

MAGIC = b"TGPAK\x00\x01\x00"
HEADER = struct.Struct("<8sQQ")
MASK = b"TagingPNGHeader!"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def key_hash(key):
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def mask_prefix(data):
    return bytes(value ^ mask for value, mask in zip(data, MASK))


def write_pack(output, entries):
    index = {}
    texts = []
    with output.open("wb") as stream:
        stream.write(HEADER.pack(MAGIC, 0, 0))
        for path, key in entries:
            if path.suffix.lower() == ".txt":
                texts.append((path, key))
                continue
            data = path.read_bytes()
            codec = "png" if path.suffix.lower() == ".png" else "raw"
            if codec == "png" and not data.startswith(PNG_SIGNATURE):
                raise ValueError(f"PNG 헤더가 올바르지 않습니다: {path}")
            index[key_hash(key)] = [stream.tell(), len(data), 0, len(data), codec, zlib.crc32(data)]
            if codec == "png":
                stream.write(mask_prefix(data[:len(MASK)]))
                stream.write(memoryview(data)[len(MASK):])
            else:
                stream.write(data)
        for start in range(0, len(texts), 32):
            offset, block, members = stream.tell(), bytearray(), []
            for path, key in texts[start:start + 32]:
                data = path.read_bytes()
                members.append((key, len(block), len(data), zlib.crc32(data)))
                block.extend(data)
            compressed = zlib.compress(block, 6)
            stream.write(compressed)
            for key, begin, size, crc in members:
                index[key_hash(key)] = [offset, len(compressed), begin, size, "text", crc]
        offset = stream.tell()
        encoded = json.dumps(index, separators=(",", ":")).encode("ascii")
        stream.write(encoded)
        stream.seek(0)
        stream.write(HEADER.pack(MAGIC, offset, len(encoded)))


@lru_cache(maxsize=4)
def read_index(path, modified_ns, file_size):
    with path.open("rb") as stream:
        if stream.read(len(MAGIC)) != MAGIC:
            return None
        stream.seek(0)
        _, offset, size = HEADER.unpack(stream.read(HEADER.size))
        if offset < HEADER.size or size > 16 * 1024 * 1024 or offset + size != file_size:
            raise ValueError("잘못된 PAK 인덱스 범위")
        stream.seek(offset)
        index = json.loads(stream.read(size))
    if not isinstance(index, dict):
        raise ValueError("잘못된 PAK 인덱스")
    for entry in index.values():
        pos, stored, start, size, codec, crc = entry
        if (pos < HEADER.size or min(stored, start, size) < 0 or pos + stored > offset
                or codec not in {"text", "png", "raw", "webp"}
                or (codec != "text" and (start != 0 or size != stored))):
            raise ValueError("잘못된 PAK 항목 범위")
    return index


class ImageReader:
    def __init__(self, path, offset, size, masked):
        self.stream = path.open("rb")
        self.stream.seek(offset)
        self.remaining = size
        self.prefix = mask_prefix(self.stream.read(min(size, len(MASK)))) if masked else b""

    def read(self, size):
        size = min(size, self.remaining)
        head, self.prefix = self.prefix[:size], self.prefix[size:]
        self.remaining -= size
        return head + self.stream.read(size - len(head))

    def close(self):
        self.stream.close()


@lru_cache(maxsize=4)
def read_text_block(path, modified_ns, file_size, offset, length):
    with path.open("rb") as stream:
        stream.seek(offset)
        return zlib.decompress(stream.read(length))


def open_entry(path, stat, entry):
    offset, stored, begin, size, codec, crc = entry
    if codec == "text":
        block = read_text_block(path, stat.st_mtime_ns, stat.st_size, offset, stored)
        data = block[begin:begin + size]
        if len(data) != size or zlib.crc32(data) != crc:
            raise ValueError("좌표 데이터 검사 실패")
        return io.BytesIO(data)
    return ImageReader(path, offset, size, codec == "png")
