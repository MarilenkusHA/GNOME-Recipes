"""Validate the original local timer chime without decoding external files."""
import hashlib
import pathlib
import struct
import wave

root=pathlib.Path(__file__).resolve().parents[1]
p=root/"app/src/main/res/raw/gnome_timer_chime.wav"
raw=p.read_bytes()
assert hashlib.sha1(f"blob {len(raw)}\0".encode()+raw).hexdigest()=="908a3b7d68ff75c9e9d7ce93a2c488b8d1be004a", "Audio asset differs from the original"
with wave.open(str(p),"rb") as w:
    assert (w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes())==(1,2,16000,48000)
    samples=struct.unpack("<48000h",w.readframes(48000))
    assert 4000<max(map(abs,samples))<31000
    assert samples[0]==samples[-1]==0
    for start in (0,1.35):
        segment=samples[round(start*16000):round((start+.7)*16000)]
        assert max(map(abs,segment))>4000
print("PASS original timer chime, 3 seconds, two phrases, PCM, no clipping, exact Git blob")
