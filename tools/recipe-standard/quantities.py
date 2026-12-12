"""Conservative normalization; never infer density or glass volume."""
import re
from fractions import Fraction
from common import load, norm

FRACTIONS={"½":"1/2","¼":"1/4","¾":"3/4","⅓":"1/3","⅔":"2/3","⅛":"1/8","⅜":"3/8","⅝":"5/8","⅞":"7/8"}
NUM=r"(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?\s*[½¼¾⅓⅔⅛⅜⅝⅞]|\d+(?:[.,]\d+)?|[½¼¾⅓⅔⅛⅜⅝⅞])"
def number(value):
    value=value.strip().replace(",",".")
    for ch,frac in FRACTIONS.items():
        if ch in value:
            value=value.replace(ch," "+frac).strip()
    parts=value.split()
    if len(parts)==2:
        return Fraction(parts[0])+Fraction(parts[1])
    return Fraction(value)

def aliases(units):
    return sorted(((norm(a),u["id"]) for u in units for a in u["aliases"]),key=lambda x:-len(x[0]))

def parse(raw, units):
    """Return kind, low/high Fraction, unit, qualifier; unsupported is text/unknown."""
    text=norm(raw)
    if not text:
        return {"kind":"unknown","low":None,"high":None,"unit":None,"qualifier":""}
    if re.fullmatch(r"(по вкусу|по необходимости|по желанию|щепотка|на кончике ножа|для смазывания)",text):
        return {"kind":"text","low":None,"high":None,"unit":None,"qualifier":text}
    # Approximation is retained as a qualifier; don't silently drop it.
    approx=re.match(r"^(≈|около|примерно)\s*",text)
    if approx:text=text[approx.end():]
    m=re.match(r"^("+NUM+r")(?:\s*[–—-]\s*("+NUM+r"))?\s*",text)
    if not m:
        return {"kind":"unknown","low":None,"high":None,"unit":None,"qualifier":text}
    low=number(m.group(1)); high=number(m.group(2)) if m.group(2) else low
    tail=text[m.end():]
    for alias,unit in aliases(units):
        if tail==alias or (tail.startswith(alias) and (len(tail)==len(alias) or tail[len(alias)] in " ,(;")):
            qualifier=tail[len(alias):].strip()
            if approx:qualifier=approx.group(1)+" "+qualifier
            return {"kind":"range" if m.group(2) else "fraction" if "/" in m.group(1) or any(x in m.group(1) for x in FRACTIONS) else "exact","low":low,"high":high,"unit":unit,"qualifier":qualifier.strip()}
    return {"kind":"unknown","low":low,"high":high,"unit":None,"qualifier":tail}

def compare_value(a,b):
    if a is None or b is None:return False
    return abs(float(a)-float(b)) <= max(1e-9,abs(float(a))*1e-9)

def convert(value, old, new, units):
    by={u["id"]:u for u in units}
    if old==new:return value
    a,b=by[old],by[new]
    if not a["autoConvert"] or not b["autoConvert"] or a["dimension"]!=b["dimension"]:
        raise ValueError("Нельзя достоверно преобразовать единицы")
    return Fraction(value)*Fraction(a["factor"])/Fraction(b["factor"])

def check_quantity(q,units):
    errors=[]
    try: p=parse(q["raw"],units)
    except (ValueError,ZeroDivisionError,OverflowError) as e:
        return [("Q_RAW",str(e))]
    kind=q["kind"]
    if p["kind"] in ("text","unknown"):
        if kind not in ("text","unknown") or q["scalable"]:
            errors.append(("Q_RAW","Нельзя трактовать неопределённое исходное количество как точное или масштабируемое"))
        if p["low"] is not None and p["unit"] is None:
            errors.append(("Q_UNIT","Неизвестная единица в исходном числовом количестве"))
        return errors
    if p["low"]<=0 or p["high"]<p["low"]:
        errors.append(("Q_RANGE","Исходное количество неположительное или диапазон обратный"))
    if kind in ("text","unknown"):
        # A known number must not be hidden as text to bypass integrity checks.
        errors.append(("Q_RAW","Числовое исходное количество не нормализовано"))
        return errors
    if p["unit"]!=q["unit"]:
        errors.append(("Q_UNIT","Единица не соответствует исходному количеству"))
    if p["kind"]=="fraction" and kind!="fraction":errors.append(("Q_FRACTION_KIND","Дробное исходное значение должно хранить точную дробь"))
    if p["kind"]=="range":
        if kind!="range" or not compare_value(p["low"],q["min"]) or not compare_value(p["high"],q["max"]):
            errors.append(("Q_MISMATCH","Границы структурированного количества не соответствуют исходному"))
    elif kind not in ("exact","fraction") or not compare_value(p["low"],q["value"]):
        errors.append(("Q_MISMATCH","Структурированное количество не соответствует исходному"))
    if kind=="fraction":
        f=q.get("fraction")
        if not f or f["numerator"]>=f["denominator"] or not compare_value(Fraction(f["whole"])+Fraction(f["numerator"],f["denominator"]),q["value"]):
            errors.append(("Q_FRACTION","Дробь не согласована с числом"))
    if kind=="range" and q["min"]>q["max"]:
        errors.append(("Q_RANGE","Минимум больше максимума"))
    if p["qualifier"]:
        qual=norm(q["qualifier"] or "")
        if p["qualifier"] not in qual:
            errors.append(("Q_QUALIFIER","Потеряно уточнение исходного количества"))
        if any(s in p["qualifier"] for s in ("по вкусу","по необходимости","для смазывания","по желанию","примерно","≈","около")) and q["scalable"]:
            errors.append(("Q_SCALE","Требуется ручная оценка масштабирования уточнённого количества"))
    if q["unit"] in ("glass","pinch","bunch","pack") and q["scalable"]:
        errors.append(("Q_SCALE","Не подтверждён размер нестандартной единицы"))
    return errors
