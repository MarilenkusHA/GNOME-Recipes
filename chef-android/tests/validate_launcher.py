from pathlib import Path
from zipfile import ZipFile
from PIL import Image
from io import BytesIO

archive=Path("chef-android/GNOME-CHEF-launcher-icons.zip")
expected={"gnome_chef_legacy.webp":512,"gnome_chef_round.webp":512,
          "gnome_chef_adaptive_fg.webp":432,"gnome_chef_round_fg.webp":432}
with ZipFile(archive) as z:
    assert len(z.infolist())==len(expected)
    assert set(z.namelist())=={"drawable-nodpi/"+n for n in expected}
    for name,size in expected.items():
        with Image.open(BytesIO(z.read("drawable-nodpi/"+name))) as im:
            assert im.format=="WEBP" and im.size==(size,size) and im.mode=="RGBA"
            assert im.getpixel((0,0))[3]==0 and im.getpixel((size//2,size//2))[3]==255
            if name.endswith("_fg.webp"):
                alpha=im.getchannel("A")
                bounds=alpha.point(lambda x:255 if x>=128 else 0).getbbox()
                assert bounds and all(v>=int(size*.18) for v in bounds[:2])
                assert all(v<=int(size*.82) for v in bounds[2:])
            print(name, im.size, "verified")
