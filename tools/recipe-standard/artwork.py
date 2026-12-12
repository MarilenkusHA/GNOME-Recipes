"""Byte-level image checks, independent of file extension."""
from io import BytesIO
from PIL import Image, UnidentifiedImageError
import warnings
from common import digest, read_relative

Image.MAX_IMAGE_PIXELS=20_000_000

def inspect(data):
    result={"bytes":len(data),"sha256":digest(data),"decodable":False,"format":None,"width":None,"height":None,"alpha":False,"transparent":False}
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error",Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as im:
                im.verify()
            with Image.open(BytesIO(data)) as im:
                im.load()
                result.update(format=im.format,width=im.width,height=im.height,alpha=("A" in im.getbands() or "transparency" in im.info),decodable=True)
                if result["alpha"]: result["transparent"]=im.convert("RGBA").getchannel("A").getextrema()[0]<255
    except (OSError,ValueError,Image.DecompressionBombError,Image.DecompressionBombWarning) as exc:
        result["error"]=str(exc)
    return result

def problems(meta, kind, strict=True):
    if not meta["decodable"]:return ["Файл не декодируется"]
    w,h=meta["width"],meta["height"]
    out=[]
    if meta["format"]!="WEBP" and kind!="legacy-cover":out.append("Требуется WebP")
    if kind=="step" and (w!=2*h or w<1200 or h<600):out.append("Шаг: 2:1, минимум 1200×600")
    if kind=="icon" and (w!=h or (strict and w<600)):out.append("Иконка: квадрат, новый оригинал от 600×600")
    if kind=="still" and not .8<=w/h<=1.25:out.append("Натюрморт: приблизительно квадрат")
    if kind in ("icon","still") and not meta["transparent"]:out.append("Нет фактически прозрачных пикселей")
    if kind=="cover" and abs(w/h-16/9)>.15:out.append("Обложка: пропорции 16:9")
    return out

def check_file(root,path,kind,strict=True):
    return problems(inspect(read_relative(root,path)),kind,strict)
